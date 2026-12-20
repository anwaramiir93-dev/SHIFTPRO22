/* =========================================================================
   cloud.js — SHIFTPRO cloud layer (accounts + sync)
   -------------------------------------------------------------------------
   Job: let a person sign up / sign in with an email and password, and keep
   the data on every device they use in step, without changing how any
   screen of the app works.

   Shape of the thing:
     - localStorage stays the source of truth for the UI, so the app keeps
       working with no internet and with no account, exactly as before;
     - every local write is added to a small outbox in localStorage;
     - push() drains the outbox to Supabase;
     - pull() asks Supabase for rows changed since the last cursor and
       applies them locally, skipping any record that still has a pending
       local change (local wins until it is pushed);
     - a loop runs on a timer, when the browser comes back online, and when
       the tab becomes visible again.

   Auth: email + password against Supabase Auth (GoTrue) over plain fetch,
   token refresh, sign out. No external library.

   Server side: table public.shiftpro_records, one row per record, RLS on
   auth.uid() = user_id (see sql/schema.sql).
   ========================================================================= */
(function (global) {
  'use strict';

  const CFG = (global.SHIFTPRO_CLOUD && global.SHIFTPRO_CLOUD.url && global.SHIFTPRO_CLOUD.key)
    ? global.SHIFTPRO_CLOUD
    : null;

  const LS_SESSION = 'shiftpro.cloud.session';
  const LS_OUTBOX = 'shiftpro.cloud.outbox';
  const LS_CURSOR = 'shiftpro.cloud.cursor';
  const LS_LAST = 'shiftpro.cloud.lastSync';
  const LS_OWNER = 'shiftpro.cloud.owner';

  const POLL_MS = (CFG && Number(CFG.pollMs)) || 30000;
  const PUSH_BATCH = 50;
  const PULL_LIMIT = 500;
  const PUSH_DEBOUNCE_MS = 1500;

  /* أنواع المحفظة تُفعَّل بمفتاح walletSync في cloud-config بعد تطبيق
     sql/wallet-sync.sql على قاعدة البيانات، لأن القيد على العمود kind
     يرفض أي نوع غير مذكور فيه. */
  const WALLET_SYNC = !!(CFG && CFG.walletSync);
  const KINDS = ['settings', 'attendance', 'schedule', 'shifts', 'adjustments', 'leave']
    .concat(WALLET_SYNC ? ['wallet', 'wallet_item', 'wallet_tx'] : []);
  const LS_WALLET = 'shifpro_wallet_v1';

  const state = {
    configured: !!CFG,
    signedIn: false,
    email: null,
    userId: null,
    syncing: false,
    lastSync: null,
    pending: 0,
    error: null,
    needsEmailConfirm: false
  };

  let session = null;
  let outbox = {};
  /* whether the person wants the records already on this device uploaded
     into the account they are signing in to (asked on the account screen) */
  let importLocalOnSignIn = true;
  let pollTimer = null;
  let pushTimer = null;
  let syncInFlight = null;
  const listeners = [];

  /* ------------------------------------------------------------- helpers */
  function emit() {
    const snapshot = status();
    listeners.forEach((cb) => {
      try { cb(snapshot); } catch (e) { console.warn('[Cloud] listener', e); }
    });
  }
  function status() {
    return {
      configured: state.configured,
      signedIn: state.signedIn,
      email: state.email,
      userId: state.userId,
      syncing: state.syncing,
      lastSync: state.lastSync,
      pending: Object.keys(outbox).length,
      error: state.error,
      needsEmailConfirm: state.needsEmailConfirm
    };
  }
  function subscribe(cb) {
    listeners.push(cb);
    return () => {
      const i = listeners.indexOf(cb);
      if (i >= 0) listeners.splice(i, 1);
    };
  }

  function lsGet(key, fallback) {
    try {
      const raw = global.localStorage.getItem(key);
      return raw == null ? fallback : JSON.parse(raw);
    } catch (e) { return fallback; }
  }
  function lsSet(key, value) {
    try {
      if (value === null) global.localStorage.removeItem(key);
      else global.localStorage.setItem(key, JSON.stringify(value));
    } catch (e) { console.warn('[Cloud] storage', e); }
  }

  /* ------------------------------------------------------------ session */
  function loadSession() {
    session = lsGet(LS_SESSION, null);
    if (session && session.access_token && session.user_id) {
      state.signedIn = true;
      state.userId = session.user_id;
      state.email = session.email || null;
    } else {
      session = null;
    }
    state.lastSync = lsGet(LS_LAST, null);
  }
  function saveSession(data) {
    if (!data || !data.access_token) {
      session = null;
      state.signedIn = false;
      state.userId = null;
      state.email = null;
      lsSet(LS_SESSION, null);
      return;
    }
    session = {
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_at: Date.now() + (Number(data.expires_in || 3600) * 1000) - 60000,
      user_id: (data.user && data.user.id) || data.user_id,
      email: (data.user && data.user.email) || data.email || state.email,
      user_metadata: (data.user && data.user.user_metadata) || (session && session.user_metadata) || null
    };
    state.signedIn = true;
    state.userId = session.user_id;
    state.email = session.email;
    lsSet(LS_SESSION, session);
  }

  async function authCall(path, body, opts) {
    opts = opts || {};
    const res = await fetch(CFG.url + path, {
      method: 'POST',
      headers: Object.assign({
        'Content-Type': 'application/json',
        apikey: CFG.key,
        Authorization: 'Bearer ' + (opts.token || CFG.key)
      }, opts.headers || {}),
      body: body ? JSON.stringify(body) : undefined
    });
    const text = await res.text();
    let data = {};
    try { data = text ? JSON.parse(text) : {}; } catch (e) { data = { msg: text }; }
    if (!res.ok) {
      const msg = data.error_description || data.msg || data.message || data.error || ('HTTP ' + res.status);
      const err = new Error(String(msg));
      err.status = res.status;
      err.code = data.error_code || data.code;
      throw err;
    }
    return data;
  }

  async function ensureToken() {
    if (!session) throw new Error('not-signed-in');
    if (Date.now() < (session.expires_at || 0)) return session.access_token;
    const data = await authCall('/auth/v1/token?grant_type=refresh_token', { refresh_token: session.refresh_token });
    saveSession(Object.assign({ user_id: session.user_id, email: session.email }, data));
    return session.access_token;
  }

  async function rest(path, opts) {
    opts = opts || {};
    const token = await ensureToken();
    const res = await fetch(CFG.url + '/rest/v1/' + path, {
      method: opts.method || 'GET',
      headers: Object.assign({
        apikey: CFG.key,
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json'
      }, opts.headers || {}),
      body: opts.body
    });
    const text = await res.text();
    let data = null;
    if (text) {
      try { data = JSON.parse(text); } catch (e) { data = text; }
    }
    if (!res.ok) {
      const msg = (data && (data.message || data.hint || data.details)) || ('HTTP ' + res.status);
      const err = new Error(String(msg));
      err.status = res.status;
      throw err;
    }
    return data;
  }

  /* ------------------------------------------------------- local records */
  function sp() { return global.SPStorage; }
  function readKey(name, fallback) {
    try {
      const raw = global.localStorage.getItem(name);
      return raw == null ? fallback : JSON.parse(raw);
    } catch (e) { return fallback; }
  }
  function writeKey(name, value) {
    try { global.localStorage.setItem(name, JSON.stringify(value)); return true; }
    catch (e) { console.warn('[Cloud] write', name, e); return false; }
  }

  /* ---------- wallet document (المحفظة الذكية) ----------
     المحفظة تحفظ في مفاتيحها الخاصة ولا تمرّ على SPStorage، فنقرأها هنا
     مباشرةً: صفّ واحد لإعدادات المحفظة، وصفّ لكل محفظة، وصفّ لكل حركة،
     حتى لا تدهس أجهزةٌ بعضها. */
  function readWalletDoc() {
    try {
      const raw = global.localStorage.getItem(LS_WALLET);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }
  function writeWalletDoc(doc) {
    try { global.localStorage.setItem(LS_WALLET, JSON.stringify(doc)); return true; }
    catch (e) { console.warn('[Cloud] wallet write', e); return false; }
  }
  function walletSettingsOf(doc) {
    return {
      version: doc && doc.version,
      manualSalaryOn: doc && doc.manualSalaryOn,
      manualSalary: doc && doc.manualSalary,
      additionalIncome: doc && doc.additionalIncome
    };
  }
  function walletRows() {
    const doc = readWalletDoc();
    if (!doc || !Array.isArray(doc.wallets)) return [];
    const out = [{ kind: 'wallet', rec_key: 'singleton', data: walletSettingsOf(doc) }];
    doc.wallets.forEach((w) => {
      if (!w || !w.id) return;
      const meta = Object.assign({}, w);
      delete meta.transactions;
      out.push({ kind: 'wallet_item', rec_key: String(w.id), data: meta });
      (w.transactions || []).forEach((tx) => {
        if (tx && tx.id) {
          out.push({ kind: 'wallet_tx', rec_key: String(tx.id), data: Object.assign({}, tx, { walletId: w.id }) });
        }
      });
    });
    return out;
  }

  /* every record the app holds locally, as {kind, rec_key, data} */
  function localRecords() {
    const S = sp();
    if (!S) return [];
    const out = [];
    out.push({ kind: 'settings', rec_key: 'singleton', data: S.getSettings() });
    out.push({ kind: 'leave', rec_key: 'singleton', data: S.getLeaveBalance() });

    const att = S.getAttendance() || {};
    Object.keys(att).forEach((d) => {
      if (att[d] != null) out.push({ kind: 'attendance', rec_key: d, data: att[d] });
    });

    const sch = S.getSchedule() || {};
    Object.keys(sch).forEach((d) => {
      if (sch[d]) out.push({ kind: 'schedule', rec_key: d, data: { code: sch[d] } });
    });

    (S.getShifts() || []).forEach((s) => {
      if (s && s.id) out.push({ kind: 'shifts', rec_key: String(s.id), data: s });
    });

    (S.getAdjustments() || []).forEach((a) => {
      if (a && a.id) out.push({ kind: 'adjustments', rec_key: String(a.id), data: a });
    });

    if (WALLET_SYNC) walletRows().forEach((r) => out.push(r));

    return out;
  }

  /* the current local value of one record, or undefined when it is gone */
  function localRecord(kind, recKey) {
    const S = sp();
    if (!S) return undefined;
    if (kind === 'settings') return S.getSettings();
    if (kind === 'leave') return S.getLeaveBalance();
    if (kind === 'attendance') return (S.getAttendance() || {})[recKey];
    if (kind === 'schedule') {
      const code = (S.getSchedule() || {})[recKey];
      return code ? { code } : undefined;
    }
    if (kind === 'shifts') return (S.getShifts() || []).find((s) => String(s.id) === String(recKey));
    if (kind === 'adjustments') return (S.getAdjustments() || []).find((a) => String(a.id) === String(recKey));
    if (kind === 'wallet') {
      const doc = readWalletDoc();
      return doc ? walletSettingsOf(doc) : undefined;
    }
    if (kind === 'wallet_item') {
      const doc = readWalletDoc();
      const w = doc && (doc.wallets || []).find((x) => String(x && x.id) === String(recKey));
      if (!w) return undefined;
      const meta = Object.assign({}, w);
      delete meta.transactions;
      return meta;
    }
    if (kind === 'wallet_tx') {
      const doc = readWalletDoc();
      const wallets = (doc && doc.wallets) || [];
      for (let i = 0; i < wallets.length; i++) {
        const tx = (wallets[i].transactions || []).find((t) => String(t && t.id) === String(recKey));
        if (tx) return Object.assign({}, tx, { walletId: wallets[i].id });
      }
      return undefined;
    }
    return undefined;
  }

  /* write one remote row into local storage (idempotent) */
  function applyRemote(row) {
    const S = sp();
    if (!S) return false;
    const K = S.KEYS;
    const kind = row.kind;
    const key = row.rec_key;
    const data = row.data;
    const deleted = !!row.deleted;

    if (kind === 'settings') {
      if (!deleted && data) writeKey(K.settings, data);
      return true;
    }
    if (kind === 'leave') {
      if (!deleted && data) writeKey(K.leaveBalance, data);
      return true;
    }
    if (kind === 'attendance') {
      const map = readKey(K.attendance, {}) || {};
      if (deleted || data == null) delete map[key];
      else map[key] = data;
      writeKey(K.attendance, map);
      return true;
    }
    if (kind === 'schedule') {
      const map = readKey(K.schedule, {}) || {};
      const code = data && data.code;
      if (deleted || !code) delete map[key];
      else map[key] = code;
      writeKey(K.schedule, map);
      return true;
    }
    if (kind === 'shifts') {
      const arr = readKey(K.shifts, []) || [];
      const i = arr.findIndex((s) => String(s && s.id) === String(key));
      if (deleted) { if (i >= 0) arr.splice(i, 1); }
      else if (data) { if (i >= 0) arr[i] = data; else arr.push(data); }
      writeKey(K.shifts, arr);
      return true;
    }
    if (kind === 'adjustments') {
      const arr = readKey(K.adjustments, []) || [];
      const i = arr.findIndex((a) => String(a && a.id) === String(key));
      if (deleted) { if (i >= 0) arr.splice(i, 1); }
      else if (data) { if (i >= 0) arr[i] = data; else arr.push(data); }
      writeKey(K.adjustments, arr);
      return true;
    }
    if (kind === 'wallet' || kind === 'wallet_item' || kind === 'wallet_tx') {
      const doc = readWalletDoc() || { version: 1, wallets: [] };
      if (!Array.isArray(doc.wallets)) doc.wallets = [];
      if (kind === 'wallet') {
        if (deleted || !data) return true;
        if ('manualSalaryOn' in data) doc.manualSalaryOn = data.manualSalaryOn;
        if ('manualSalary' in data) doc.manualSalary = data.manualSalary;
        if ('additionalIncome' in data) doc.additionalIncome = data.additionalIncome;
      } else if (kind === 'wallet_item') {
        const i = doc.wallets.findIndex((w) => String(w && w.id) === String(key));
        if (deleted) {
          if (i >= 0) doc.wallets.splice(i, 1);
        } else if (data) {
          const txs = i >= 0 && Array.isArray(doc.wallets[i].transactions) ? doc.wallets[i].transactions : [];
          const next = Object.assign({}, data, { transactions: txs });
          delete next.walletId;
          if (i >= 0) doc.wallets[i] = next; else doc.wallets.push(next);
        }
      } else {
        if (deleted || !data) {
          doc.wallets.forEach((w) => {
            if (Array.isArray(w.transactions)) w.transactions = w.transactions.filter((tx) => String(tx && tx.id) !== String(key));
          });
        } else {
          const w = doc.wallets.find((x) => String(x && x.id) === String(data.walletId));
          if (w) {
            if (!Array.isArray(w.transactions)) w.transactions = [];
            const tx = Object.assign({}, data);
            delete tx.walletId;
            const j = w.transactions.findIndex((t) => String(t && t.id) === String(key));
            if (j >= 0) w.transactions[j] = tx; else w.transactions.push(tx);
          }
        }
      }
      if (!writeWalletDoc(doc)) return false;
      /* المحفظة تحتفظ بنسخة في الذاكرة، فمجرد إعادة الرسم تعرض القديم.
         refreshFromStorage تُسقط الذاكرة وتقرأ ما كتبناه للتو. */
      try {
        if (global.SPWallet && typeof SPWallet.refreshFromStorage === 'function') {
          SPWallet.refreshFromStorage();
        } else if (global.SPWallet && typeof SPWallet.render === 'function') {
          SPWallet.render();
        }
      } catch (e) { console.warn('[Cloud] wallet refresh', e); }
      return true;
    }
    return false;
  }

  /* -------------------------------------------------------------- outbox */
  function outboxKey(kind, recKey) { return kind + '\u0000' + recKey; }

  function loadOutbox() {
    outbox = lsGet(LS_OUTBOX, {}) || {};
  }
  function saveOutbox() {
    lsSet(LS_OUTBOX, outbox);
    state.pending = Object.keys(outbox).length;
  }
  function enqueue(kind, recKey, deleted) {
    if (!state.signedIn || !recKey) return;
    if (KINDS.indexOf(kind) === -1) return;
    const k = outboxKey(kind, recKey);
    const prev = outbox[k];
    outbox[k] = { kind: kind, rec_key: String(recKey), deleted: !!deleted || !!(prev && prev.deleted) };
    saveOutbox();
    emit();
    schedulePush();
  }
  function enqueueAllLocal() {
    localRecords().forEach((r) => {
      const k = outboxKey(r.kind, r.rec_key);
      outbox[k] = { kind: r.kind, rec_key: String(r.rec_key), deleted: false };
    });
    saveOutbox();
  }
  function schedulePush() {
    if (pushTimer || !state.signedIn) return;
    pushTimer = global.setTimeout(() => {
      pushTimer = null;
      sync().catch(() => {});
    }, PUSH_DEBOUNCE_MS);
  }

  /* ----------------------------------------------------------------- push */
  async function push() {
    if (!state.signedIn) return;
    for (let round = 0; round < 20; round++) {
      const items = Object.keys(outbox).map((k) => outbox[k]);
      if (!items.length) return;
      const batch = items.slice(0, PUSH_BATCH);
      const rows = [];
      batch.forEach((it) => {
        const value = localRecord(it.kind, it.rec_key);
        if (it.deleted) {
          rows.push({ user_id: state.userId, kind: it.kind, rec_key: it.rec_key, data: {}, deleted: true });
        } else if (value !== undefined && value !== null) {
          rows.push({ user_id: state.userId, kind: it.kind, rec_key: it.rec_key, data: value, deleted: false });
        }
        /* value gone without a tombstone: drop it from the outbox */
      });

      if (rows.length) {
        const saved = await rest('shiftpro_records?on_conflict=user_id,kind,rec_key', {
          method: 'POST',
          headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
          body: JSON.stringify(rows)
        });
        if (Array.isArray(saved) && saved.length) {
          const newest = saved[saved.length - 1].updated_at;
          const cursor = lsGet(LS_CURSOR, null);
          if (!cursor || String(newest) > String(cursor)) lsSet(LS_CURSOR, newest);
        }
      }

      batch.forEach((it) => { delete outbox[outboxKey(it.kind, it.rec_key)]; });
      saveOutbox();
      if (batch.length < PUSH_BATCH) return;
    }
  }

  /* ----------------------------------------------------------------- pull */
  async function pull(reset) {
    if (!state.signedIn) return 0;
    let cursor = reset ? null : lsGet(LS_CURSOR, null);
    if (reset) lsSet(LS_CURSOR, null);
    let applied = 0;

    for (let round = 0; round < 40; round++) {
      let query = 'shiftpro_records?select=kind,rec_key,data,deleted,updated_at'
        + '&order=updated_at.asc&limit=' + PULL_LIMIT;
      if (cursor) query += '&updated_at=gt.' + encodeURIComponent(cursor);

      const rows = await rest(query);
      if (!Array.isArray(rows) || !rows.length) break;

      let changed = false;
      rows.forEach((row) => {
        if (outbox[outboxKey(row.kind, row.rec_key)]) return; /* local wins until pushed */
        if (applyRemote(row)) changed = true;
        cursor = row.updated_at;
      });
      lsSet(LS_CURSOR, cursor);
      applied += rows.length;
      if (changed) refreshUI();
      if (rows.length < PULL_LIMIT) break;
    }
    return applied;
  }

  function refreshUI() {
    const S = sp();
    if (S && typeof S.notify === 'function') {
      try { S.notify(); } catch (e) { console.warn('[Cloud] notify', e); }
    }
    try { global.dispatchEvent(new CustomEvent('shiftpro-cloud-applied')); } catch (e) {}
  }

  /* ----------------------------------------------------------------- sync */
  function sync() {
    if (!state.signedIn || !CFG) return Promise.resolve(null);
    if (syncInFlight) return syncInFlight;
    state.syncing = true;
    emit();
    syncInFlight = (async () => {
      try {
        await push();
        await pull(false);
        state.error = null;
        state.lastSync = new Date().toISOString();
        lsSet(LS_LAST, state.lastSync);
      } catch (e) {
        state.error = e && e.message ? e.message : String(e);
        if (e && e.status === 401) {
          /* refresh token is gone: drop the session, keep the local data */
          saveSession(null);
          stopLoop();
        }
        throw e;
      } finally {
        state.syncing = false;
        syncInFlight = null;
        emit();
      }
    })();
    return syncInFlight;
  }

  async function cloudHasRows() {
    const rows = await rest('shiftpro_records?select=rec_key&limit=1');
    return Array.isArray(rows) && rows.length > 0;
  }

  async function firstSync() {
    const has = await cloudHasRows();
    if (!has && importLocalOnSignIn) enqueueAllLocal();
    await pull(true);
    await push();
    state.lastSync = new Date().toISOString();
    lsSet(LS_LAST, state.lastSync);
  }

  /* a different account on the same browser must not see the previous
     account's records, pending writes or sync position */
  function prepareForUser() {
    const owner = lsGet(LS_OWNER, null);
    if (owner && state.userId && owner !== state.userId) {
      lsSet(LS_OUTBOX, null);
      outbox = {};
      lsSet(LS_CURSOR, null);
      lsSet(LS_LAST, null);
      state.lastSync = null;
      try { if (sp() && typeof sp().clearAll === 'function') sp().clearAll(); } catch (e) { console.warn('[Cloud] reset', e); }
      refreshUI();
    }
    if (state.userId) lsSet(LS_OWNER, state.userId);
  }

  /* ------------------------------------------------------------- accounts */
  async function signUp(email, password, opts) {
    if (!CFG) throw new Error('cloud-not-configured');
    importLocalOnSignIn = !(opts && opts.importLocal === false);
    state.error = null;
    state.needsEmailConfirm = false;
    const data = await authCall('/auth/v1/signup', {
      email: email,
      password: password,
      /* come back to this exact page after the confirmation link */
      data: {
        full_name: (opts && opts.fullName) || undefined,
        phone: (opts && opts.phone) || undefined
      },
      options: { emailRedirectTo: global.location.origin + global.location.pathname }
    });
    if (data && data.access_token) {
      saveSession(data);
      await afterSignIn();
      return { signedIn: true };
    }
    state.needsEmailConfirm = true;
    emit();
    return { signedIn: false, needsEmailConfirm: true };
  }

  async function signIn(email, password, opts) {
    if (!CFG) throw new Error('cloud-not-configured');
    importLocalOnSignIn = !(opts && opts.importLocal === false);
    state.error = null;
    const data = await authCall('/auth/v1/token?grant_type=password', { email: email, password: password });
    saveSession(data);
    await afterSignIn();
    return { signedIn: true };
  }

  /* keep the name the person typed at sign-up as the app's own name */
  function adoptProfileName() {
    try {
      const meta = (session && session.user_metadata) || {};
      const name = meta.full_name || meta.name;
      if (!name) return;
      const S = sp();
      if (!S) return;
      const cur = S.getSettings();
      if (!cur.name) S.saveSettings({ name: String(name) });
    } catch (e) { /* cosmetic only */ }
  }

  async function afterSignIn() {
    emit();
    try {
      prepareForUser();
      adoptProfileName();
      await firstSync();
    } catch (e) {
      state.error = e && e.message ? e.message : String(e);
    }
    startLoop();
    emit();
  }

  async function resetPassword(email) {
    if (!CFG) throw new Error('cloud-not-configured');
    await authCall('/auth/v1/recover', {
      email: email,
      options: { emailRedirectTo: global.location.origin + global.location.pathname }
    });
    return true;
  }

  async function signOut() {
    try {
      if (session && session.access_token) {
        await authCall('/auth/v1/logout', null, { token: session.access_token });
      }
    } catch (e) { /* logging out locally is enough */ }
    saveSession(null);
    stopLoop();
    emit();
    try { global.dispatchEvent(new CustomEvent('shiftpro-cloud-signed-out')); } catch (e) {}
  }

  /* ---------------------------------------------------------------- loop */
  function startLoop() {
    stopLoop();
    if (!state.signedIn) return;
    pollTimer = global.setInterval(() => {
      if (global.document && global.document.visibilityState === 'hidden') return;
      sync().catch(() => {});
    }, POLL_MS);
  }
  function stopLoop() {
    if (pollTimer) { global.clearInterval(pollTimer); pollTimer = null; }
  }

  /* --------------------------------------------------------------- hooks */
  function installHooks() {
    const S = sp();
    if (!S || S.__cloudHooked) return;
    S.__cloudHooked = true;

    function wrap(name, after) {
      const orig = S[name];
      if (typeof orig !== 'function') return;
      S[name] = function () {
        const result = orig.apply(this, arguments);
        try { after.apply(null, arguments); } catch (e) { console.warn('[Cloud] hook ' + name, e); }
        return result;
      };
    }

    wrap('saveSettings', () => enqueue('settings', 'singleton'));
    wrap('setEntry', (dstr) => enqueue('attendance', dstr));
    wrap('deleteEntry', (dstr) => enqueue('attendance', dstr, true));
    wrap('setSchedule', (dstr, code) => enqueue('schedule', dstr, !code));
    wrap('setScheduleMany', (entries) => {
      Object.keys(entries || {}).forEach((d) => enqueue('schedule', d, !entries[d]));
    });
    wrap('saveShifts', () => {
      (S.getShifts() || []).forEach((s) => { if (s && s.id) enqueue('shifts', s.id); });
    });
    wrap('upsertShift', (shift) => { if (shift && shift.id) enqueue('shifts', shift.id); });
    wrap('deleteShift', (id) => enqueue('shifts', id, true));
    wrap('addAdjustment', (adj) => { if (adj && adj.id) enqueue('adjustments', adj.id); });
    wrap('deleteAdjustment', (id) => enqueue('adjustments', id, true));
    wrap('saveLeaveBalance', () => enqueue('leave', 'singleton'));
    wrap('importAll', () => { if (state.signedIn) { enqueueAllLocal(); schedulePush(); } });
  }

  /* the confirmation email lands back here with the session in the URL
     fragment; adopt it so the person is signed in after one click */
  function adoptHashSession() {
    try {
      const hash = String(global.location.hash || '');
      if (hash.length < 3) return false;
      const params = new URLSearchParams(hash.slice(1));
      const access = params.get('access_token');
      const refresh = params.get('refresh_token');
      if (!access || !refresh) return false;
      saveSession({
        access_token: access,
        refresh_token: refresh,
        expires_in: params.get('expires_in') || 3600,
        user: null
      });
      /* user id is needed for writes: read it from the token itself */
      try {
        const payload = JSON.parse(atob(String(access).split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
        if (payload && payload.sub) {
          session.user_id = payload.sub;
          session.email = payload.email || session.email;
          state.userId = payload.sub;
          state.email = session.email;
          lsSet(LS_SESSION, session);
        }
      } catch (e) { /* keep what we have */ }
      try { global.history.replaceState(null, '', global.location.pathname + global.location.search); } catch (e) {}
      return true;
    } catch (e) { return false; }
  }

  /* ----------------------------------------------------------------- init */
  function init() {
    if (!CFG) return;
    adoptHashSession();
    loadSession();
    loadOutbox();
    installHooks();
    emit();

    if (state.signedIn) {
      prepareForUser();
      startLoop();
      /* first run on this device (also the case right after someone clicks
         the confirmation link): upload what is here, then catch up */
      if (!lsGet(LS_CURSOR, null)) firstSync().catch(() => {});
      else sync().catch(() => {});
    }

    global.addEventListener('online', () => { if (state.signedIn) sync().catch(() => {}); });
    global.document && global.document.addEventListener('visibilitychange', () => {
      if (state.signedIn && global.document.visibilityState === 'visible') sync().catch(() => {});
    });
    global.addEventListener('shiftpro-cloud-request-sync', () => { if (state.signedIn) sync().catch(() => {}); });
  }

  global.SPCloud = {
    init,
    subscribe,
    status,
    signUp,
    signIn,
    signOut,
    resetPassword,
    sync,
    syncNow: sync,
    pendingCount: () => Object.keys(outbox).length,
    /* المحفظة تنادي هذا بعد كل حفظ، فتدخل تغييراتها في نفس الطابور */
    onWalletChange: (kind, recKey, deleted) => {
      if (!WALLET_SYNC) return;
      if (KINDS.indexOf(kind) === -1) return;
      enqueue(kind, recKey, deleted);
      if (state.signedIn) schedulePush();
    },
    localRecords
  };

  if (global.document && global.document.readyState === 'loading') {
    global.document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);

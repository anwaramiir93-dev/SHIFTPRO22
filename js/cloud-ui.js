/* =========================================================================
   cloud-ui.js — the account screen (sign up / sign in / sign out)
   -------------------------------------------------------------------------
   Adds one sheet to the app: "الحساب والمزامنة". It talks to SPCloud and
   shows what is really happening: signed in as whom, how many changes are
   waiting, when the last sync ran, and the server's error text when
   something fails.
   ========================================================================= */
(function (global) {
  'use strict';

  function $(sel) { return global.document.querySelector(sel); }
  function isEN() {
    try {
      const lang = (global.SPi18n && global.SPi18n.getLocale && global.SPi18n.getLocale())
        || global.document.documentElement.lang
        || 'ar';
      return String(lang).toLowerCase().indexOf('en') === 0;
    } catch (e) { return false; }
  }
  function T(ar, en) { return isEN() ? en : ar; }

  const state = { mode: 'signin', busy: false, prompted: false };
  const LS_PROMPTED = 'shiftpro.cloud.prompted';

  /* static texts, in the language the app is showing right now */
  function applyStaticText() {
    const en = isEN();
    const set = (sel, text) => { const el = $(sel); if (el) el.textContent = text; };
    set('#cloudSheetTitle', en ? 'Account & sync' : 'الحساب والمزامنة');
    set('#cloudSheetSub', en ? 'Sign in so your data shows up on all your devices' : 'سجّل دخولك عشان بياناتك تظهر على كل أجهزتك');
    set('#cloudTabSignIn', en ? 'Sign in' : 'تسجيل الدخول');
    set('#cloudTabSignUp', en ? 'New account' : 'حساب جديد');
    set('#cloudEmailLabel', en ? 'Email' : 'البريد الإلكتروني');
    set('#cloudPasswordLabel', en ? 'Password' : 'كلمة المرور');
    set('#cloudImportLabel', en ? 'Upload this device\'s records to the account' : 'ارفع بيانات الجهاز دي على الحساب');
    set('#cloudHint', en
      ? 'Your data is stored on your own account only. Nobody else can see it.'
      : 'بياناتك بتتخزن على حسابك انت بس، ومحدش تاني يقدر يشوفها.');
    set('#cloudSyncBtn', en ? 'Sync now' : 'مزامنة الآن');
    set('#cloudSignOutBtn', en ? 'Sign out' : 'تسجيل الخروج');
    set('#closeCloudBtn', en ? 'Close' : 'إغلاق');
    set('#cloudSkipBtn', en ? 'Use without an account' : 'استخدم من غير حساب');
    const hb = $('#accountQuickBtn');
    if (hb) {
      const label = en ? 'Account and sync' : 'الحساب والمزامنة';
      hb.setAttribute('aria-label', label);
      hb.setAttribute('title', label);
    }
    const label = $('#moreCloudBtn .label');
    if (label) label.textContent = en ? 'Account & sync' : 'الحساب والمزامنة';
    const btn = $('#cloudSubmitBtn');
    if (btn && !state.busy) btn.textContent = state.mode === 'signin'
      ? (en ? 'Sign in' : 'تسجيل الدخول')
      : (en ? 'Create account' : 'إنشاء حساب');
  }

  function setMsg(text, kind) {
    const el = $('#cloudMsg');
    if (!el) return;
    el.textContent = text || '';
    el.className = 'cloud-msg' + (kind ? ' ' + kind : '');
  }

  function setMode(mode) {
    state.mode = mode;
    const tabIn = $('#cloudTabSignIn');
    const tabUp = $('#cloudTabSignUp');
    const btn = $('#cloudSubmitBtn');
    const pass = $('#cloudPassword');
    if (tabIn) tabIn.classList.toggle('active', mode === 'signin');
    if (tabUp) tabUp.classList.toggle('active', mode === 'signup');
    if (btn) btn.textContent = mode === 'signin'
      ? T('تسجيل الدخول', 'Sign in')
      : T('إنشاء حساب', 'Create account');
    if (pass) pass.setAttribute('autocomplete', mode === 'signin' ? 'current-password' : 'new-password');
    setMsg('');
  }

  function paintHeader(s) {
    const label = $('#accountQuickLabel');
    const btn = $('#accountQuickBtn');
    if (!label) return;
    if (s && s.signedIn) {
      const short = String(s.email || '').split('@')[0] || T('حسابي', 'Account');
      label.textContent = short;
      if (btn) btn.classList.add('signed-in');
    } else {
      label.textContent = T('دخول', 'Sign in');
      if (btn) btn.classList.remove('signed-in');
    }
  }

  function render() {
    const s = (global.SPCloud && global.SPCloud.status()) || {};
    paintHeader(s);
    const out = $('#cloudSignedOut');
    const inn = $('#cloudSignedIn');
    if (!out || !inn) return;

    if (!s.configured) {
      out.hidden = true;
      inn.hidden = true;
      setMsg(T('المزامنة السحابية غير مهيّأة في هذا الإصدار.', 'Cloud sync is not configured in this build.'), 'error');
      return;
    }

    out.hidden = !!s.signedIn;
    inn.hidden = !s.signedIn;

    if (s.signedIn) {
      const email = $('#cloudAccountEmail');
      if (email) email.textContent = s.email || '';
      const st = $('#cloudStatus');
      if (st) {
        const bits = [];
        if (s.syncing) bits.push(T('جارٍ المزامنة…', 'Syncing…'));
        else if (s.lastSync) {
          const d = new Date(s.lastSync);
          bits.push(T('آخر مزامنة: ', 'Last sync: ') + d.toLocaleTimeString(isEN() ? 'en-GB' : 'ar-EG', { hour: '2-digit', minute: '2-digit' }));
        } else bits.push(T('لسه ما زامنتش', 'Not synced yet'));
        bits.push(s.pending
          ? T('· ' + s.pending + ' تغيير في الانتظار', '· ' + s.pending + ' change(s) waiting')
          : T('· كله متزامن', '· all synced'));
        st.textContent = bits.join(' ');
      }
      if (s.error) setMsg(s.error, 'error');
      else setMsg('');
    } else if (s.needsEmailConfirm) {
      setMsg(T('بعتنالك لينك تأكيد على الإيميل. افتحه وبعدين سجّل الدخول.', 'We sent a confirmation link to your email. Open it, then sign in.'), 'ok');
    }
  }

  function setBusy(busy) {
    state.busy = busy;
    const btn = $('#cloudSubmitBtn');
    if (btn) {
      btn.disabled = busy;
      btn.classList.toggle('loading', busy);
    }
  }

  async function submit() {
    if (state.busy || !global.SPCloud) return;
    const emailEl = $('#cloudEmail');
    const passEl = $('#cloudPassword');
    const email = (emailEl && emailEl.value || '').trim();
    const importEl = $('#cloudImportLocal');
    const importLocal = importEl ? !!importEl.checked : true;
    const password = (passEl && passEl.value) || '';

    if (!email || email.indexOf('@') < 1) {
      setMsg(T('اكتب بريد إلكتروني صحيح.', 'Enter a valid email address.'), 'error');
      return;
    }
    if (password.length < 6) {
      setMsg(T('كلمة المرور 6 حروف على الأقل.', 'Password must be at least 6 characters.'), 'error');
      return;
    }

    setBusy(true);
    setMsg(T('لحظة…', 'One moment…'));
    try {
      if (state.mode === 'signup') {
        const res = await global.SPCloud.signUp(email, password, { importLocal: importLocal });
        if (res && res.needsEmailConfirm) {
          setMsg(T('تم إنشاء الحساب. افتح لينك التأكيد اللي بعتناه على ' + email + ' وبعدين سجّل الدخول.',
            'Account created. Open the confirmation link we sent to ' + email + ', then sign in.'), 'ok');
        } else {
          setMsg(T('تم إنشاء الحساب وتم تسجيل الدخول.', 'Account created and signed in.'), 'ok');
          if (passEl) passEl.value = '';
        }
      } else {
        await global.SPCloud.signIn(email, password, { importLocal: importLocal });
        if (passEl) passEl.value = '';
        setMsg(T('تم تسجيل الدخول.', 'Signed in.'), 'ok');
      }
    } catch (e) {
      const raw = (e && e.message) || String(e);
      setMsg(translateError(raw), 'error');
    } finally {
      setBusy(false);
      render();
    }
  }

  function translateError(raw) {
    const msg = String(raw || '');
    const low = msg.toLowerCase();
    if (low.indexOf('invalid login credentials') !== -1) return T('الإيميل أو كلمة المرور غلط.', 'Wrong email or password.');
    if (low.indexOf('email not confirmed') !== -1) return T('لازم تأكد الإيميل الأول من اللينك اللي بعتناه.', 'Confirm your email first from the link we sent.');
    if (low.indexOf('already registered') !== -1 || low.indexOf('already been registered') !== -1) return T('الإيميل ده عليه حساب بالفعل. سجّل الدخول.', 'That email already has an account. Sign in instead.');
    if (low.indexOf('password should be') !== -1) return T('كلمة المرور ضعيفة. جرّب واحدة أطول.', 'That password is too weak. Try a longer one.');
    if (low.indexOf('rate limit') !== -1) return T('محاولات كتير في وقت قصير. استنى شوية وجرّب تاني.', 'Too many attempts. Wait a moment and try again.');
    if (low.indexOf('failed to fetch') !== -1 || low.indexOf('networkerror') !== -1) return T('مفيش اتصال بالإنترنت.', 'No internet connection.');
    return msg;
  }

  async function signOut() {
    if (!global.SPCloud) return;
    setMsg(T('بنسجّل الخروج…', 'Signing out…'));
    try { await global.SPCloud.signOut(); } catch (e) { /* local sign-out is enough */ }
    setMsg(T('تم تسجيل الخروج. بياناتك على الجهاز زي ما هي.', 'Signed out. Your data on this device is untouched.'), 'ok');
    render();
  }

  async function syncNow() {
    if (!global.SPCloud) return;
    const btn = $('#cloudSyncBtn');
    if (btn) btn.disabled = true;
    try {
      await global.SPCloud.sync();
      setMsg(T('تمت المزامنة.', 'Synced.'), 'ok');
    } catch (e) {
      setMsg(translateError((e && e.message) || e), 'error');
    } finally {
      if (btn) btn.disabled = false;
      render();
    }
  }

  function markPrompted() {
    state.prompted = true;
    try { global.localStorage.setItem(LS_PROMPTED, '1'); } catch (e) {}
  }

  function skip() {
    markPrompted();
    close();
  }

  function open(opts) {
    if (opts && opts.prompt) state.prompted = true;
    applyStaticText();
    const overlay = $('#cloudOverlay');
    const sheet = $('#cloudSheet');
    if (overlay) overlay.classList.add('show');
    if (sheet) sheet.classList.add('show');
    setMode('signin');
    render();
    try { sheet && sheet.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) {}
  }

  function close() {
    const overlay = $('#cloudOverlay');
    const sheet = $('#cloudSheet');
    if (overlay) overlay.classList.remove('show');
    if (sheet) sheet.classList.remove('show');
  }

  function init() {
    const on = (sel, ev, fn) => {
      const el = $(sel);
      if (el) el.addEventListener(ev, fn);
    };

    on('#cloudTabSignIn', 'click', () => setMode('signin'));
    on('#cloudTabSignUp', 'click', () => setMode('signup'));
    on('#cloudSubmitBtn', 'click', submit);
    on('#cloudSyncBtn', 'click', syncNow);
    on('#cloudSignOutBtn', 'click', signOut);
    on('#closeCloudBtn', 'click', () => { markPrompted(); close(); });
    on('#cloudSkipBtn', 'click', skip);
    on('#accountQuickBtn', 'click', () => open());
    on('#cloudOverlay', 'click', close);
    on('#cloudPassword', 'keydown', (e) => { if (e.key === 'Enter') submit(); });

    applyStaticText();
    if (global.SPCloud) {
      global.SPCloud.subscribe((s) => {
        if (s && s.signedIn) markPrompted();
        render();
      });
    }
    if (global.SPi18n && global.SPi18n.subscribe) global.SPi18n.subscribe(applyStaticText);
    render();

    /* first run for a signed-out person: offer an account once, never nag */
    try {
      const already = global.localStorage.getItem(LS_PROMPTED);
      const st = global.SPCloud && global.SPCloud.status();
      if (st && st.configured && !st.signedIn && !already) {
        global.setTimeout(() => { if (!(global.SPCloud.status() || {}).signedIn) open({ prompt: true }); }, 1400);
      }
    } catch (e) {}
  }

  global.SPCloudUI = { init, open, close, render };

  if (global.document && global.document.readyState === 'loading') {
    global.document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);

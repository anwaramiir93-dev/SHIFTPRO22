/* =========================================================================
   auth-gate.js — the full-screen sign-in page
   -------------------------------------------------------------------------
   The app opens on this page. Nothing of the app is usable until the person
   is signed in, unless they choose to open the records already on this
   device (offered whenever the account service cannot be reached, so nobody
   is ever locked out of their own data).
   ========================================================================= */
(function (global) {
  'use strict';

  const LS_BYPASS = 'shiftpro.auth.localOnly';

  function $(sel) { return global.document.querySelector(sel); }
  function isEN() {
    try {
      const lang = (global.SPi18n && global.SPi18n.getLocale && global.SPi18n.getLocale())
        || global.document.documentElement.lang || 'ar';
      return String(lang).toLowerCase().indexOf('en') === 0;
    } catch (e) { return false; }
  }
  function T(ar, en) { return isEN() ? en : ar; }

  const state = { mode: 'signin', busy: false };

  function setError(text) {
    const el = $('#authError');
    if (!el) return;
    el.textContent = text || '';
    el.classList.toggle('show', !!text);
  }

  function setMode(mode) {
    state.mode = mode;
    const a = $('#authTabSignIn');
    const b = $('#authTabSignUp');
    const submit = $('#authSubmit');
    const pass = $('#authPassword');
    if (a) a.classList.toggle('active', mode === 'signin');
    if (b) b.classList.toggle('active', mode === 'signup');
    if (submit) submit.textContent = mode === 'signin' ? T('دخول', 'Sign in') : T('إنشاء حساب', 'Create account');
    if (pass) pass.setAttribute('autocomplete', mode === 'signin' ? 'current-password' : 'new-password');
    const extra = $('#authSignupFields');
    if (extra) extra.hidden = mode !== 'signup';
    const nm = $('#authName');
    if (nm) nm.required = mode === 'signup';
    setError('');
  }

  function setBusy(busy) {
    state.busy = busy;
    const btn = $('#authSubmit');
    if (btn) {
      btn.disabled = busy;
      btn.classList.toggle('loading', busy);
    }
  }

  function showOffline(reason) {
    const box = $('#authOffline');
    const note = $('#authOfflineNote');
    if (note) note.textContent = reason || T('مش قادرين نوصل للسيرفر دلوقتي.', 'We cannot reach the server right now.');
    if (box) box.hidden = false;
  }
  function hideOffline() {
    const box = $('#authOffline');
    if (box) box.hidden = true;
  }

  function isBypassed() {
    try { return global.sessionStorage.getItem(LS_BYPASS) === '1'; } catch (e) { return false; }
  }
  function setBypassed(on) {
    try {
      if (on) global.sessionStorage.setItem(LS_BYPASS, '1');
      else global.sessionStorage.removeItem(LS_BYPASS);
    } catch (e) {}
  }

  /* the welcome tour must never cover the sign-in page */
  function dropTour() {
    try {
      const nodes = global.document.querySelectorAll('.onboarding-overlay');
      for (let i = 0; i < nodes.length; i++) nodes[i].remove();
    } catch (e) {}
  }

  function visible(show) {
    const gate = $('#authGate');
    if (!gate) return;
    if (show) {
      dropTour();
      global.setTimeout(dropTour, 600);
      global.setTimeout(dropTour, 1800);
    }
    const wasHidden = gate.hidden;
    gate.hidden = !show;
    global.document.documentElement.classList.toggle('auth-locked', !!show);
    if (!show && wasHidden) {
      try { global.dispatchEvent(new CustomEvent('shiftpro-auth-open')); } catch (e) {}
    }
  }

  function refresh() {
    const s = (global.SPCloud && global.SPCloud.status()) || {};
    if (!s.configured) { visible(false); return; }
    if (s.signedIn || isBypassed()) { visible(false); return; }
    visible(true);
  }

  function translateError(raw) {
    const msg = String(raw || '');
    const low = msg.toLowerCase();
    if (low.indexOf('invalid login credentials') !== -1) return T('البريد أو كلمة المرور غلط.', 'Wrong email or password.');
    if (low.indexOf('email not confirmed') !== -1) return T('لازم تأكد بريدك من اللينك اللي بعتناه على الإيميل.', 'Confirm your email from the link we sent you.');
    if (low.indexOf('already registered') !== -1 || low.indexOf('already been registered') !== -1) return T('البريد ده عليه حساب بالفعل. جرّب تدخل.', 'That email already has an account. Try signing in.');
    if (low.indexOf('password should be') !== -1) return T('كلمة المرور ضعيفة، خليها 6 حروف على الأقل.', 'That password is too weak. Use at least 6 characters.');
    if (low.indexOf('rate limit') !== -1 || low.indexOf('only request this after') !== -1 || low.indexOf('too many') !== -1) {
      return T('محاولات كتير، استنى دقيقة وجرب تاني.', 'Too many attempts. Wait a minute and try again.');
    }
    if (low.indexOf('failed to fetch') !== -1 || low.indexOf('network') !== -1) return T('مفيش اتصال بالإنترنت.', 'No internet connection.');
    if (low.indexOf('user not found') !== -1) return T('مفيش حساب بالبريد ده.', 'No account with that email.');
    if (low.indexOf('signups not allowed') !== -1 || low.indexOf('signup is disabled') !== -1) {
      return T('التسجيل مقفول حاليًا على السيرفر. جرّب تاني بعد شوية أو كلّم الدعم.', 'Sign-ups are currently switched off on the server. Try again later.');
    }
    return msg;
  }

  async function submit(event) {
    if (event) event.preventDefault();
    if (state.busy || !global.SPCloud) return;

    const emailEl = $('#authEmail');
    const passEl = $('#authPassword');
    const importEl = $('#authImportLocal');
    const email = (emailEl && emailEl.value || '').trim();
    const password = (passEl && passEl.value) || '';
    const importLocal = importEl ? !!importEl.checked : true;

    setError('');
    hideOffline();

    if (!email || email.indexOf('@') < 1) { setError(T('اكتب بريد إلكتروني صحيح.', 'Enter a valid email address.')); return; }
    if (password.length < 6) { setError(T('كلمة المرور 6 حروف على الأقل.', 'Password must be at least 6 characters.')); return; }

    let fullName = '';
    let phone = '';
    if (state.mode === 'signup') {
      fullName = (($('#authName') || {}).value || '').trim();
      phone = (($('#authPhone') || {}).value || '').trim().replace(/[\s-]/g, '');
      if (fullName.length < 2) { setError(T('اكتب اسمك.', 'Enter your name.')); return; }
      if (phone && !/^(\+20|0020|0)?1[0-9]{9}$/.test(phone)) {
        setError(T('رقم الموبايل مش مظبوط. اكتبه زي 01012345678 أو +201012345678.', 'That phone number does not look right. Use 01012345678 or +201012345678.'));
        return;
      }
    }

    setBusy(true);
    try {
      if (state.mode === 'signup') {
        const res = await global.SPCloud.signUp(email, password, { importLocal: importLocal, fullName: fullName, phone: phone });
        /* the name is written here as well as in the account metadata, so the
           home screen greets the person even if the metadata round-trip is slow */
        try {
          const S = global.SPStorage;
          if (S && fullName && !S.getSettings().name) S.saveSettings({ name: fullName });
        } catch (e) {}
        if (res && res.needsEmailConfirm) {
          setError('');
          const foot = $('#authFoot');
          if (foot) foot.textContent = T('تم إنشاء الحساب. افتح لينك التأكيد اللي بعتناه على ' + email + ' وبعدها سجّل الدخول.',
            'Account created. Open the confirmation link we sent to ' + email + ', then sign in.');
          setMode('signin');
        }
      } else {
        await global.SPCloud.signIn(email, password, { importLocal: importLocal });
      }
      if (passEl) passEl.value = '';
      refresh();
    } catch (e) {
      const raw = (e && e.message) || String(e);
      setError(translateError(raw));
      const low = String(raw).toLowerCase();
      if (low.indexOf('rate limit') !== -1 || low.indexOf('only request this after') !== -1 || low.indexOf('too many') !== -1) {
        startCooldown(60);
      }
      if (low.indexOf('failed to fetch') !== -1 || low.indexOf('network') !== -1) {
        showOffline(T('مفيش اتصال بالسيرفر. تقدر تفتح بيانات الجهاز وتكمل شغل، والمزامنة ترجع لما النت يرجع.',
          'The server is unreachable. You can open this device\'s records and keep working; sync resumes when the connection is back.'));
      }
    } finally {
      setBusy(false);
    }
  }

  let cooldownTimer = null;
  function startCooldown(seconds) {
    const btn = $('#authSubmit');
    if (!btn || cooldownTimer) return;
    let left = seconds;
    btn.disabled = true;
    btn.classList.add('loading');
    const base = btn.textContent;
    const tick = () => {
      if (left <= 0) {
        global.clearInterval(cooldownTimer);
        cooldownTimer = null;
        btn.disabled = false;
        btn.classList.remove('loading');
        btn.textContent = base;
        return;
      }
      btn.textContent = T('استنى ' + left + ' ثانية', 'Wait ' + left + 's');
      left -= 1;
    };
    tick();
    cooldownTimer = global.setInterval(tick, 1000);
  }

  async function forgot() {
    const emailEl = $('#authEmail');
    const email = (emailEl && emailEl.value || '').trim();
    if (!email || email.indexOf('@') < 1) {
      setError(T('اكتب بريدك الأول عشان نبعتلك لينك استعادة كلمة السر.', 'Type your email first so we can send the reset link.'));
      return;
    }
    if (!global.SPCloud || !global.SPCloud.resetPassword) return;
    setBusy(true);
    try {
      await global.SPCloud.resetPassword(email);
      setError('');
      const foot = $('#authFoot');
      if (foot) foot.textContent = T('بعتنا لينك استعادة كلمة السر على ' + email + '. افتحه وغيّر كلمة السر.',
        'We sent a password reset link to ' + email + '. Open it to set a new password.');
    } catch (e) {
      setError(translateError((e && e.message) || e));
    } finally {
      setBusy(false);
    }
  }

  function toggleEye() {
    const pass = $('#authPassword');
    const btn = $('#authEye');
    if (!pass) return;
    const showing = pass.type === 'text';
    pass.type = showing ? 'password' : 'text';
    if (btn) btn.classList.toggle('on', !showing);
  }

  function applyText() {
    const en = isEN();
    const set = (sel, text) => { const el = $(sel); if (el) el.textContent = text; };
    set('#authTabSignIn', en ? 'Sign in' : 'دخول');
    set('#authTabSignUp', en ? 'New account' : 'حساب جديد');
    set('#authImportLabel', en ? 'Upload this device\'s records to the account' : 'ارفع بيانات الجهاز دي على الحساب');
    set('#authForgot', en ? 'Forgot your password?' : 'نسيت كلمة السر؟');
    set('#authLocalBtn', en ? 'Open this device\'s records without an account' : 'افتح بيانات الجهاز من غير حساب');
    const sub = global.document.querySelector('.auth-sub');
    if (sub) sub.textContent = en ? 'Your shifts, attendance and pay in one place' : 'وردياتك وحضورك وراتبك في مكان واحد';
    const foot = $('#authFoot');
    if (foot && !foot.dataset.sticky) foot.textContent = en
      ? 'Your records are stored on your own account only. Nobody else can see them.'
      : 'بياناتك بتتخزن على حسابك انت بس، ومحدش تاني يقدر يشوفها.';
    setMode(state.mode);
  }

  /* لينك تأكيد أو استعادة منتهي: التطبيق كان يفتح صفحة الدخول بصمت */
  function checkAuthHash() {
    const h = String(global.location.hash || '');
    if (!h) return;
    const low = h.toLowerCase();
    if (low.indexOf('otp_expired') === -1 && low.indexOf('access_denied') === -1) return;
    setError(T('لينك التأكيد أو استعادة كلمة السر انتهت صلاحيته. اطلب لينك جديد من «نسيت كلمة السر؟».',
      'That confirmation or reset link has expired. Ask for a new one with "Forgot your password?".'));
    try { global.history.replaceState(null, '', global.location.pathname + global.location.search); } catch (e) {}
  }

  function init() {
    const on = (sel, ev, fn) => { const el = $(sel); if (el) el.addEventListener(ev, fn); };
    on('#authTabSignIn', 'click', () => setMode('signin'));
    on('#authTabSignUp', 'click', () => setMode('signup'));
    on('#authForm', 'submit', submit);
    on('#authEye', 'click', toggleEye);
    on('#authForgot', 'click', forgot);
    on('#authLocalBtn', 'click', () => {
      setBypassed(true);
      visible(false);
      try { global.dispatchEvent(new CustomEvent('shiftpro-auth-local-only')); } catch (e) {}
    });

    applyText();
    if (global.SPCloud) {
      global.SPCloud.subscribe(() => refresh());
      global.addEventListener('shiftpro-cloud-signed-out', () => { setBypassed(false); refresh(); });
    }
    if (global.SPi18n && global.SPi18n.subscribe) global.SPi18n.subscribe(applyText);
    refresh();
    checkAuthHash();
  }

  global.SPAuthGate = { init, refresh, setMode };

  if (global.document && global.document.readyState === 'loading') {
    global.document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);

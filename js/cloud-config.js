/* =========================================================================
   cloud-config.js — where SHIFTPRO finds its cloud database
   -------------------------------------------------------------------------
   Both values are PUBLIC by design: the publishable key identifies the app,
   not a person, and opens nothing without a signed-in user (row level
   security on the server allows each user to see only their own rows).
   Never put the secret key (sb_secret_...) or the database password here.
   ========================================================================= */
window.SHIFTPRO_CLOUD = {
  url: 'https://qrknepsxlllfckmgvvrb.supabase.co',
  key: 'sb_publishable_L7OdcTxZZN0IOJKXIxxDbw_XIsz3v5J',
  /* how often to look for changes made on another device, in milliseconds */
  pollMs: 30000,
  /* المحفظة الذكية تُزامَن أيضًا. مفعّل بعد تطبيق sql/wallet-sync.sql
     على قاعدة البيانات (قيد العمود kind صار يقبل الأنواع الثلاثة). */
  walletSync: true
};

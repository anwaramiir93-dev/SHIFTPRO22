-- =========================================================================
-- SHIFTPRO — wallet sync (phase 5)
-- -------------------------------------------------------------------------
-- Adds three record kinds to the sync table so the smart wallet reaches
-- every device:
--
--   wallet       one row,  rec_key = 'singleton'
--                { version, manualSalaryOn, manualSalary, additionalIncome }
--   wallet_item  one row per wallet, rec_key = wallet id
--                the wallet itself without its transactions
--   wallet_tx    one row per transaction, rec_key = transaction id
--                the transaction plus the id of the wallet it belongs to
--
-- One row per wallet and per transaction means two devices editing
-- different entries cannot overwrite each other's work.
--
-- Run this once in the Supabase SQL editor, then set walletSync: true in
-- js/cloud-config.js so the app starts sending wallet records. Until both
-- steps are done the app syncs everything else exactly as before.
-- =========================================================================

alter table public.shiftpro_records
  drop constraint if exists shiftpro_records_kind_check;

alter table public.shiftpro_records
  add constraint shiftpro_records_kind_check
  check (kind in (
    'settings', 'attendance', 'schedule', 'shifts', 'adjustments', 'leave',
    'wallet', 'wallet_item', 'wallet_tx'
  ));

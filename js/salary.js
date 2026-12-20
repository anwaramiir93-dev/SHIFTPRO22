/* ShiftPro - Salary Module
   Computes salary for a pay period.

   Official Holiday Rules:
   - Official holidays DO NOT block attendance.
   - If no attendance is recorded on an official holiday:
       0 salary hours.
   - If the employee works on an official holiday:
       Actual worked hours are counted normally.
       Additional official-holiday hours are added according
       to the employee/company selected multiplier.
   - Example with multiplier 1:
       8 worked + 8 official = 16 salary hours.
   - Official holidays never deduct personal leave balance.

   Exposes: window.SPSalary
*/
(function (global) {
  'use strict';

  const {
    $,
    el,
    fmtDate,
    parseDate,
    addDays,
    fmtNum,
    fmtCurrency,
    fmtHours,
    monthNamesAr,
    toast,
    onClickOnce
  } = SPUtils;

  const storage = SPStorage;

  // دالة ترجمة محلية
  function t(key, vars) {
    return global.SPi18n ? global.SPi18n.t(key, vars) : key;
  }

  // راتب بدقة منزلتين عشريتين بدل تقريب كل بند إلى جنيه كامل.
  function fmtSalaryCurrency(amount) {
    const locale = global.SPi18n && global.SPi18n.getLocale() === 'en'
      ? 'en-US'
      : 'ar-EG';
    try {
      return new Intl.NumberFormat(locale, {
        style: 'currency',
        currency: 'EGP',
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      }).format(Number(amount) || 0);
    } catch (e) {
      return fmtNum(Number(amount) || 0, 2) + ' ' + (locale === 'en-US' ? 'EGP' : 'ج.م');
    }
  }

  function monthName(i) {
    return global.SPi18n ? global.SPi18n.getMonthName(i) : monthNamesAr[i];
  }

  // =========================================================
  // Pay period
  // =========================================================

  function getPayPeriod(refDate) {
    return SPCalendar.getPayPeriod(refDate);
  }

  // =========================================================
  // Hourly rate
  // =========================================================

  function getHourlyRate() {
    const s = storage.getSettings();

    if (
      s.hourlyRate &&
      Number(s.hourlyRate) > 0
    ) {
      return Number(s.hourlyRate);
    }

    const monthly =
      Number(s.salary) || 0;

    const hours =
      Number(s.monthlyHours) || 1;

    return monthly / hours;
  }

  function getOvertimeHourlyRate() {
    const s =
      storage.getSettings();

    return (
      getHourlyRate() *
      (Number(s.overtimeRate) || 1.5)
    );
  }

  // =========================================================
  // Official holiday multiplier
  // =========================================================

  /* معامل العمل في العيد: كم مرة يُدفع سعر الساعة عن ساعة العمل في العيد */
  function getHolidayRate() {
    const s = storage.getSettings();
    let r = Number(s.holidayRate);
    if (!Number.isFinite(r) || r <= 0) r = 2.5;
    if (r > 5) r = 5;
    return r;
  }

  function getOfficialHolidayMultiplier() {
    const s =
      storage.getSettings();

    let multiplier =
      Number(
        s.officialHolidayRate
      );

    // Default:
    // 1 = same number of additional hours
    // Example:
    // 8 worked + 8 official = 16
    if (!Number.isFinite(multiplier)) {
      multiplier = 1;
    }

    if (multiplier < 0) {
      multiplier = 0;
    }

    if (multiplier > 5) {
      multiplier = 5;
    }

    return multiplier;
  }

  // =========================================================
  // Official holiday helpers
  // =========================================================

  function isOfficialHoliday(date) {
    if (
      !global.SPOfficialHolidays ||
      typeof global.SPOfficialHolidays.isOfficialHoliday !== 'function'
    ) {
      return false;
    }

    return global.SPOfficialHolidays.isOfficialHoliday(
      fmtDate(date)
    );
  }

  function getOfficialHolidayName(date) {
    if (
      !global.SPOfficialHolidays ||
      typeof global.SPOfficialHolidays.getOfficialHolidayName !== 'function'
    ) {
      return '';
    }

    return global.SPOfficialHolidays.getOfficialHolidayName(
      fmtDate(date)
    ) || '';
  }

  // =========================================================
  // Leave helpers
  // =========================================================

  function getLeaveHours(entry) {
    if (!entry) return 0;

    let hours =
      Number(entry.leaveHours);

    // Old leave records
    if (!Number.isFinite(hours)) {
      hours = 8;
    }

    if (hours < 0) hours = 0;
    if (hours > 24) hours = 24;

    return hours;
  }

  function normalizeLeaveType(type) {
    const value =
      String(type || 'annual')
        .trim()
        .toLowerCase();

    const aliases = {
      annual: 'annual',
      سنوية: 'annual',

      casual: 'casual',
      عارضة: 'casual',

      sick: 'sick',
      مرضية: 'sick',

      unpaid: 'unpaid',
      'بدون راتب': 'unpaid',
      بدون_راتب: 'unpaid',

      periodic: 'periodic',
      دورية: 'periodic',

      other: 'other',
      أخرى: 'other',
      اخرى: 'other'
    };

    return aliases[value] || 'annual';
  }

  function isPaidLeave(entry) {
    if (!entry) return false;

    const type =
      normalizeLeaveType(
        entry.leaveType
      );

    return type !== 'unpaid';
  }

  // =========================================================
  // Compute salary
  // =========================================================

  /* سعر الساعة من مجموعة إعدادات معيّنة (لا من المحفوظ الآن)،
     حتى نقدر نحسب فترة بإعداداتها القديمة. */
  function hourlyRateFor(s) {
    const manual = Number(s.hourlyRate);
    if (Number.isFinite(manual) && manual > 0) return manual;
    const monthly = Number(s.salary) || 0;
    const hours = Number(s.monthlyHours) || 1;
    return monthly / hours;
  }

  function computeSalary(start, end, override) {
    const s = override
      ? Object.assign({}, storage.getSettings(), override)
      : storage.getSettings();

    const baseRate = override
      ? hourlyRateFor(s)
      : getHourlyRate();

    const overtimeRate = override
      ? baseRate * (Number(s.overtimeRate) || 1.5)
      : getOvertimeHourlyRate();

    const officialHolidayMultiplier = override
      ? (Number.isFinite(Number(s.officialHolidayRate)) ? Number(s.officialHolidayRate) : 1)
      : getOfficialHolidayMultiplier();

    const holidayRate = override
      ? (function () {
          let r = Number(s.holidayRate);
          if (!Number.isFinite(r) || r <= 0) r = 2.5;
          if (r > 5) r = 5;
          return r;
        })()
      : getHolidayRate();

    /* طريقة الحساب يختارها المستخدم: افتراضيًا بالساعة (السلوك القديم)
       حتى لا يتغير أي رقم قبل أن يختار. */
    const monthlyMode =
      String(s.payMode || 'hours') === 'fixed';

    const counts = {
      A: 0,
      X: 0,
      L: 0,
      B: 0,
      H: 0   // أيام إجازة رسمية (افتراضية عند تفعيل holidaysAsLeave)
    };

    let baseHours = 0;
    let overtimeHours = 0;

    // Additional official holiday hours
    let officialHolidayHours = 0;

    // ساعات الإجازة الرسمية المدفوعة (عند تفعيل الخيارين معًا)
    let holidayPaidHours = 0;

    let lateTotal = 0;
    let earlyTotal = 0;

    /* دقائق تأخير لم تُخصم بعد من الساعات المدفوعة */
    let lateUnpaidMinutes = 0;

    /* ساعات الغياب بعدد ساعات وردية كل يوم */
    let absenceHours = 0;

    let paidLeaveHours = 0;
    let unpaidLeaveHours = 0;

    const dailyDetails = [];

    let d =
      new Date(start);

    /* مقارنة بالتاريخ لا بالوقت: تغيير التوقيت الصيفي يزيح الساعة
       فيتخطى الشرط آخر يوم في دورة الصرف (25) */
    const endKey = fmtDate(end);

    while (fmtDate(d) <= endKey) {
      const dstr =
        fmtDate(d);

      const entry =
        storage.getEntry(dstr);

      const status =
        entry
          ? entry.status
          : null;

      const officialHoliday =
        s.showHolidays !== false &&
        isOfficialHoliday(d);

      const officialHolidayName =
        officialHoliday
          ? getOfficialHolidayName(d)
          : '';

      /*
        خيار "اعتبار الإجازات الرسمية إجازة تلقائيًا":
        - يوم إجازة رسمية بدون أي سجل → يُعد يوم إجازة (H)
          ولا يُعد غيابًا ولا حضورًا.
        - إذا كان "الإجازات الرسمية مدفوعة" مفعّلًا
          يُضاف أجر يوم عادي (ساعات الوردية × سعر الساعة).
        - بدون تفعيل الخيارين: اليوم يبقى كما كان تمامًا
          (بدون سجلات = بدون قيمة) — السلوك الأصلي محفوظ.
      */
      if (
        !entry &&
        officialHoliday &&
        s.holidaysAsLeave
      ) {
        counts.H++;

        if (s.holidaysPaid) {
          const sh =
            Number(s.shiftHours) || 12;

          baseHours += sh;

          holidayPaidHours += sh;
        }

        dailyDetails.push({
          date: new Date(d),

          entry: null,

          actual: s.holidaysPaid ? (Number(s.shiftHours) || 12) : 0,

          ot: 0,

          late: 0,

          early: 0,

          value: s.holidaysPaid
            ? Math.round(
                (Number(s.shiftHours) || 12) * baseRate
              )
            : 0,

          officialHoliday,

          officialHolidayName,

          isAutoHoliday: true,

          officialHolidayHours: 0
        });

        d = addDays(d, 1);
        continue;
      }

      let actual = 0;
      let ot = 0;
      let late = 0;
      let early = 0;
      let value = 0;

      // =====================================================
      // Absence
      // =====================================================

      if (status === 'B') {
        counts.B++;

        const absentShift =
          storage.getShiftByCode(
            storage.getScheduledCode(dstr)
          );

        absenceHours +=
          absentShift && Number(absentShift.hours) > 0
            ? Number(absentShift.hours)
            : (Number(s.shiftHours) || 12);
      }

      // =====================================================
      // Leave
      // =====================================================

      else if (status === 'L') {

        // Official holiday is NOT personal leave.
        // Do not deduct it as annual/casual/etc.
        if (officialHoliday) {

          // A manually-created L record on an official
          // holiday contributes nothing to salary.
          actual = 0;

        } else {

          counts.L++;

          actual =
            getLeaveHours(entry);

          if (isPaidLeave(entry)) {

            baseHours +=
              actual;

            paidLeaveHours +=
              actual;

          } else {

            unpaidLeaveHours +=
              actual;
          }
        }
      }

      // =====================================================
      // Applied shift X
      // =====================================================

      else if (status === 'X') {

        counts.X++;

        actual =
          SPAttendance.computeActualHours(
            entry
          );

        ot =
          SPAttendance.computeOvertimeHours(
            d,
            entry
          );

        const regularHours =
          Math.max(
            0,
            actual - ot
          );

        baseHours +=
          regularHours;

        overtimeHours +=
          ot;

        // ===================================================
        // Official holiday
        // ===================================================

        if (
          officialHoliday &&
          actual > 0
        ) {

          officialHolidayHours +=
            actual *
            officialHolidayMultiplier;
        }
      }

      // =====================================================
      // Attendance A
      // =====================================================

      else if (status === 'A') {

        counts.A++;

        actual =
          SPAttendance.computeActualHours(
            entry
          );

        ot =
          SPAttendance.computeOvertimeHours(
            d,
            entry
          );

        const regularHours =
          Math.max(
            0,
            actual - ot
          );

        baseHours +=
          regularHours;

        overtimeHours +=
          ot;

        // ===================================================
        // Official holiday additional hours
        // ===================================================

        if (
          officialHoliday &&
          actual > 0
        ) {

          officialHolidayHours +=
            actual *
            officialHolidayMultiplier;
        }

        // ===================================================
        // Late / early
        // ===================================================

        if (
          entry &&
          entry.from
        ) {

          late =
            SPAttendance.computeLateMinutes(
              d,
              entry.from,
              entry
            );
        }

        if (
          entry &&
          entry.to
        ) {

          early =
            SPAttendance.computeEarlyLeaveMinutes(
              d,
              entry.to,
              entry
            );
        }

        lateTotal +=
          late;

        earlyTotal +=
          early;

        if (late > 0) {
          const lateShift =
            storage.getShiftByCode(
              storage.getScheduledCode(dstr)
            );

          const shiftMinutes =
            lateShift && Number(lateShift.hours) > 0
              ? Math.round(Number(lateShift.hours) * 60)
              : Math.round((Number(s.shiftHours) || 12) * 60);

          /* الدقائق التي نقصت من الساعات المدفوعة أصلًا */
          const lostMinutes =
            Math.max(
              0,
              shiftMinutes - Math.round(actual * 60)
            );

          lateUnpaidMinutes +=
            Math.max(0, late - lostMinutes);
        }
      }

      // =====================================================
      // Day value
      // =====================================================

      value =
        SPAttendance.dayValue(
          d,
          entry
        );

      dailyDetails.push({
        date:
          new Date(d),

        entry,

        actual,

        ot,

        late,

        early,

        value,

        officialHoliday,

        officialHolidayName,

        isAutoHoliday: false,

        officialHolidayHours:
          officialHoliday &&
          actual > 0
            ? actual *
              officialHolidayMultiplier
            : 0
      });

      d =
        addDays(d, 1);
    }

    // =========================================================
    // Adjustments
    // =========================================================

    const adjustments =
      storage
        .getAdjustments()
        .filter((a) => {

          const ad =
            parseDate(a.date);

          return (
            ad >= start &&
            ad <= end
          );
        });

    let bonus = 0;
    let allowance = 0;
    let deduction = 0;
    let advance = 0;

    adjustments.forEach((a) => {

      const amt =
        Number(a.amount) || 0;

      if (a.type === 'bonus') {
        bonus += amt;
      }

      else if (a.type === 'allowance') {
        allowance += amt;
      }

      else if (a.type === 'deduction') {
        deduction += amt;
      }

      else if (a.type === 'advance') {
        advance += amt;
      }
    });

    // =========================================================
    // Absence deduction
    // =========================================================

    let absenceDeduction = 0;

    if (s.deductAbsence) {

      /* خصم الغياب بعدد ساعات وردية اليوم نفسه، لا 12 ساعة دائمًا */
      absenceDeduction =
        absenceHours *
        baseRate;
    }

    // =========================================================
    // Late deduction
    // =========================================================

    let lateDeduction = 0;

    if (s.deductLate) {

      /* دقائق التأخير تُخصم من الساعات المدفوعة أصلًا (الساعات الفعلية)،
         فخصمها مرة ثانية كان يحمّل نفس الدقائق مرتين. يُخصم هنا فقط
         ما لم يُنقص من الساعات: تأخير عوّضه الموظف بالبقاء بعد الوردية. */
      lateDeduction =
        (lateUnpaidMinutes / 60) *
        baseRate;
    }

    // =========================================================
    // Salary totals
    // =========================================================

    /*
      Important:

      officialHolidayHours are ADDITIONAL salary hours.

      Example:
      actual = 8
      multiplier = 1

      normal:
      8 hours

      official:
      +8 hours

      total:
      16 hours
    */

    const workedHours =
      baseHours +
      overtimeHours;

    const monthlyHoursCfg =
      Number(s.monthlyHours) || 208;

    const monthlySalaryCfg =
      Number(s.salary) || 0;

    /* الساعات المعروضة والمحتسبة */
    const payableBaseHours =
      monthlyMode
        ? workedHours
        : baseHours;

    const payableOvertimeHours =
      monthlyMode
        ? Math.max(0, workedHours - monthlyHoursCfg)
        : overtimeHours;

    const totalHours =
      payableBaseHours +
      payableOvertimeHours +
      officialHolidayHours;

    const baseSalary =
      monthlyMode
        ? monthlySalaryCfg
        : baseHours * baseRate;

    const overtimeValue =
      payableOvertimeHours *
      overtimeRate;

    /* مقابل العمل في العيد: ساعات العيد × سعر الساعة × (معامل العيد − 1)
       معامل 2.5 = الأساس محسوب في الراتب + 1.5 إضافية، وهو ما كان يدفعه التطبيق */
    const holidayExtraFactor =
      Math.max(0, holidayRate - 1);

    const officialHolidayValue =
      officialHolidayHours *
      baseRate *
      holidayExtraFactor;

    const totalDeductions =
      deduction +
      advance +
      absenceDeduction +
      lateDeduction;

    const grossSalary =
      baseSalary +
      overtimeValue +
      officialHolidayValue +
      bonus +
      allowance;

    const netSalary =
      grossSalary -
      totalDeductions;

    // =========================================================
    // Result
    // =========================================================

    return {

      counts,

      baseHours:
        Math.round(
          payableBaseHours * 100
        ) / 100,

      overtimeHours:
        Math.round(
          payableOvertimeHours * 100
        ) / 100,

      monthlyMode,
      holidayRate,

      workedHours:
        Math.round(workedHours * 100) / 100,

      officialHolidayHours:
        Math.round(
          officialHolidayHours * 100
        ) / 100,

      holidayPaidHours:
        Math.round(
          holidayPaidHours * 100
        ) / 100,

      totalHours:
        Math.round(
          totalHours * 100
        ) / 100,

      paidLeaveHours:
        Math.round(
          paidLeaveHours * 100
        ) / 100,

      unpaidLeaveHours:
        Math.round(
          unpaidLeaveHours * 100
        ) / 100,

      lateTotal,
      earlyTotal,

      baseRate,
      overtimeRate,

      officialHolidayMultiplier,

      // Keep full precision in the calculation; round only for display.
      baseSalary,
      overtimeValue,
      officialHolidayValue,
      bonus,
      allowance,
      deduction,
      advance,
      absenceDeduction,
      lateDeduction,
      grossSalary,
      totalDeductions,
      netSalary,

      adjustments,

      dailyDetails
    };
  }

  // =========================================================
  // Render salary page
  // =========================================================

  /* =========================================================
     كشف المتأخرات
     كل فترة مسجّلة تُحسب مرتين: بإعدادات وقتها (من سجل التعديلات)
     وبإعداداتك الحالية. الفرق هو ما يستحق لك أو ما يُخصم منك.
     ========================================================= */

  function settingsAt(dateStr) {
    const current = storage.getSettings();
    const log = storage.getSalaryLog ? storage.getSalaryLog() : [];
    const at = new Date(String(dateStr) + 'T00:00:00').getTime();
    const merged = Object.assign({}, current);

    /* التراجع من الأحدث للأقدم: لكل حقل نأخذ «قيمته قبل» من أول تغيير
       حدث بعد تاريخ الفترة (أي التغيير الذي كان ساريًا وقتها)، لا من آخر
       تغيير. بدون ذلك، تغييران متعاكسان يعطيان فرقًا بالمقلوب. */
    const rolledBack = {};

    log
      .slice()
      .sort((a, b) => new Date(a.ts).getTime() - new Date(b.ts).getTime())
      .forEach((e) => {
        const t = new Date(e.ts).getTime();
        if (!(t > at)) return;
        if (e.from === null || e.from === undefined) return;
        if (rolledBack[e.field]) return;
        merged[e.field] = e.from;
        rolledBack[e.field] = true;
      });

    return merged;
  }

  function arrears() {
    const rows = [];
    const att = storage.getAttendance();
    const dates = Object.keys(att).sort();

    if (!dates.length || !global.SPCalendar) return rows;

    const first = SPCalendar.getPayPeriod(new Date(dates[0] + 'T12:00:00'));
    const today = new Date();
    let d = new Date(first.start);
    let guard = 0;

    while (d <= today && guard < 60) {
      const p = SPCalendar.getPayPeriod(d);
      const sKey = fmtDate(p.start);
      const eKey = fmtDate(p.end);

      const now = computeSalary(p.start, p.end);
      const then = computeSalary(p.start, p.end, settingsAt(sKey));

      const nowNet = Number(now.netSalary) || 0;
      const thenNet = Number(then.netSalary) || 0;
      const delta = Math.round((nowNet - thenNet) * 100) / 100;

      if (Math.abs(delta) >= 0.01) {
        rows.push({
          start: sKey,
          end: eKey,
          now: nowNet,
          then: thenNet,
          delta
        });
      }

      d = new Date(p.end.getFullYear(), p.end.getMonth(), p.end.getDate() + 1);
      guard++;
    }

    return rows;
  }

  function renderArrears() {
    const box = document.getElementById('arrearsList');
    if (!box) return;
    box.innerHTML = '';

    let rows = [];
    try {
      rows = arrears();
    } catch (e) {
      rows = [];
    }

    if (!rows.length) {
      const p = document.createElement('p');
      p.className = 'hint';
      p.textContent = t('arrears.none');
      box.appendChild(p);
      return;
    }

    let total = 0;

    rows.forEach((r) => {
      total += r.delta;

      const row = document.createElement('div');
      row.className = 'row between mb-2';

      const label = document.createElement('span');
      label.className = 'fs-sm muted';
      label.textContent = r.start + ' — ' + r.end;

      const val = document.createElement('strong');
      val.className = r.delta >= 0 ? 'success' : 'danger';
      val.textContent =
        (r.delta >= 0 ? '+ ' : '− ') + fmtSalaryCurrency(Math.abs(r.delta));

      row.appendChild(label);
      row.appendChild(val);
      box.appendChild(row);
    });

    const totalRow = document.createElement('div');
    totalRow.className = 'row between';
    const totalLabel = document.createElement('span');
    totalLabel.className = 'fw-bold';
    totalLabel.textContent = t('arrears.total');
    const totalVal = document.createElement('strong');
    totalVal.className = total >= 0 ? 'success' : 'danger';
    totalVal.textContent =
      (total >= 0 ? '+ ' : '− ') + fmtSalaryCurrency(Math.abs(total));
    totalRow.appendChild(totalLabel);
    totalRow.appendChild(totalVal);
    box.appendChild(totalRow);
  }

  function render() {

    const periodRef =
      SPCalendar.getPeriodRef();

    const {
      start,
      end
    } =
      getPayPeriod(
        periodRef
      );

    $('#periodLabel').textContent =
      `${start.getDate()} ` +
      `${monthName(start.getMonth())} — ` +
      `${end.getDate()} ` +
      `${monthName(end.getMonth())} ` +
      `${end.getFullYear()}`;

    const s =
      storage.getSettings();

    try { renderArrears(); } catch (e) {}
    try { renderAdjustmentStatement(); } catch (e) {}

    // صف "أيام إجازة رسمية" يظهر فقط عند تفعيل الاعتبار التلقائي
    const holidayRow = document.getElementById('pHolidayRow');
    if (holidayRow) {
      holidayRow.hidden = !(s.holidaysAsLeave && s.showHolidays !== false);
    }

    // تلميح دورة الصرف — نص مترجم مع أرقام الدورة الفعلية
    const cycleHint = document.getElementById('cycleHint');
    const cycleEndDay = s.cycleDay - 1 <= 0 ? 28 : s.cycleDay - 1;
    if (cycleHint) {
      cycleHint.textContent = t('salarypage.period_hint', { start: s.cycleDay, end: cycleEndDay });
    }

    const result =
      computeSalary(
        start,
        end
      );

    // Counts
    $('#pA').textContent =
      result.counts.A;

    $('#pX').textContent =
      result.counts.X;

    $('#pL').textContent =
      result.counts.L;

    $('#pB').textContent =
      result.counts.B;

    $('#pHoliday').textContent =
      result.counts.H || 0;

    // Hours
    $('#pBaseHours').textContent =
      fmtHours(
        result.baseHours
      );

    $('#pOvertimeHours').textContent =
      fmtHours(
        result.overtimeHours
      );

    $('#pHours').textContent =
      fmtHours(
        result.totalHours
      );

    // Rates
    $('#pRate').textContent =
      fmtNum(
        result.baseRate,
        2
      ) + ' ' + t('salarypage.currency_per_hour');

    $('#pOvertimeRate').textContent =
      fmtNum(
        result.overtimeRate,
        2
      ) + ' ' + t('salarypage.currency_per_hour');

    // Detailed salary breakdown: display all components separately.
    $('#pBaseSalary').textContent = fmtSalaryCurrency(result.baseSalary);
    /* راتب شهري ثابت: الراتب كامل مهما كانت الساعات */
    $('#pBaseFormula').textContent = result.monthlyMode
      ? t('salarypage.formula_base_monthly', {
          salary: fmtNum(Number(storage.getSettings().salary) || 0, 2),
          hours: fmtNum(result.baseHours, 2)
        })
      : t('salarypage.formula_base', {
          hours: fmtNum(result.baseHours, 2),
          rate: fmtNum(result.baseRate, 2)
        });

    $('#pOvertimeValue').textContent = fmtSalaryCurrency(result.overtimeValue);
    $('#pOvertimeFormula').textContent = t('salarypage.formula_overtime', {
      hours: fmtNum(result.overtimeHours, 2),
      rate: fmtNum(result.overtimeRate, 2)
    });

    const officialHolidayValueRow = document.getElementById('pOfficialHolidayValueRow');
    const holidayFormulaRow = document.getElementById('pOfficialHolidayFormulaRow');
    const showHolidayPay = result.officialHolidayValue > 0;
    if (officialHolidayValueRow) officialHolidayValueRow.hidden = !showHolidayPay;
    if (holidayFormulaRow) holidayFormulaRow.hidden = !showHolidayPay;
    const holidayFormula = document.getElementById('pOfficialHolidayFormula');
    if (holidayFormula) {
      holidayFormula.textContent = t('salarypage.formula_holiday', {
        hours: fmtNum(result.officialHolidayHours, 2),
        multiplier: fmtNum(Math.max(0, result.holidayRate - 1), 2),
        rate: fmtNum(result.baseRate, 2)
      });
    }
    const holidayValue = document.getElementById('pOfficialHolidayValue');
    if (holidayValue) holidayValue.textContent = fmtSalaryCurrency(result.officialHolidayValue);

    $('#pBonus').textContent = fmtSalaryCurrency(result.bonus);
    $('#pAllowance').textContent = fmtSalaryCurrency(result.allowance);
    $('#pGrossSalary').textContent = fmtSalaryCurrency(result.grossSalary);
    $('#pDeduction').textContent = fmtSalaryCurrency(result.deduction);
    $('#pAbsenceDeduction').textContent = fmtSalaryCurrency(result.absenceDeduction);
    $('#pLateDeduction').textContent = fmtSalaryCurrency(result.lateDeduction);
    $('#pTotalDeductions').textContent = fmtSalaryCurrency(result.totalDeductions);
    $('#pAdvance').textContent = fmtSalaryCurrency(result.advance);
    $('#pTotal').textContent = fmtSalaryCurrency(result.netSalary);

    /* معادلة الصافي: الإجمالي − الخصومات = الصافي، حتى يُقرأ الرقم من مصدره */
    const netFormula = document.getElementById('pNetFormula');
    if (netFormula) {
      netFormula.textContent = t('salarypage.net_formula', {
        gross: fmtSalaryCurrency(result.grossSalary),
        deductions: fmtSalaryCurrency(result.totalDeductions),
        net: fmtSalaryCurrency(result.netSalary)
      });
    }

    /* دقائق التأخير والانصراف المبكر بجانب مبلغ الخصم */
    const lateMinutes = document.getElementById('pLateMinutes');
    if (lateMinutes) {
      const late = Math.round(Number(result.lateTotal) || 0);
      const early = Math.round(Number(result.earlyTotal) || 0);
      lateMinutes.textContent =
        late || early
          ? t('salarypage.late_minutes', { late, early })
          : '';
    }

    /* ساعات الإجازة: المدفوعة وغير المدفوعة */
    const leaveHours = document.getElementById('pLeaveHours');
    if (leaveHours) {
      const paid = Number(result.paidLeaveHours) || 0;
      const unpaid = Number(result.unpaidLeaveHours) || 0;
      const row = document.getElementById('pLeaveHoursRow');
      if (row) row.hidden = !(paid || unpaid);
      leaveHours.textContent = t('salarypage.leave_hours', {
        paid: fmtNum(paid, 1),
        unpaid: fmtNum(unpaid, 1)
      });
    }

    renderAdjustments(
      result.adjustments
    );

    renderLock();
  }

  // =========================================================
  // Render adjustments
  // =========================================================

  /* ---------- قفل دورة الصرف ---------- */
  function renderLock() {
    const btn = document.getElementById('toggleLockBtn');
    const label = document.getElementById('lockBtnLabel');
    if (!btn || !label) return;

    const period = getPayPeriod(SPCalendar.getPeriodRef());
    const key = SPUtils.fmtDate(period.start);
    const locked = SPStorage.isPeriodLocked(key);

    label.textContent = locked ? t('lock.open') : t('lock.close');
    btn.classList.toggle('danger', !locked);

    const state = document.getElementById('lockState');
    if (state) {
      state.textContent = locked ? t('lock.state_locked') : t('lock.state_open');
    }
  }

  async function toggleLock() {
    const period = getPayPeriod(SPCalendar.getPeriodRef());
    const key = SPUtils.fmtDate(period.start);
    const locked = SPStorage.isPeriodLocked(key);

    const ok = await SPUtils.confirmDialog(
      locked ? t('lock.confirm_open') : t('lock.confirm_close'),
      {
        okText: locked ? t('lock.open') : t('lock.close'),
        danger: !locked,
        title: t('lock.title')
      }
    );
    if (!ok) return;

    SPStorage.setPeriodLock(key, !locked);
    renderLock();
    toast(locked ? t('lock.opened') : t('lock.closed'), 'success');
  }

  /* ---------- كشف السلف والخصومات والمكافآت ----------
     كل البنود المسجّلة في التطبيق، بإجمالي كل نوع وصافيها،
     لا الفترة المعروضة فقط. */
  function renderAdjustmentStatement() {
    const box = document.getElementById('adjustmentStatement');
    if (!box) return;
    box.innerHTML = '';

    const all = (storage.getAdjustments() || []).slice().sort((a, b) =>
      String(b.date).localeCompare(String(a.date))
    );

    if (!all.length) {
      box.appendChild(el('p', { class: 'hint' }, [t('adjstmt.none')]));
      return;
    }

    const totals = { bonus: 0, allowance: 0, deduction: 0, advance: 0 };

    all.forEach((a) => {
      const k = totals[a.type] === undefined ? null : a.type;
      if (k) totals[k] += Number(a.amount) || 0;
    });

    const typeLabel = (type) =>
      type === 'bonus'
        ? t('adj.type_bonus')
        : type === 'allowance'
          ? t('adj.type_allowance')
          : type === 'deduction'
            ? t('adj.type_deduction')
            : t('adj.type_advance');

    const summary = el('div', { style: 'margin-bottom:8px;' }, []);
    [
      ['bonus', 'adjstmt.total_bonus', 'success'],
      ['allowance', 'adjstmt.total_allowance', 'success'],
      ['deduction', 'adjstmt.total_deduction', 'danger'],
      ['advance', 'adjstmt.total_advance', 'danger']
    ].forEach(([key, labelKey, cls]) => {
      summary.appendChild(
        el('div', { class: 'row between mb-1' }, [
          el('span', { class: 'fs-sm muted' }, [t(labelKey)]),
          el('strong', { class: cls + ' fs-sm' }, [fmtSalaryCurrency(totals[key])])
        ])
      );
    });

    const net = totals.bonus + totals.allowance - totals.deduction - totals.advance;
    summary.appendChild(
      el('div', { class: 'row between' }, [
        el('span', { class: 'fw-bold fs-sm' }, [t('adjstmt.net')]),
        el('strong', { class: net >= 0 ? 'success' : 'danger' }, [
          (net >= 0 ? '+ ' : '− ') + fmtSalaryCurrency(Math.abs(net))
        ])
      ])
    );
    box.appendChild(summary);

    const list = el('div', { class: 'salary-log', style: 'margin-top:8px;' }, []);
    all.slice(0, 120).forEach((a) => {
      const positive = a.type === 'bonus' || a.type === 'allowance';
      list.appendChild(
        el('div', { class: 'salary-log-row' }, [
          el('span', { class: 'salary-log-when' }, [fmtDate(parseDate(a.date))]),
          el('span', { class: 'salary-log-what' }, [
            typeLabel(a.type) + (a.reason ? ' — ' + a.reason : '')
          ]),
          el('strong', { class: positive ? 'success' : 'danger' }, [
            (positive ? '+ ' : '− ') + fmtSalaryCurrency(Number(a.amount) || 0)
          ])
        ])
      );
    });
    box.appendChild(list);
  }

  function renderAdjustments(
    adjustments
  ) {

    const list =
      $('#adjustmentsList');

    list.innerHTML = '';

    if (
      adjustments.length === 0
    ) {

      list.appendChild(
        el('div', {
          class:
            'empty-state',
          style:
            'padding:24px 8px;'
        }, [
          el('div', {
            class:
              'fs-sm muted'
          }, [
            t('salarypage.empty_adj')
          ])
        ])
      );

      return;
    }

    adjustments.forEach((a) => {

      const sign =
        (
          a.type === 'bonus' ||
          a.type === 'allowance'
        )
          ? '+'
          : '−';

      const cls =
        (
          a.type === 'bonus' ||
          a.type === 'allowance'
        )
          ? 'success'
          : 'danger';

      const row =
        el('div', {
          class:
            'setting-row',
          style:
            'padding:8px 0;' +
            'border-bottom:1px solid var(--line-soft);'
        });

      const meta =
        el('div', {
          class: 'meta'
        });

      meta.appendChild(
        el('div', {
          class:
            't1 fs-sm'
        }, [
          a.type === 'bonus'
            ? t('adj.type_bonus')
            : a.type === 'allowance'
              ? t('adj.type_allowance')
              : a.type === 'deduction'
                ? t('adj.type_deduction')
                : t('adj.type_advance')
        ])
      );

      meta.appendChild(
        el('div', {
          class:
            't2 fs-sm'
        }, [
          `${fmtDate(parseDate(a.date))}` +
          `${a.reason ? ' — ' + a.reason : ''}`
        ])
      );

      row.appendChild(meta);

      row.appendChild(
        el('strong', {
          class:
            cls + ' fs-md'
        }, [
          sign +
          ' ' +
          fmtSalaryCurrency(
            a.amount
          )
        ])
      );

      const delBtn =
        el('button', {
          class:
            'icon-btn',
          style:
            'width:32px;' +
            'height:32px;' +
            'font-size:14px;',
          'aria-label':
            t('common.delete')
        }, [
          '×'
        ]);

      delBtn.addEventListener(
        'click',
        async () => {

          const ok =
            await SPUtils.confirmDialog(
              t('adj.delete_confirm'),
              {
                okText:
                  t('common.delete'),
                danger:
                  true
              }
            );

          if (!ok) return;

          storage.deleteAdjustment(
            a.id
          );

          SPUtils.toast(
            t('msg.deleted'),
            'success'
          );

          SPApp.onDataChange();
        }
      );

      row.appendChild(
        delBtn
      );

      list.appendChild(
        row
      );
    });
  }

  // =========================================================
  // Adjustment sheet
  // =========================================================

  function openAdjustmentSheet(
    preselectedDate
  ) {

    const overlay =
      $('#adjOverlay');

    const sheet =
      $('#adjSheet');

    /* العنوان يحمل span بـ data-i18n؛ الكتابة على textContent كانت تمحوها
       فيبقى العنوان عربيًا بعد تبديل اللغة. نحدّث الـ span إن وُجد. */
    const adjTitleEl = $('#adjTitle');
    const adjTitleSpan = adjTitleEl ? adjTitleEl.querySelector('[data-i18n]') : null;
    if (adjTitleSpan) adjTitleSpan.textContent = t('adj.sheet_title');
    else if (adjTitleEl) adjTitleEl.textContent = t('adj.sheet_title');

    $('#adjType').value =
      'bonus';

    $('#adjAmount').value =
      '';

    $('#adjReason').value =
      '';

    $('#adjDate').value =
      preselectedDate ||
      SPUtils.todayStr();

    overlay.classList.add(
      'show'
    );

    sheet.classList.add(
      'show'
    );
  }

  function closeAdjustmentSheet() {

    $('#adjOverlay')
      .classList.remove(
        'show'
      );

    $('#adjSheet')
      .classList.remove(
        'show'
      );
  }

  function saveAdjustment() {

    const type =
      $('#adjType').value;

    const amount =
      Number(
        $('#adjAmount').value
      ) || 0;

    const date =
      $('#adjDate').value;

    const reason =
      $('#adjReason').value.trim();

    if (amount <= 0) {

      toast(
        t('adj.enter_amount'),
        'warning'
      );

      return;
    }

    if (!date) {

      toast(
        t('adj.enter_date'),
        'warning'
      );

      return;
    }

    storage.addAdjustment({
      type,
      amount,
      date,
      reason
    });

    closeAdjustmentSheet();

    toast(
      t('adj.saved'),
      'success'
    );

    SPApp.onDataChange();
  }

  // =========================================================
  // Init
  // =========================================================

  function init() {
    const lockBtn = document.getElementById('toggleLockBtn');
    if (lockBtn) lockBtn.addEventListener('click', toggleLock);


    $('#prevPeriodBtn')
      .addEventListener(
        'click',
        onClickOnce(
          () =>
            SPCalendar.shiftPeriod(-1)
        )
      );

    $('#nextPeriodBtn')
      .addEventListener(
        'click',
        onClickOnce(
          () =>
            SPCalendar.shiftPeriod(1)
        )
      );

    $('#addAdjustmentBtn')
      .addEventListener(
        'click',
        onClickOnce(
          () =>
            openAdjustmentSheet()
        )
      );

    $('#saveAdjBtn')
      .addEventListener(
        'click',
        onClickOnce(
          saveAdjustment
        )
      );

    $('#cancelAdjBtn')
      .addEventListener(
        'click',
        closeAdjustmentSheet
      );

    $('#adjOverlay')
      .addEventListener(
        'click',
        closeAdjustmentSheet
      );
  }

  // =========================================================
  // Public API
  // =========================================================

  global.SPSalary = {

    init,

    render,

    computeSalary,

    getHourlyRate,

    getOvertimeHourlyRate,

    getPayPeriod,

    getLeaveHours,

    isPaidLeave,

    getOfficialHolidayMultiplier,

    isOfficialHoliday,

    arrears,

    renderArrears
  };

})(window);
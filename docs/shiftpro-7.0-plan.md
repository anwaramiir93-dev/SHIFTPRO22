# SHIFTPRO 7.0 — phased plan

Source: the specification the person sent on 20 December 2026, copied verbatim to
[`docs/shiftpro-7.0-spec.md`](shiftpro-7.0-spec.md). Phase order is his order. One line per item,
status updated as items close. Status values: `todo`, `doing`, `done`, `blocked`, `needs-approval`.

His execution rules, binding on every item: never delete a feature that works; never change the
app's identity or design wholesale; never change the payroll calculation without showing the result
first; keep Arabic and English; keep it working offline; no paid service without approval; never put
test data where his data lives; ship in phases with testing per phase; back up before any substantial
change.

## Phase 1 — إصلاحات ومراجعة النظام

| # | Item (his wording) | Phase | Status | Notes |
| --- | --- | --- | --- | --- |
| 1.1 | مراجعة جميع وظائف التطبيق واكتشاف الأخطاء وإصلاحها. | 1 — إصلاحات ومراجعة النظام | done | twelve pay periods (26 Dec 2025 - 25 Dec 2026) plus the year boundary (26 Dec 2026 - 25 Jan 2027) driven through the screens as a user, then reconciled: every period's base hours equal the sum of its days, base + overtime = worked, worked + holiday hours = total, and every delta is explained (unpaid leave, the two 24-hour shifts, the daylight-saving nights, one late start, 25 April as both holiday and DST day). 14 defects logged, 7 fixed. The rest are for his review: holiday multiplier, Sham El-Nessim, Ramadan hours, the reports hours label, the failed-save path, the salary-sheet guard, the clamped pay-cycle day. |
| 1.2 | مراجعة جميع معادلات حساب الرواتب وساعات العمل والإضافي والخصومات. | 1 — إصلاحات ومراجعة النظام | done | run 1 reconciled every line of three periods; the maths is now four user settings (طريقة الحساب، الساعات الشهرية، معامل العيد، معامل الإضافي) with today's values as defaults. Fixed defect: Egypt's daylight-saving change on 25 April 2026 made the day loop skip that day, the last day of the pay period, so it was missing from salary and reports. The loop now compares dates, not timestamps. |
| 1.3 | التأكد من صحة حساب الورديات الليلية والعابرة لمنتصف الليل. | 1 — إصلاحات ومراجعة النظام | done | night shift 19:00->07:00 across the April DST change computed 11 h, correct | night shifts verified through the app: 19:00-07:00 = 12 h, 23:00-07:00 = 8 h, 19:00-07:00 across the DST change = 11 h. Fixed: an overnight entry with the end date left on the start date paid the shift hours (12) instead of the real duration (8). |
| 1.4 | مراجعة دورة الراتب من يوم 26 إلى يوم 25. | 1 — إصلاحات ومراجعة النظام | doing | period 26->25 verified; DST dropped the 25th and is fixed |
| 1.5 | منع تعديل بيانات الرواتب الخاصة بالشهور المغلقة أو المدفوعة. | 1 — إصلاحات ومراجعة النظام | done | not built yet | next: locking a pay period once it is paid or closed | built and tested: each pay period has a lock, toggled on the salary screen with a confirmation, Arabic and English. While closed, attendance, schedule and adjustment writes in that period are refused with a message; the data stays visible and exportable; the lock is stored per period and carried in the backup. |
| 1.6 | مراجعة نظام الحضور والانصراف والإجازات والغياب غير المسجل. | 1 — إصلاحات ومراجعة النظام | done | absences, leaves and unrecorded days verified in run 1 | reviewed with the audit data: attendance, leaves and absences behave as documented (a leave is paid unless unpaid, an absence deducts a day, a day with a schedule but no record counts for nothing). Gap worth his decision: nothing warns about scheduled days left unrecorded, so a forgotten day silently costs pay. Proposed: a monthly prompt listing them. |
| 1.7 | مراجعة نظام المزامنة وتسجيل الدخول وإنشاء الحسابات. | 1 — إصلاحات ومراجعة النظام | doing | owned by the sync task agent |
| 1.8 | التأكد من عمل التطبيق دون إنترنت بشكل كامل. | 1 — إصلاحات ومراجعة النظام | todo | |
| 1.9 | مراجعة التخزين المحلي وIndexedDB ومنع تكرار البيانات أو فقدانها. | 1 — إصلاحات ومراجعة النظام | done | localStorage only today; no IndexedDB | reviewed: localStorage only, seven keys plus two wallet keys, no IndexedDB. Fixed: the backup now carries the wallet. Open: a failed write is only a toast, the day sheet does not stop the save. |
| 1.10 | مراجعة النسخ الاحتياطي والاستعادة والتأكد من تضمين جميع البيانات بما فيها المحفظة الذكية. | 1 — إصلاحات ومراجعة النظام | todo | |

## Phase 2 — الرواتب والحسابات

| # | Item (his wording) | Phase | Status | Notes |
| --- | --- | --- | --- | --- |
| 2.1 | إضافة خاصية إغلاق دورة الراتب وتثبيت الحسابات. | 2 — الرواتب والحسابات | done | delivered earlier as 1.5: a closed pay period refuses writes to attendance, schedule and adjustments, and the lock travels in the backup. |
| 2.2 | إضافة سجل تفصيلي لجميع تعديلات الرواتب. | 2 — الرواتب والحسابات | done | v6.5.26-salarylog2: every change to the pay settings is recorded with its timestamp and the pay period it falls in, shown newest first inside the salary sheet, and it travels in the backup (shifpro_salary_log_v1, last 500 entries). Tracked: salary, manual hourly rate, monthly hours, shift hours, pay mode, overtime on/off, overtime multiplier and threshold, holiday multiplier, absence and late deduction, late grace, cycle day. Verified in a fresh browser profile: a salary change, an empty-field save and a cycle-day change each recorded and rendered. From/to read as words (v6.5.27) so the arrow cannot flip in Arabic. |
| 2.3 | إضافة تقرير إجمالي ساعات التأخير. | 2 — الرواتب والحسابات | done | v6.5.32-late1: a «التأخير والانصراف المبكر» panel in التقارير lists every pay period that has late arrival or early leave, in hours and minutes, with a year total, computed from the same salary engine so the minutes match the pay. Verified on the audited data: 155 minutes late and 240 minutes early across four periods. |
| 2.4 | تطوير كشف حساب السلف والخصومات والمكافآت. | 2 — الرواتب والحسابات | done | v6.5.33-adjstmt1: a «كشف السلف والخصومات والمكافآت» card on the salary screen covering every recorded item, not just the open period, with a total per type and the net, newest first. Verified on the audited data: bonuses 900, deductions 350, advances 1,000, net −450, matching the items the audit recorded (500 + 400 bonus, 150 + 200 deduction, 1,000 advance). |
| 2.5 | إضافة مقارنة الرواتب بين الشهور. | 2 — الرواتب والحسابات | done | v6.5.34-months1: the «مقارنة الأشهر» panel now opens with a table of the last six pay periods - hours, net, and the change against the previous period in money and percent - above the existing chart. Pay periods, not calendar months, because the pay cycle runs 26 to 25. Verified on the audited data: 9,000 / 9,919 (+10.2%) / 9,319 (-6%) / 8,813 (-5.4%) / 9,389 (+6.5%) / 8,654 (-7.8%), matching the audit. |
| 2.6 | إضافة تقرير سنوي شامل. | 2 — الرواتب والحسابات | done | v6.5.35-year1: a «التقرير السنوي» panel with twelve consecutive pay periods and a year total - present and absent days, hours, overtime, holiday hours, bonuses and allowances, deductions and advances, net. Verified on the audited data: 306 present, 4 absent, 3,721.4 hours, 33 overtime hours, 180 holiday hours, 900 extras, 2,735 deductions, net 113,778. |
| 2.7 | تحسين عرض تفاصيل الراتب وصافي المستحقات. | 2 — الرواتب والحسابات | done | v6.5.36-net1: the net now carries its own equation «الإجمالي − الخصومات = الصافي» under the figure, the late deduction shows the minutes behind it, and a leave row appears when there is paid or unpaid leave, in hours. Verified on audited periods: 26 Mar-25 Apr reads 9,134.71 - 346.15 = 8,788.56 with late 20 minutes, and 26 Jun-25 Jul reads 9,346.15 - 346.15 = 9,000 with paid leave 12.0 h shown. |
| 2.8 | كشف المتأخرات: الفرق بين ما دُفع فعلًا وما تحسبه الإعدادات الحالية (إضافة بطلب من صاحب المشروع). | 2 — الرواتب والحسابات | done | v6.5.31-arrears2: a card on the salary screen recomputes every recorded period twice, once with the settings in force at the time (rolled back from the salary change log) and once with today's settings, and lists only the periods that differ, with a total. Verified against the audited periods: raising the holiday multiplier from 2.5 to 3.0 listed exactly the seven periods that worked official holidays, 24/36/12/60/24/12/12 hours, 2,596.15 in total. |

## Phase 3 — التقارير والتصدير

| # | Item (his wording) | Phase | Status | Notes |
| --- | --- | --- | --- | --- |
| 3.1 | مراجعة تصدير PDF وإصلاح أي أخطاء. | 3 — التقارير والتصدير | done | v6.5.37-vendor1: the PDF path was sound (it renders an HTML sheet through html2canvas, so Arabic comes out right, then embeds it in jsPDF), but both libraries loaded from a CDN, so the export died without internet. Both are now vendored locally and precached. Verified in the browser: exportReportRange returns ok with the Arabic filename «تقرير_2026-11-26_الى_2026-12-25.pdf». |
| 3.2 | مراجعة تصدير Excel وCSV. | 3 — التقارير والتصدير | done | v6.5.38-export1: two real defects found and fixed. The CSV wrote numbers in Arabic-Indic digits, which Excel reads as text (no sums, no sorting), so every numeric cell is now plain Latin; and the status column printed the raw code «A» instead of «حضرت», because SPAttendance never exported its statusLabel function. SheetJS is vendored and a workbook builds from it (verified: 15,914 bytes for a test sheet). CSV content re-read after the fix: 12.00 hours, «حضرت», no Arabic-Indic digits. |
| 3.3 | التأكد من عمل جميع التقارير دون إنترنت. | 3 — التقارير والتصدير | done | v6.5.37-vendor1: jsPDF, html2canvas, SheetJS and Chart.js are vendored and in the service-worker shell (68 files cached under shiftpro-shell-v6.5.40-charts1). Verified offline over the DevTools protocol: with Network.emulateNetworkConditions offline true the app still loads, the shell renders and navigator.serviceWorker.controller stays set. |
| 3.4 | إضافة تقارير تفصيلية للحضور والانصراف. | 3 — التقارير والتصدير | done | v6.5.39-reports2: a «الحضور والانصراف» panel in التقارير showing average check-in and check-out, the number of days late and left early, the total minutes of each, and a table of every recorded day with its in, out, hours, late and early minutes. Verified: on the test profile it reads 07:00 average in, 19:00 average out and lists the four recorded days. |
| 3.5 | إضافة تقارير ساعات العمل والإضافي. | 3 — التقارير والتصدير | done | v6.5.39-reports2: a «ساعات العمل والإضافي» panel listing twelve pay periods with worked hours, overtime hours and overtime pay, plus the totals. Verified: the current period reads 48.0 hours and the year total matches the row sum. |
| 3.6 | تحسين الرسوم البيانية والإحصائيات. | 3 — التقارير والتصدير | done | v6.5.40-charts1: the month comparison and overtime trend charts were built on calendar months (1st to end of month) while every other screen uses the 26-to-25 pay period, so the chart and the tables beside it disagreed. Both charts now follow pay periods, labelled by the month the period ends in, and use worked hours like the tables. Verified: the labels run يوليو to ديسمبر with the current period at 48 hours and 1,731 net, matching the tables. |

## Phase 4 — واجهة المستخدم

| # | Item (his wording) | Phase | Status | Notes |
| --- | --- | --- | --- | --- |
| 4.1 | تحسين تصميم الصفحة الرئيسية وترتيب البطاقات. | 4 — واجهة المستخدم | done | v6.5.44-home2: بطاقة «نسبة الالتزام + الراتب المستحق» انتقلت فوق عدّادات الشهر، فالمال صار أعلى في الصفحة. حُذف تكرار «نسبة الالتزام» (كان عنوان البطاقة وسطرها بنفس النص) وحُذفت لافتة «نسبة الالتزام» المعلّقة بجانب شارة الأيام المتواصلة بلا رقم. أُضيف سطر فوق العدّادات يقول لأي فترة هي: «إحصاءات فترة ٢٦ نوفمبر – ٢٥ ديسمبر» (و«Totals for November 26 – December 25»). الهوية والألوان والترتيب العام كما هو. |
| 4.2 | توحيد تصميم جميع الصفحات والنوافذ. | 4 — واجهة المستخدم | done | v6.5.46-i18n1: كل نوافذ التطبيق (١٣ نافذة) تفتح الآن بالشكل نفسه: عنوان، ثم سطر شرح، ثم الحقول، ثم صف أزرار واحد. ثلاث نوافذ كانت تبدأ بالحقول بلا شرح (وردية جديدة، طلب إجازة، إضافة بند) فأُضيف لها سطر الشرح بالعربية والإنجليزية، ووُحّد تباعد صف الأزرار. وأُصلح عيب ترجمة: عنوان نافذة البند كان يبقى عربيًا بعد تبديل اللغة لأن الكود كان يمحو span الترجمة. الألوان والخطوط والهوية كما هي. |
| 4.3 | تحسين تجربة الاستخدام على الهواتف. | 4 — واجهة المستخدم | done | v6.5.50-mobile2: قاعدة الهاتف (max-width:680px) في css/ios-style.css — لأن ios-style يُحمَّل بعد style.css — ترفع كل عناصر اللمس إلى ٤٤ بكسل: أيقونات الرأس، تبويبات الدخول والسحابة، الشرائح، زر العين، ورابط «نسيت كلمة السر»، وتكبّر سطر الساعات ووسم الوردية داخل خلية التقويم إلى ١١. القياس داخل إطار ٣٩٠×٨٤٤: قبل ١٢ عنصرًا تحت ٤٤، بعده صفر. لا فيض أفقي في الرئيسية ولا التقويم. سطح المكتب لم يتغير لأن القاعدة داخل استعلام عرض. |
| 4.4 | تحسين التقويم وطريقة عرض الورديات. | 4 — واجهة المستخدم | done | v6.5.48-cal2: التقويم كان يوصف لقارئ الشاشة باليوم والوردية فقط («٢٦ نوفمبر — نهار») رغم أن الخلية تعرض الساعات والحالة. صار الوصف «الخميس، ٢٦ نوفمبر، نهار، ١٢ س، حضرت» (٣٠ خلية موسومة من ٣٤، والباقي خلايا فارغة). العرض المرئي للتقويم كما هو: الأرقام والوسم والساعات وشارة الحالة ومفتاح الألوان (حضرت/مطبق/إجازة/غياب) كانت موجودة بالفعل، فلم أغيّرها. |
| 4.5 | إضافة بحث سريع داخل التطبيق. | 4 — واجهة المستخدم | done | v6.5.41-search1: البحث السريع صار يبحث في الأيام والبنود المالية وسجل تعديلات الراتب، بنتائج مجمّعة بعناوين، وفتحه من أي صفحة بـ Ctrl/Cmd+K. الضغط على نتيجة مالية يفتح كشف البنود، وعلى سطر من السجل يفتح سجل الراتب. |
| 4.6 | تحسين رسائل التنبيه والتأكيد والأخطاء. | 4 — واجهة المستخدم | done | v6.5.41-search1: رسائل PDF كانت نصًا عربيًا ثابتًا في الكود؛ صارت مفاتيح ar+en (نجاح/فشل التصدير ونقص سجل اليوم). بقية التنبيهات والتأكيدات في التطبيق تستخدم t() بالفعل، ولا يوجد alert() خام. |
| 4.7 | تحسين سرعة فتح التطبيق والتنقل بين الصفحات. | 4 — واجهة المستخدم | done | v6.5.42-lazylaw1: نص القانون (١٦ ملفًا، ٣٣٢ كيلوبايت) خرج من مسار فتح التطبيق؛ يُحمَّل أول مرة تُفتح فيها صفحة القانون مع رسالة «جارٍ تحميل نص القانون». ملفات البيانات باقية في قائمة الـ service worker (١٧ ملفًا موجودة فعلًا في الكاش)، والـ service worker يطابق بـ ignoreSearch فطلب التحميل بـ ?v= يجد النسخة المحفوظة، فيعمل التحميل دون إنترنت. الملفات التي تُحمَّل عند الفتح: ٥٢ → ٣٥ سكربت. توقيت الفتح في متصفح الاختبار غير ثابت بما يكفي لذكر رقم بالمللي ثانية. |

## Phase 5 — المحفظة الذكية

| # | Item (his wording) | Phase | Status | Notes |
| --- | --- | --- | --- | --- |
| 5.1 | تحسين واجهة المحفظة الذكية. | 5 — المحفظة الذكية | todo |  لم يبدأ. ملاحظة: كل نوافذ المحفظة (wallet-forms) تعطّل زر الحفظ أثناء الحفظ، فلا تكرار بالضغط المزدوج. |
| 5.2 | إضافة سجل كامل للحركات المالية. | 5 — المحفظة الذكية | todo |  عيب مؤكد بالاختبار: تعديل ساق تحويل يغيّر تلك الساق فقط. تحويل ٣٠٠ من A(1000) إلى B(0) ثم تعديل ساق الخروج إلى ٥٠٠ ← A يخصم ٥٠٠ ورصيده ٥٠٠، وB ما زال يستقبل ٣٠٠ ورصيده ٣٠٠، فيضيع ٢٠٠ من مجموعهما. تعديل التاريخ يعيد وسم فترة ساق واحدة فقط. الحل المقترح: تعديل أي ساق يطبّق نفس المبلغ والتاريخ على الساق المرتبطة، أو منع تعديل المبلغ والتاريخ على ساقي التحويل وإلزام الحذف وإعادة الإنشاء. |
| 5.3 | تطوير تقارير المصروفات والأرصدة. | 5 — المحفظة الذكية | todo |  سؤال عرض يحتاج قرار المستخدم: walletStats تحسب الرصيد = مبلغ المحفظة − مصروف الفترة، فالفترات السابقة تظهر برقم مختلط. وبعد إصلاح الترحيل، الفترة المغلقة يظهر رصيدها أقل (٨٠٠ ← ٦٠٠ في الاختبار) لأن مبلغ المحفظة صار هو المتبقي المرحّل. getUnallocated قد يصبح سالبًا بلا تفسير. |
| 5.4 | تحسين النسخ الاحتياطي والاستعادة للمحفظة. | 5 — المحفظة الذكية | todo |  المحفظة لا تمرّ على SPStorage لكن مفاتيحها (shifpro_wallet_v1 و shifpro_wallet_rollover_v1) مشمولة في نسخة storage.js الاحتياطية (WALLET_KEYS)، فهي تُنسخ احتياطيًا ولا تُزامَن سحابيًا لأن cloud.js يزامن قائمة أنواع ثابتة لا تضمها. |
| 5.5 | التأكد من استقلال بيانات المحفظة عن حسابات الراتب. | 5 — المحفظة الذكية | todo |  الترحيل أُصلح في 6.5.51-rollover1: صار ينقل المتبقي بدل إضافته إلى التخصيص القديم. قبل الإصلاح: محفظة ١٠٠٠ ومصروف ٢٠٠ ← ١٨٠٠ ثم ٣٤٠٠ (تضاعف وتراكم). بعده: ٨٠٠ ثم ٦٠٠. المزامنة السحابية للمحفظة لم تُبنَ بعد وتحتاج نوعًا جديدًا في جدول shiftpro_records. |

## Phase 6 — الأمان والحماية

| # | Item (his wording) | Phase | Status | Notes |
| --- | --- | --- | --- | --- |
| 6.1 | مراجعة صلاحيات الوصول للبيانات. | 6 — الأمان والحماية | todo | |
| 6.2 | تحسين حماية البيانات الشخصية. | 6 — الأمان والحماية | todo | |
| 6.3 | تطوير قفل التطبيق بالبصمة أو الرقم السري حسب دعم الجهاز. | 6 — الأمان والحماية | todo | |
| 6.4 | إضافة سجل للعمليات والتعديلات المهمة. | 6 — الأمان والحماية | todo | |
| 6.5 | مراجعة إعدادات الخصوصية وسياسة حماية البيانات. | 6 — الأمان والحماية | todo | |

## Phase 7 — التنظيف وتجهيز النشر

| # | Item (his wording) | Phase | Status | Notes |
| --- | --- | --- | --- | --- |
| 7.1 | حذف المساعد الذكي بالكامل من التطبيق. | 7 — التنظيف وتجهيز النشر | done | already gone before the audit: Mero assistant and its local voice component were removed in 630619c and 84c91cd. Only a service-worker query string still says no-assistant. The labour-law advisor (مستشارك العمالي) is a separate feature and stays. |
| 7.2 | حذف الملفات والأكواد غير المستخدمة. | 7 — التنظيف وتجهيز النشر | todo | |
| 7.3 | توحيد أرقام الإصدارات في جميع الملفات. | 7 — التنظيف وتجهيز النشر | todo | |
| 7.4 | مراجعة ملفات PWA وService Worker. | 7 — التنظيف وتجهيز النشر | todo | |
| 7.5 | مراجعة تحديث التطبيق دون فقدان البيانات. | 7 — التنظيف وتجهيز النشر | todo | |
| 7.6 | مراجعة التوافق مع Android وiOS. | 7 — التنظيف وتجهيز النشر | todo | |
| 7.7 | إصلاح جميع أخطاء واختبارات المشروع. | 7 — التنظيف وتجهيز النشر | todo | |
| 7.8 | تحديث ملف README وروابط المشروع. | 7 — التنظيف وتجهيز النشر | todo | |
| 7.9 | تجهيز نسخة Android باستخدام Capacitor. | 7 — التنظيف وتجهيز النشر | todo | |
| 7.10 | إجراء اختبار نهائي شامل قبل إطلاق الإصدار. | 7 — التنظيف وتجهيز النشر | todo | |
| 7.11 | عدم حذف أي ميزة موجودة وتعمل بشكل صحيح. | 7 — التنظيف وتجهيز النشر | todo | |
| 7.12 | عدم تغيير تصميم وهوية التطبيق بالكامل. | 7 — التنظيف وتجهيز النشر | todo | |
| 7.13 | عدم تغيير طريقة حساب الرواتب دون مراجعة واعتماد. | 7 — التنظيف وتجهيز النشر | todo | |
| 7.14 | الحفاظ على اللغة العربية والإنجليزية. | 7 — التنظيف وتجهيز النشر | todo | |
| 7.15 | الحفاظ على العمل دون إنترنت. | 7 — التنظيف وتجهيز النشر | todo | |
| 7.16 | عدم استخدام خدمات أو واجهات مدفوعة دون موافقة. | 7 — التنظيف وتجهيز النشر | todo | |
| 7.17 | عدم إدخال بيانات تجريبية مكان بيانات المستخدم. | 7 — التنظيف وتجهيز النشر | todo | |
| 7.18 | تنفيذ التعديلات على مراحل مع اختبار كل مرحلة. | 7 — التنظيف وتجهيز النشر | todo | |
| 7.19 | الاحتفاظ بنسخة احتياطية قبل أي تعديل جوهري. | 7 — التنظيف وتجهيز النشر | todo | |

Total items: 59.

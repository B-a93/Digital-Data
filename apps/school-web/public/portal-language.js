const productPage = document.body.classList.contains("product-page");
const translations = new Map(Object.entries(productPage ? {
  "School Management Software in The Gambia | Elegant Empire AI": "برنامج إدارة المدارس في غامبيا | Elegant Empire AI",
  "School sign in": "تسجيل دخول المدرسة",
  "BUILT FOR EDUCATION IN THE GAMBIA": "مصمّم للتعليم في غامبيا",
  "Less paperwork. Clearer fee tracking. More time for your school.": "أعمال ورقية أقل. متابعة أوضح للرسوم. وقت أكثر لمدرستك.",
  "See who has paid, what is still owed and where to find each student’s information. Keep your school records in one place and prepare reports faster, so everyday administration takes less of your time.": "اعرف من دفع الرسوم وما المبالغ المتبقية وأين تجد معلومات كل طالب. احتفظ بسجلات مدرستك في مكان واحد وأعدّ التقارير بسرعة أكبر لتوفير الوقت في الإدارة اليومية.",
  "Try the 3-minute school demo": "جرّب العرض التوضيحي في ٣ دقائق",
  "Get started with your school": "ابدأ تسجيل مدرستك",
  "Student admission application": "طلب قبول طالب",
  "Open the portal": "افتح البوابة",
  "A CLEARER START TO EACH SCHOOL DAY": "بداية أوضح لكل يوم دراسي",
  "Know what needs your attention today": "اعرف ما يحتاج إلى متابعتك اليوم",
  "Start each school day knowing what needs attention—and give your team the information to act.": "ابدأ يومك الدراسي بمعرفة ما يحتاج إلى اهتمام، وأتح لفريقك المعلومات اللازمة لاتخاذ الإجراء المناسب.",
  "See where to follow up": "اعرف ما يحتاج إلى متابعة",
  "Spot outstanding fees, incomplete attendance and missing student details. Help your team prioritise daily follow-ups without checking every record individually.": "اطّلع على الرسوم المستحقة وسجلات الحضور غير المكتملة وبيانات الطلاب الناقصة، وحدّد أولويات المتابعة اليومية دون مراجعة كل سجل على حدة.",
  "MAKE EVERYDAY SCHOOL ADMINISTRATION EASIER": "إدارة مدرسية يومية أسهل",
  "Less searching. Less chasing. A clearer picture of your school.": "بحث أقل ومتابعة أسهل ورؤية أوضح لمدرستك.",
  "When a parent asks about a payment or you need a student’s record, you should not have to search through notebooks, folders and separate spreadsheets.": "عندما يسأل وليّ أمر عن دفعة أو تحتاج إلى سجل طالب، تجد المعلومات دون البحث في الدفاتر والمجلدات وجداول البيانات المتفرقة.",
  "Find student information without searching through files": "اعثر على معلومات الطلاب دون البحث في الملفات",
  "Keep student details, class information and guardian contacts together. Find the record you need when a parent calls or a member of staff needs an answer.": "اجمع بيانات الطلاب والفصول ومعلومات التواصل مع أولياء الأمور في مكان واحد لتجد السجل المطلوب عند الحاجة.",
  "Spend less time on paper registers": "وفّر الوقت الذي تقضيه في مراجعة السجلات الورقية",
  "Record attendance in the portal and review absences in one place. Prepare attendance reports and follow up without searching through daily paper registers.": "سجّل الحضور في البوابة وراجع الغياب في مكان واحد. أعدّ تقارير الحضور وتابع الحالات دون الرجوع إلى الدفاتر اليومية.",
  "Know who has paid and who still owes fees": "اعرف من دفع الرسوم ومن عليه مبالغ مستحقة",
  "See paid, part-paid and unpaid balances from the charges and payments your team records. Track instalments and receipts, so you know which families need a follow-up.": "اطّلع على الرسوم المسددة والمدفوعة جزئيًا وغير المدفوعة وفقًا للسجلات التي يدخلها فريقك. تابع الأقساط والإيصالات لمعرفة الأسر التي تحتاج إلى متابعة.",
  "Make report-card preparation easier": "سهّل إعداد كشوف الدرجات",
  "Bring marks, grades and teacher remarks together for student report cards. Keep previous results available when you need to review a learner’s progress.": "اجمع العلامات والتقديرات وملاحظات المعلمين في كشوف درجات الطلاب. ارجع إلى النتائج السابقة عند مراجعة تقدّم الطالب.",
  "Make teamwork easier": "سهّل العمل الجماعي",
  "Give administrators, teachers and finance staff access suited to their roles. Keep school information in a shared workspace so daily work depends less on passing files between desks.": "امنح الإداريين والمعلمين وموظفي المالية صلاحيات تناسب أدوارهم. احتفظ بمعلومات المدرسة في مساحة عمل مشتركة لتقليل الحاجة إلى تداول الملفات.",
  "Answer parents with confidence": "أجب عن أسئلة أولياء الأمور بثقة",
  "Find recorded payments, attendance and results quickly when a parent asks a question. Give a clear answer from the information your team has saved.": "اعثر بسرعة على المدفوعات المسجلة والحضور والنتائج لتقديم إجابة واضحة من المعلومات المحفوظة.",
  "Keep your school’s history organised": "حافظ على تنظيم السجلات السابقة لمدرستك",
  "Refer back to previous terms’ results and records when reviewing student progress or handling an enquiry. Keep useful school history available beyond the current term.": "ارجع إلى نتائج الفصول الدراسية السابقة وسجلاتها عند مراجعة تقدّم الطلاب أو الرد على الاستفسارات.",
  "Prepare reports without gathering scattered files": "أعدّ التقارير دون جمع ملفات متفرقة",
  "Turn the information your team has recorded into exportable spreadsheets and printable reports. Spend less time collecting figures from separate records whenever a report is needed.": "حوّل البيانات المسجلة إلى جداول قابلة للتصدير وتقارير قابلة للطباعة لتوفير الوقت عند إعداد التقارير.",
  "LIMITED FOUNDING-SCHOOLS OFFER": "عرض محدود للمدارس المنضمة مبكرًا",
  "Eligible schools receive three months free.": "تحصل المدارس المؤهلة على ثلاثة أشهر مجانًا.",
  "Use the trial to see how your team can spend less time on paperwork, track outstanding fees more easily and find student records faster. Guided onboarding and full portal access are included.": "جرّب البوابة لتعرف كيف يمكن لفريقك تقليل العمل الورقي ومتابعة الرسوم المستحقة والعثور على سجلات الطلاب بسهولة. يشمل العرض المساعدة في التسجيل والاستخدام الكامل للبوابة.",
  "What happens after three months?": "ماذا يحدث بعد ثلاثة أشهر؟",
  "The school can accept its custom quote or stop using the service. There is no automatic charge. Eligibility is confirmed during onboarding while the first 10 places remain available.": "يمكن للمدرسة قبول عرض السعر المخصص لها أو التوقف عن استخدام الخدمة. لا تُفرض أي رسوم تلقائيًا. تُؤكّد الأهلية أثناء التسجيل ما دامت هناك أماكن متاحة ضمن أول عشرة أماكن.",
  "Start free trial or request help": "ابدأ التجربة المجانية أو اطلب المساعدة",
  "PRICING BUILT AROUND YOUR SCHOOL": "تسعير يناسب احتياجات مدرستك",
  "Every school receives a custom quote": "تحصل كل مدرسة على عرض سعر مخصص",
  "CUSTOM QUOTE": "عرض سعر مخصص",
  "A plan matched to your requirements": "خطة تناسب متطلباتك",
  "Custom pricing": "تسعير مخصص",
  "Annual pricing is tailored to your school’s enrolment and requirements. Pay once a year or in two installments six months apart. You approve the quote before any paid service begins.": "يُحدد السعر السنوي وفق عدد الطلاب ومتطلبات مدرستك. يمكنك الدفع مرة واحدة سنويًا أو على دفعتين بفاصل ستة أشهر. توافق المدرسة على العرض قبل بدء الخدمة المدفوعة.",
  "Your quote considers enrolment, selected features, onboarding support, data import and any additional services. You approve the quote before any paid service begins.": "يراعي عرض السعر عدد الطلاب والخصائص المطلوبة والمساعدة في التسجيل واستيراد البيانات والخدمات الإضافية. توافق المدرسة على العرض قبل بدء أي خدمة مدفوعة.",
  "Transparent process:": "إجراءات واضحة:",
  "we confirm the included services and price in writing.": "نؤكّد الخدمات المشمولة والسعر كتابةً.",
  "Onboarding:": "الإعداد:",
  "data-import and digitisation support are included in the assessment for your quote.": "نأخذ المساعدة في استيراد البيانات ورقمنتها في الاعتبار عند إعداد عرض السعر.",
  "There is no automatic charge after the free trial.": "لا تُفرض رسوم تلقائيًا بعد التجربة المجانية.",
  "Request a custom quote": "اطلب عرض سعر مخصصًا",
  "SCHOOLS AND SKILLS CENTRES": "المدارس ومراكز التدريب",
  "Keep your school’s daily work in one place": "أدر العمل اليومي لمدرستك في مكان واحد",
  "The system supports public, private, mission and community schools, vocational schools, skills-training centres and specialised colleges.": "يدعم النظام المدارس الحكومية والخاصة والمدارس التابعة لبعثات دينية والمدارس المجتمعية والمهنية ومراكز التدريب والكليات المتخصصة.",
  "Training-centre support": "دعم مراكز التدريب",
  "Keep course details, programme duration and qualifications alongside learner records and payments, so your team spends less time looking in different places.": "احتفظ بتفاصيل الدورات ومدد البرامج والمؤهلات إلى جانب سجلات المتدربين والمدفوعات.",
  "COMMON QUESTIONS": "أسئلة شائعة",
  "Frequently asked questions": "الأسئلة الشائعة",
  "How does the three-month free trial work?": "كيف تعمل التجربة المجانية لمدة ثلاثة أشهر؟",
  "The first 10 eligible schools receive guided onboarding and full portal access for three months. At the end of the trial, the school can accept its custom quote or stop without an automatic charge.": "تحصل أول عشر مدارس مؤهلة على المساعدة في التسجيل والاستخدام الكامل للبوابة لمدة ثلاثة أشهر. بعدها يمكن للمدرسة قبول عرض السعر أو التوقف دون أي رسوم تلقائية.",
  "Does every school receive a separate system?": "هل تحصل كل مدرسة على نظام منفصل؟",
  "Schools use one secure multi-school platform. Each institution receives an isolated workspace, and one school cannot access another school’s records.": "تستخدم المدارس منصة آمنة مشتركة، ولكل مؤسسة مساحة عمل مستقلة. لا يمكن لأي مدرسة الوصول إلى سجلات مدرسة أخرى.",
  "Can a school start with paper records?": "هل يمكن للمدرسة البدء بسجلات ورقية؟",
  "Yes. Assisted onboarding and spreadsheet import help schools move existing information into the system in controlled stages.": "نعم. تساعد خدمة الإعداد واستيراد جداول البيانات المدارس على نقل معلوماتها الحالية إلى النظام على مراحل.",
  "Do schools need official email addresses?": "هل تحتاج المدارس إلى عناوين بريد إلكتروني رسمية؟",
  "No. Administrators and staff can use approved personal email addresses during onboarding.": "لا. يمكن للإداريين والموظفين استخدام عناوين بريد إلكتروني شخصية معتمدة عند التسجيل.",
  "Can it work on an Android phone?": "هل تعمل البوابة على هاتف أندرويد؟",
  "Yes. The portal is mobile responsive and installable from a supported Android browser as a progressive web app.": "نعم. تتوافق البوابة مع الهواتف ويمكن تثبيتها كتطبيق ويب تقدّمي من متصفح أندرويد يدعم هذه الميزة.",
  "Is school data publicly searchable?": "هل تظهر بيانات المدرسة في نتائج البحث العامة؟",
  "No. Student records, fees, results and staff information remain behind secure authentication and are excluded from public search crawling.": "لا. تتطلب سجلات الطلاب والرسوم والنتائج وبيانات الموظفين تسجيل دخول آمن، وهي مستبعدة من فهرسة محركات البحث العامة.",
  "School Management Portal by Elegant Empire AI": "بوابة إدارة المدارس من Elegant Empire AI",
  "Secure sign in": "تسجيل الدخول الآمن",
  "School Management Portal product page": "صفحة التعريف ببوابة إدارة المدارس"
} : {
  "Send activation email": "إرسال رسالة التفعيل",
  "Resend invitation email": "إعادة إرسال رسالة الدعوة",
  "Invitation email": "رسالة الدعوة",
  "Email not sent": "لم يُرسل البريد الإلكتروني",
  "Sending email": "جارٍ إرسال البريد الإلكتروني",
  "Email sent": "تم إرسال البريد الإلكتروني",
  "Email failed": "تعذّر إرسال البريد الإلكتروني",
  "Activated": "تم التفعيل",
  "Access disabled": "الوصول معطّل",
  "Email service is not configured.": "خدمة البريد الإلكتروني غير مهيأة.",
  "Email service sign-in failed.": "تعذّر تسجيل الدخول إلى خدمة البريد الإلكتروني.",
  "Cannot connect to the email server.": "تعذّر الاتصال بخادم البريد الإلكتروني.",
  "The email server rejected the recipient.": "رفض خادم البريد الإلكتروني عنوان المستلم.",
  "The portal email link is not configured correctly.": "رابط البوابة في البريد الإلكتروني غير مهيأ بشكل صحيح.",
  "The invitation email could not be sent.": "تعذّر إرسال رسالة الدعوة.",
  "Delivery status unavailable. Resend if needed.": "حالة التسليم غير متاحة. أعد الإرسال عند الحاجة.",
  "Activation email accepted by the email server. The marketer should check their inbox and spam folder.": "قبل خادم البريد الإلكتروني رسالة التفعيل. يجب على المسوّق التحقق من صندوق الوارد والبريد غير المرغوب فيه.",
  "You can also share this link privately with the invited marketer if needed.": "يمكنك أيضًا مشاركة هذا الرابط بشكل خاص مع المسوّق المدعو عند الحاجة.",
  "The invitation has changed or already been activated. Refresh the account list.": "تغيرت الدعوة أو تم تفعيلها بالفعل. حدّث قائمة الحسابات.",
  "Invitation saved. Email delivery status is unavailable. Refresh the account list or share the private link if shown.": "تم حفظ الدعوة. حالة تسليم البريد الإلكتروني غير متاحة. حدّث قائمة الحسابات أو شارك الرابط الخاص إن ظهر.",
  "Student fee payments": "مدفوعات رسوم الطلاب",
  "Select a student, then confirm payment received for the fee shown. Previous unallocated receipts are applied to the oldest outstanding fees for display.": "اختر الطالب ثم أكد استلام المبلغ المبين للرسوم. تُخصص الإيصالات السابقة غير المرتبطة للرسوم الأقدم المستحقة في العرض.",
  "Mark paid": "تسجيل السداد",
  "Record family payment": "تسجيل دفعة الأسرة",
  "Record sponsor payment": "تسجيل دفعة الكفيل",
  "Scholarships": "المنح الدراسية",
  "Scholarship": "منحة دراسية",
  "School-funded scholarships reduce fees. A sponsor's commitment is not treated as payment until cash is received.": "تخفض المنح الممولة من المدرسة الرسوم. ولا يعتبر تعهد الكفيل دفعة حتى يتم استلام المبلغ.",
  "Fee for selected student": "رسوم الطالب المحدد",
  "Funding type": "نوع التمويل",
  "School-funded waiver": "إعفاء ممول من المدرسة",
  "External sponsor": "كفيل خارجي",
  "Coverage": "التغطية",
  "Full remaining fee": "كامل الرسوم المتبقية",
  "Partial remaining fee": "جزء من الرسوم المتبقية",
  "Full scholarship": "منحة كاملة",
  "Partial scholarship": "منحة جزئية",
  "Sponsor name": "اسم الكفيل",
  "Approval reason or reference": "سبب الموافقة أو مرجعها",
  "I confirm this scholarship is approved.": "أؤكد الموافقة على هذه المنحة.",
  "Approve scholarship": "اعتماد المنحة",
  "Scholarship approved.": "تم اعتماد المنحة.",
  "Received": "المبلغ المستلم",
  "Original fee": "الرسوم الأصلية",
  "Marketer": "مسوّق",
  "Switch school": "تبديل المدرسة",
  "Sign in to the marketer portal": "تسجيل الدخول إلى بوابة المسوّق",
  "Invitation-only access. Use the email address approved for your marketer account.": "الدخول بالدعوة فقط. استخدم البريد الإلكتروني المعتمد لحساب المسوّق.",
  "Already activated? Sign in to the marketer portal": "هل فعّلت حسابك؟ سجّل الدخول إلى بوابة المسوّق.",
  "Switch workspace": "تبديل مساحة العمل",
  "Marketer dashboard": "لوحة المسوّق",
  "Own school — no commission": "المدرسة الخاصة — لا عمولة",
  "Use your existing school account, or create an account if you are new. Sign in with the invited email.": "استخدم حساب المدرسة الحالي، أو أنشئ حسابًا إذا كنت مستخدمًا جديدًا. سجّل الدخول بالبريد الإلكتروني المدعو.",
  "Marketer workspace": "مساحة عمل المسوّق",
  "Marketers & commissions": "المسوّقون والعمولات",
  "My referrals & commissions": "إحالاتي وعمولاتي",
  "Net commission earned": "صافي العمولة المكتسبة",
  "Awaiting payout": "في انتظار الصرف",
  "Paid to marketer": "المدفوع للمسوّق",
  "Refund recovery due": "مبلغ يجب استرداده",
  "Introduce a school": "إحالة مدرسة",
  "School name": "اسم المدرسة",
  "Region or town": "المنطقة أو المدينة",
  "Contact name": "اسم جهة الاتصال",
  "Contact email": "البريد الإلكتروني لجهة الاتصال",
  "Contact phone": "هاتف جهة الاتصال",
  "Submit referral": "إرسال الإحالة",
  "Referral submitted.": "تم إرسال الإحالة.",
  "My schools": "مدارسي",
  "Review status": "حالة المراجعة",
  "Subscription status": "حالة الاشتراك",
  "Commission history": "سجل العمولات",
  "Commission ledger": "دفتر العمولات",
  "Invite marketer": "دعوة مسوّق",
  "Create private invitation": "إنشاء دعوة خاصة",
  "Private invitation link (expires in 7 days)": "رابط دعوة خاص (ينتهي خلال سبعة أيام)",
  "Copy invitation link": "نسخ رابط الدعوة",
  "Marketer accounts": "حسابات المسوّقين",
  "Pending referrals": "الإحالات قيد المراجعة",
  "School workspace": "مساحة عمل المدرسة",
  "Review reason": "سبب المراجعة",
  "Approve referral": "اعتماد الإحالة",
  "Reject referral": "رفض الإحالة",
  "Referral history": "سجل الإحالات",
  "Record payout": "تسجيل صرف العمولة",
  "Record refund": "تسجيل استرداد المبلغ",
  "Reissue invitation": "إعادة إصدار الدعوة",
  "Disable access": "تعطيل الوصول",
  "Enable access": "تفعيل الوصول",
  "Commission (15%)": "العمولة (١٥٪)",
  "Subscription received": "الاشتراك المستلم",
  "Payout status": "حالة الصرف",
  "Paying customer": "عميل يدفع الاشتراك",
  "Awaiting payment": "في انتظار الدفع",
  "Join as a marketer": "الانضمام كمسوّق",
  "MARKETER INVITATION": "دعوة مسوّق",
  "Create your private marketer account to track referrals and commission.": "أنشئ حساب المسوّق الخاص بك لمتابعة الإحالات والعمولات.",
  "Marketer account activated.": "تم تفعيل حساب المسوّق.",
  "Record external payouts and confirmed subscription refunds here. No money is sent automatically. Refunds after payout show an amount to recover.": "سجّل هنا الدفعات الخارجية والمبالغ المستردة المؤكدة من الاشتراك. لا تُرسل الأموال تلقائيًا. تظهر المبالغ المستردة بعد الصرف كمبالغ يجب استعادتها.",
  "Track the schools you introduce and your recurring earnings from confirmed subscription payments.": "تابع المدارس التي تحيلها وأرباحك المتكررة من مدفوعات الاشتراك المؤكدة.",
  "Invite marketers, approve one referral per school and record confirmed commission payouts.": "ادعُ المسوّقين واعتمد إحالة واحدة لكل مدرسة وسجّل دفعات العمولات المؤكدة.",
  "15% of each confirmed annual subscription receipt after discounts and refunds. Free trials and unpaid quotes do not earn commission.": "١٥٪ من كل دفعة اشتراك سنوية مؤكدة بعد الخصومات والمبالغ المستردة. لا تُحتسب عمولة للفترات التجريبية أو العروض غير المدفوعة.",
  "Set fee amounts": "تحديد مبالغ الرسوم",
  "Save a fee amount once for the current term. A class amount takes priority over the school-wide amount.": "احفظ مبلغ الرسوم مرة واحدة للفصل الدراسي الحالي. تكون الأولوية للمبلغ المحدد للصف.",
  "Save fee amount": "حفظ مبلغ الرسوم",
  "Fee amount saved.": "تم حفظ مبلغ الرسوم.",
  "Saved amounts fill new charges. Previous charges and receipts are unchanged.": "تُستخدم المبالغ المحفوظة للرسوم الجديدة. لا تتغير الرسوم والإيصالات السابقة.",
  "Annual school quotations": "عروض أسعار المدارس السنوية",
  "Agreed enrolled student count": "عدد الطلاب المسجلين المتفق عليه",
  "Discount (dalasi)": "الخصم (دالاسي)",
  "Payment schedule": "جدول الدفع",
  "Annual payment": "دفع سنوي",
  "Two installments, six months apart": "دفعتان بفاصل ستة أشهر",
  "Accepted quote reference": "مرجع عرض السعر المقبول",
  "The school has accepted this annual quote.": "وافقت المدرسة على عرض السعر السنوي.",
  "Save accepted quote": "حفظ عرض السعر المقبول",
  "Record annual installment": "تسجيل دفعة الاشتراك السنوي",
  "Record cash actually received; no automatic charges.": "سجّل المدفوعات المستلمة فعليًا دون خصم تلقائي.",
  "Accepted quotation": "عرض السعر المقبول",
  "Receipt reference": "مرجع الإيصال",
  "I confirm this payment has been received.": "أؤكد استلام هذه الدفعة.",
  "Record installment": "تسجيل الدفعة",
  "Annual quote history": "سجل عروض الأسعار السنوية",
  "Annual amount": "المبلغ السنوي",
  "Coverage period": "فترة الاشتراك",
  "Installments received": "الدفعات المستلمة",
  "Cancel unpaid quote": "إلغاء عرض غير مدفوع",
  "Record a legacy school payment": "تسجيل دفعة لاشتراك سابق",
  "For earlier agreements only. Use annual quotes for new subscriptions.": "للاتفاقيات السابقة فقط. استخدم عروض الأسعار السنوية للاشتراكات الجديدة.",
  "No outstanding installments.": "لا توجد دفعات مستحقة.",

  "Secure School Portal Sign In | Elegant Empire AI": "تسجيل الدخول الآمن إلى بوابة المدارس | Elegant Empire AI",
  "SECURE ACCESS": "دخول آمن",
  "Sign in to your school": "تسجيل الدخول إلى مدرستك",
  "Use the account created for your school portal.": "استخدم الحساب المخصّص لبوابة مدرستك.",
  "Email address": "البريد الإلكتروني",
  "Password": "كلمة المرور",
  "Sign in": "تسجيل الدخول",
  "Signing in…": "جارٍ تسجيل الدخول…",
  "Set or forgot your password?": "إعداد كلمة المرور أو استعادتها",
  "ACCOUNT ACCESS": "الوصول إلى الحساب",
  "Set or reset password": "إعداد كلمة المرور أو إعادة تعيينها",
  "We’ll email a secure password link if the account exists.": "سنرسل رابطًا آمنًا بالبريد الإلكتروني إذا كان الحساب موجودًا.",
  "Email password link": "إرسال رابط إعداد كلمة المرور",
  "Back to sign in": "العودة إلى تسجيل الدخول",
  "CREATE PASSWORD": "إنشاء كلمة مرور",
  "Choose your password": "اختر كلمة المرور",
  "Use at least eight characters and keep it private.": "استخدم ثمانية أحرف على الأقل واحفظ كلمة المرور بسرية.",
  "New password": "كلمة المرور الجديدة",
  "Confirm password": "تأكيد كلمة المرور",
  "Save password": "حفظ كلمة المرور",
  "SCHOOL INVITATION": "دعوة المدرسة",
  "Activate your portal": "تفعيل بوابة مدرستك",
  "Checking your secure invitation…": "جارٍ التحقق من الدعوة…",
  "Your name": "اسمك",
  "Invited email": "البريد الإلكتروني المدعو",
  "Create password": "إنشاء كلمة مرور",
  "Create account and activate": "إنشاء الحساب وتفعيله",
  "I already have an account": "لديّ حساب بالفعل",
  "Accounts are created by the school administrator. Student records remain demo data during this development stage.": "ينشئ مسؤول المدرسة الحسابات. تظل سجلات الطلاب بيانات تجريبية خلال مرحلة التطوير هذه.",
  "Learn about the platform →": "تعرّف على المنصة ←",
  "PORTAL": "البوابة",
  "Menu": "القائمة",
  "SCHOOL MANAGEMENT PORTAL": "بوابة إدارة المدارس",
  "Install app": "تثبيت التطبيق",
  "Administrator": "مسؤول المدرسة",
  "Teacher": "معلّم",
  "Finance": "الشؤون المالية",
  "Platform owner": "مالك المنصة",
  "Sign out": "تسجيل الخروج",
  "PILOT": "مرحلة تجريبية",
  "Secure login is active.": "تسجيل الدخول الآمن مفعّل.",
  "Reset demo": "إعادة ضبط العرض التجريبي",
  "Development workspace": "مساحة عمل قيد التطوير",
  "Digital-Data · School Management Portal pilot": "Digital-Data · النسخة التجريبية لبوابة إدارة المدارس",
  "Protected school workspace": "مساحة عمل مدرسية محمية",
  "Main navigation": "القائمة الرئيسية",
  "Close menu": "إغلاق القائمة",
  "School Management Portal dashboard": "لوحة بوابة إدارة المدارس",
  "School Management Portal product page": "صفحة التعريف ببوابة إدارة المدارس",
  "Overview": "نظرة عامة",
  "Data Analytics": "تحليل البيانات",
  "Branches & comparison": "الفروع والمقارنة بينها",
  "Manage branches": "إدارة الفروع",
  "Students": "الطلاب",
  "Admissions": "القبول",
  "Attendance": "الحضور",
  "Fees & payments": "الرسوم والمدفوعات",
  "Results": "النتائج",
  "Timetable": "الجدول الدراسي",
  "Parent messages": "رسائل أولياء الأمور",
  "Reports": "التقارير",
  "Staff": "الموظفون",
  "Activity": "النشاط",
  "Settings": "الإعدادات",
  "School onboarding": "تسجيل المدارس",
  "Billing & subscriptions": "الفوترة والاشتراكات",
  "Platform Analytics": "تحليلات المنصة",
  "A clearer view of your school": "نظرة أوضح على مدرستك",
  "Welcome back. Here’s your school workspace.": "مرحبًا بعودتك إلى مساحة عمل مدرستك.",
  "Welcome back. Here’s your fictional school workspace.": "مرحبًا بعودتك إلى مساحة العمل التجريبية.",
  "＋ Add a student": "＋ إضافة طالب",
  "What would you like to do?": "ماذا تريد أن تفعل؟",
  "Choose a common task to get started.": "اختر إحدى المهام الشائعة للبدء.",
  "Take attendance": "تسجيل الحضور",
  "Mark today’s class attendance": "سجّل حضور الفصل اليوم",
  "Enter results": "إدخال النتائج",
  "Record marks and remarks": "سجّل العلامات والملاحظات",
  "Find a student": "البحث عن طالب",
  "Open the student register": "افتح سجل الطلاب",
  "Record payment": "تسجيل دفعة",
  "Add a fee payment or charge": "أضف دفعة أو رسمًا مستحقًا",
  "Payment reports": "تقارير المدفوعات",
  "Print or download balances": "اطبع الأرصدة أو نزّلها",
  "Register student": "تسجيل طالب",
  "Add one student or import a list": "أضف طالبًا أو استورد قائمة",
  "Mark today’s attendance": "سجّل حضور اليوم",
  "Update fees and balances": "حدّث الرسوم والأرصدة",
  "Prepare and publish marks": "جهّز العلامات وانشرها",
  "Message parents": "مراسلة أولياء الأمور",
  "Prepare WhatsApp messages": "جهّز رسائل واتساب",
  "Total students": "إجمالي الطلاب",
  "Recorded payments": "المدفوعات المسجلة",
  "Recorded school transactions": "المعاملات المدرسية المسجلة",
  "Demo transactions · not actual collections": "معاملات تجريبية",
  "Outstanding fees": "الرسوم المستحقة",
  "Credits are shown separately in fees": "تُعرض الأرصدة الدائنة منفصلة في صفحة الرسوم",
  "Student overview": "نظرة عامة على الطلاب",
  "View all students →": "عرض جميع الطلاب ←",
  "Student": "الطالب",
  "Class": "الفصل",
  "Fee status": "حالة الرسوم",
  "Fees at a glance": "ملخص الرسوم",
  "Current ledger": "السجل المالي الحالي",
  "Current demo ledger": "السجل المالي التجريبي الحالي",
  "Total charges": "إجمالي الرسوم المفروضة",
  "Unpaid student balances": "الأرصدة غير المسددة للطلاب",
  "Export report": "تصدير التقرير",
  "Your next tasks": "مهامك التالية",
  "Take class attendance": "تسجيل حضور الفصل",
  "Enter draft marks": "إدخال مسودة العلامات",
  "Review fee balances": "مراجعة أرصدة الرسوم",
  "Download ledger": "تنزيل السجل المالي",
  "Download demo ledger": "تنزيل السجل المالي التجريبي",
  "Review student register": "مراجعة سجل الطلاب",
  "Prepare results": "إعداد النتائج",
  "No matching records.": "لا توجد سجلات مطابقة.",
  "Save": "حفظ",
  "Cancel": "إلغاء",
  "Search": "بحث",
  "Date": "التاريخ",
  "Status": "الحالة",
  "Actions": "الإجراءات",
  "Name": "الاسم",
  "Full name": "الاسم الكامل",
  "Student number": "رقم الطالب",
  "Guardian name": "اسم ولي الأمر",
  "Guardian phone": "هاتف ولي الأمر",
  "Add student": "إضافة طالب",
  "Import students": "استيراد الطلاب",
  "Subject": "المادة",
  "Score": "العلامة",
  "Grade": "التقدير",
  "Remarks": "الملاحظات",
  "Amount": "المبلغ",
  "Balance": "الرصيد",
  "Present": "حاضر",
  "Absent": "غائب",
  "Late": "متأخر",
  "Excused": "غياب بعذر",
  "Outstanding": "مستحق",
  "Paid": "مدفوع",
  "Credit": "رصيد دائن",
  "Daily priorities": "الأولويات اليومية",
  "Know what needs your attention today": "اعرف ما يحتاج إلى متابعتك اليوم",
  "School and training-centre onboarding": "تسجيل المدارس ومراكز التدريب",
  "Billing and subscriptions": "الفوترة والاشتراكات",
  "Student admissions": "قبول الطلاب",
  "Parent & guardian messages": "رسائل أولياء الأمور",
  "Class timetable": "الجدول الدراسي للفصول",
  "Audit & activity centre": "مركز التدقيق والنشاط",
  "Staff management": "إدارة الموظفين",
  "School settings": "إعدادات المدرسة",
  "School Management Portal by Elegant Empire AI": "بوابة إدارة المدارس من Elegant Empire AI",
  "Show": "إظهار",
  "Hide": "إخفاء",
  "Saved": "تم الحفظ",
  "Save settings": "حفظ الإعدادات",
  "Save attendance": "حفظ الحضور",
  "Add class": "إضافة فصل",
  "Add subject": "إضافة مادة",
  "Edit": "تعديل",
  "Print": "طباعة",
  "Filter": "تصفية",
  "Clear filters": "مسح عوامل التصفية",
  "Export CSV": "تصدير CSV",
  "Apply filters": "تطبيق عوامل التصفية",
  "All classes": "جميع الفصول",
  "Add fee charge": "إضافة رسوم مستحقة",
  "Fee type": "نوع الرسوم",
  "Payment method": "طريقة الدفع",
  "Due date": "تاريخ الاستحقاق",
  "Add assessment": "إضافة تقييم",
  "Publish results": "نشر النتائج",
  "Academic year": "السنة الدراسية",
  "Term": "الفصل الدراسي",
  "Refresh": "تحديث",
  "Update analytics": "تحديث التحليلات",
  "Add school outlets, open their records and compare equivalent courses.": "أضف فروع المدرسة وافتح سجلاتها وقارن بين المقررات المتكافئة."
}));

const preferenceKey = "school-portal-language";
const switches = [...document.querySelectorAll("[data-portal-language]")];
const page = document.documentElement;
const originalTitle = document.title;
const originals = new WeakMap();
let language = "en";
try {
  if (localStorage.getItem(preferenceKey) === "ar") language = "ar";
} catch {
  // The switch still works for the current page.
}

function translate(original) {
  if (language === "en") return original;
  const normalized = original.trim().replace(/\s+/g, " ");
  const arabic = translations.get(normalized);
  return arabic ? original.replace(original.trim(), arabic) : original;
}

function updateText(root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.nodeValue.trim() || node.parentElement?.closest("script, style, select, textarea, [data-portal-language]")) continue;
    const current = node.nodeValue;
    const previous = originals.get(node);
    const original = previous?.rendered === current ? previous.original : current;
    const rendered = translate(original);
    originals.set(node, { original, rendered });
    if (rendered !== current) node.nodeValue = rendered;
  }
}

const attributes = [...document.querySelectorAll("[aria-label], img[alt]")]
  .flatMap(element => ["aria-label", "alt"].filter(name => element.hasAttribute(name))
    .map(name => ({ element, name, value: element.getAttribute(name) })));

function applyLanguage() {
  page.lang = language;
  page.dir = language === "ar" ? "rtl" : "ltr";
  document.title = translate(originalTitle);
  for (const { element, name, value } of attributes) {
    element.setAttribute(name, translate(value));
  }
  for (const button of switches) {
    const arabic = language === "ar";
    button.textContent = arabic ? "English" : "العربية";
    button.lang = arabic ? "en" : "ar";
    button.dir = arabic ? "ltr" : "rtl";
    button.hidden = false;
  }
  updateInterface();
}

function updateInterface() {
  if (productPage) {
    updateText(document.body);
    return;
  }
  // Limit workspace translation to interface elements. Records and form options retain their stored values.
  for (const element of document.querySelectorAll(
    "#auth-screen, #nav, .layout header, .nav-label, .sidebar-bottom small, .demo-banner, .layout footer, #toast, " +
    "#content :is(h1,h2,h3,button,label,legend,th,.page-heading p,.shortcut-card strong,.shortcut-card small,.card-label,.card small,.empty,.text-button,.quick-actions a)"
  )) updateText(element);
}

for (const button of switches) {
  button.addEventListener("click", () => {
    language = language === "ar" ? "en" : "ar";
    try {
      localStorage.setItem(preferenceKey, language);
    } catch {
      // Browser storage is optional.
    }
    applyLanguage();
  });
}
applyLanguage();

if (!productPage) {
  let frame;
  const observer = new MutationObserver(() => {
    if (language !== "ar" || frame) return;
    frame = requestAnimationFrame(() => {
      frame = null;
      updateInterface();
    });
  });
  for (const root of document.querySelectorAll("#auth-screen, .layout, #toast")) {
    observer.observe(root, { childList: true, characterData: true, subtree: true });
  }
}

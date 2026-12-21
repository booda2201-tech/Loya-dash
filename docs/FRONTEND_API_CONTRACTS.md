# عقود الفرونت — المجموعات المشتركة والاسترداد الموحّد

> المرجع النشط لهذا المشروع هو هذا الملف و`loya-backend.openapi.json` وControllers. الملف `loya-subscription.openapi.json` بتاريخ 15 ديسمبر 2026 قديم ولا يُستخدم كمرجع.

المصادقة: `Authorization: Bearer {token}`. الأخطاء: `{ "message": "..." }` مع 400 أو 403 أو 409. غياب التوكن 401.

الكارت المطبوع والكارت داخل التطبيق هوية واحدة: نفس `cardId` و`cardNumber` و`qrCode` والعضوية والعدادات. `assignmentType` طريقة التخصيص الأصلية فقط. `channel` مسار تنفيذ للتدقيق ولا يغيّر الأهلية.

`requireCardholderPresence` مهمل. العمود باقٍ للتوافق، والسيرفر يتجاهله في الأهلية والتفعيل والمسح والاسترداد. مسح الكارت يرجعه `false` دائمًا. لا يوجد OTP ولا تأكيد حضور حامل الكارت. وجود العميل مسؤولية التاجر.

## توليد دفعات الكروت

التوليد مسموح لـ `Admin` و`Merchant` فقط. `Cashier` و`User` يحصلان على 403 من المسار نفسه، والحساب بلا توكن يحصل على 401. الحساب المعطل من هذين الدورين يحصل على 403 «الحساب غير فعال.» والجلسة المنتهية على 401 «الجلسة انتهت.»

المساران ينفذان التوليد نفسه ويحفظان الدفعة على تاجر الباقة:

- `POST /api/subscription-card-batches` يرجع 201 ومعها الدفعة وأرقام الكروت.
- `POST /api/subscription-cards/batches` يرجع 200 ومعها قائمة الكروت. `qrCode` لا يُرجع في أي من الاستجابتين.

جسم المسار الأول:

```json
{
  "subscriptionPlanId": 2,
  "quantity": 100,
  "merchantId": 2,
  "idempotencyKey": "forto-batch-001"
}
```

جسم المسار الثاني يستخدم `planId` و`count` بدل `subscriptionPlanId` و`quantity`، ومعهما `merchantId` و`idempotencyKey` بالأسماء نفسها. رأس `Idempotency-Key`، إن وُجد وفيه قيمة، يحل محل مفتاح الجسم في المسارين.

التاجر يولّد لباقاته فقط. `merchantId` اختياري عنده، وإن أُرسل فيجب أن يساوي تاجر حسابه وتاجر الباقة. باقة تاجر آخر تُرفض بـ 400 «التاجر لا يطابق السجل.» والحساب بلا ملف نشاط يُرفض بـ 400 «Complete your business profile first.»

الأدمن يولّد لأي باقة قائمة. `merchantId` اختياري عنده أيضًا. إن أُرسل فيجب أن يساوي تاجر الباقة، وإلا فالاستجابة 400 «التاجر لا يطابق السجل.» الدفعة تُحفظ دائمًا على تاجر الباقة.

القيود:

- الكمية من 1 إلى 200. خارج ذلك: 400 «Quantity must be between 1 and 200.»
- باقة غير موجودة: 400 «Subscription plan not found.» ويُحسم هذا قبل فحص نطاق التاجر.
- باقة موقوفة: 400 «This subscription plan is not active.»
- مفتاح التوليد اختياري. إن وُجد فطوله من 8 إلى 80 بلا مسافات، وإلا 400 «Idempotency key must be 8 to 80 characters without spaces.»
- المفتاح يُطابق داخل تاجر الباقة. نفس المفتاح مع نفس الباقة والكمية يعيد الدفعة الأصلية بنجاح ومن دون كروت جديدة. نفس المفتاح مع باقة أو كمية مختلفة: 409 «مفتاح التوليد مستخدم لعملية مختلفة.»
- إعادة المفتاح الناجح تبقى ناجحة حتى لو أُوقفت الباقة بعد التوليد الأول.
- الكروت الناتجة غير مخصصة وحالتها `Unassigned`. التوليد لا يربط عميلًا ولا يسجل دفعة ولا يشترط فرعًا أو مجموعة حد.

استجابة 201 تحمل `id`, `merchantId`, `subscriptionPlanId`, `planNameAr`, `planNameEn`, `quantity`, `unsoldQuantity`, `createdByUserId`, `createdAt`, و`cards`. كل كارت في `cards`: `id`, `batchId`, `cardNumber`, `merchantId`, `subscriptionPlanId`, `planNameAr`, `status`, `statusName`, `createdAt`.

## مجموعات حد الاستخدام المشترك

الأدوار: `Admin` و`Merchant`. الكاشير والعميل 403. التاجر يرى مجموعاته. الأدمن يمرر `merchantId`.

المجموعة قد تضم مزايا مضمونة، أو عروضًا ديناميكية، أو الاثنين معًا. كل الأعضاء المنطبقين يستهلكون البدل نفسه. إضافة عرض تعطي خيارًا آخر ولا تزيد الحد. كل ميزة أو عرض يدخل مجموعة واحدة فقط أو لا يدخل أي مجموعة. محاولة إضافته إلى مجموعة ثانية تُرفض بالرسالة «العضو موجود في مجموعة حد أخرى.» ولا تُحذف العضوية القديمة تلقائيًا. الاستهلاك التاريخي واللقطات المدفوعة يبقيان. يجب اجتياز الحد الفردي والحد المشترك للمجموعة.

الأنواع: `Daily` و`Weekly` و`Monthly` و`PerSubscription`. الحد رقم موجب. المجموعة الفارغة لا تُطبَّق على أحد.

- `POST /api/subscription-usage-pools`
- `PUT /api/subscription-usage-pools/{id}` للأسماء والوصف والنوع والحد. لا يغيّر الأعضاء ولا لقطات الفترات المدفوعة.
- `PUT /api/subscription-usage-pools/{id}/members` يستبدل الأعضاء.
- `POST /api/subscription-usage-pools/{id}/activate`
- `POST /api/subscription-usage-pools/{id}/deactivate`
- `GET /api/subscription-usage-pools/{id}`
- `GET /api/subscription-usage-pools?merchantId&planId&active&usageLimitType&page&pageSize`

جسم الإنشاء:

```json
{
  "merchantId": 1,
  "nameAr": "فطار",
  "nameEn": "Breakfast",
  "descriptionAr": "استخدام واحد يوميًا",
  "descriptionEn": "One daily use",
  "usageLimitType": "Daily",
  "usageLimit": 1,
  "members": [
    { "planBenefitId": 10 },
    { "offerId": 20 }
  ]
}
```

`merchantId` للأدمن. كل عضو إما `planBenefitId` أو `offerId`. الاستجابة `UsagePoolDto`: `id`, `merchantId`, `nameAr`, `nameEn`, `descriptionAr`, `descriptionEn`, `usageLimitType`, `usageLimit`, `isActive`, `planIds`, `members`, `paidSnapshots`, `createdAt`, `updatedAt`.

العضو: `id`, `planBenefitId`, `offerId`, `planId`, `nameAr`.

اللقطة المدفوعة: `id`, `userSubscriptionId`, `nameAr`, `nameEn`, `usageLimitType`, `usageLimit`, `memberCount`, `snapshottedAt`. اللقطة تحفظ حد المزايا المضمونة وقت الشراء. تعديل الكتالوج لا يعيد كتابتها. العروض الحالية في مجموعة نشطة تنضم إلى بدل الفترة المدفوعة نفسه، والاستهلاك السابق يُحسب فورًا. إيقاف عرض أو نشر نسخة أو حذف عضو لا يصفّر العداد.

القائمة: `page`, `pageSize`, `total`, `items`. الحجم الافتراضي 50 والحد 100.

## الأهلية والاسترداد

المسح وتفاصيل العضوية والاسترداد يستخدمون حكم الأهلية نفسه: العميل النشط، وحالة الاشتراك، والكارت المرتبط، والتغطية، ثم توفر الميزة أو العرض، ثم الحد الفردي، ثم كل حد مشترك. المسح لا يخصم. الاسترداد يخصم في عملية واحدة.

عند نفاد المجموعة:

```json
{
  "canRedeem": false,
  "rejectionReason": "SharedUsageLimitReached",
  "rejectionMessage": "تم استهلاك الحد المشترك لهذه المجموعة.",
  "sharedUsage": [
    {
      "groupId": 4,
      "periodGroupId": 9,
      "nameAr": "فطار",
      "nameEn": "Breakfast",
      "usageLimitType": "Daily",
      "usageLimit": 1,
      "usedCount": 1,
      "remainingCount": 0,
      "windowIndex": 0,
      "windowStart": "2026-12-15",
      "windowEnd": "2026-12-16"
    }
  ]
}
```

`windowEnd` حصرية. الميزة غير المحدودة فرديًا تبقى `isUnlimited: true`، وتصبح `canRedeem: false` إذا نفد حدها المشترك. الفرونت يعرض الأرقام القادمة من الخادم.

- `POST /api/subscription-cards/scan` الجسم: `code`, `branchId`, `merchantId`. الاستجابة تعرض `benefits` و`dynamicOffers` بلا استرداد تلقائي.
- `POST /api/subscription-cards/redeem` الجسم: `code`, `branchId`, `merchantId`, `idempotencyKey`، ومعهما إما `periodBenefitId` أو `offerId` مع `expectedOfferVersionId`.
- `POST /api/user-subscriptions/{id}/redeem` الجسم نفسه بلا `code`. القناة رقمية، والكارت المرتبط إن وُجد يخضع للحالة نفسها.
- `GET /api/user-subscriptions/me/{id}/details` و`GET /api/user-subscriptions/{id}/details`: `guaranteedBenefits` و`dynamicOffers` و`benefits`.
- `GET /api/user-subscriptions/{id}/benefits` قائمة المزايا المضمونة فقط، وبحكم الأهلية نفسه.

إعادة مفتاح ناجح تُرجع النتيجة المسجّلة. مفتاح مختلف الحمولة أو ممثل آخر: 409 `مفتاح الاستفادة مستخدم لعملية مختلفة.` المفتاح الملغى لا يُعاد استخدامه.

التفعيل النهائي، في التأكيد والتفعيل المباشر، يتحقق من الممثل والفرع الخاص بالكاشير والعميل النشط والباقة القابلة للبيع. التأكيد والتفعيل الرقمي يتحققان من المخزون قبل تخصيص كارت موجود. التجديد يبقى على الكارت المخصص نفسه ولا يسحب كارتًا جديدًا. اشتراك بلا كارت مخصص يُرفض قبل تسجيل الدفع أو فتح فترة جديدة بالرسالة «لا يوجد كارت مخصص لهذا الاشتراك.» الكارت لازم يكون مربوطًا بنفس العميل والاشتراك والتاجر والباقة. الكارت المستبدل أو الملغى يُرفض، والحالة الموقوفة أو المعطلة تبقى ممنوعة في الاسترداد ومسموحة في التجديد. `canRenew` و`isRenewable` يكونان false بلا هذا الكارت.

الاسترداد الفعلي والرقمي يطلبان الكارت المخصص نفسه. غيابه يرجع `canRedeem: false` مع `rejectionReason: InvalidCard` والرسالة «لا يوجد كارت مخصص لهذا الاشتراك.» حالة الاشتراك تبقى كما هي، ولا يُنشأ رقم كارت أو QR. إعادة مفتاح استفادة ناجح ترجع النتيجة المسجّلة من غير استفادة جديدة.

## تطبيق العميل

كل مسارات العميل تعتمد `UserId` من التوكن. لا يُقبل `userId` في الطلب. اشتراك أو كارت لا يخص المستخدم يرجع 404 أو قائمة فارغة بعد تقييد الملكية. دور `User` لا يصل إلى تقارير الإدارة.

المسارات الموجودة:
- `GET /api/subscription-cards/me`
- `GET /api/user-subscriptions/me`
- `GET /api/user-subscriptions/me/{id}`
- `GET /api/user-subscriptions/me/{id}/details`

`GET /api/subscription-cards/me` يعيد كروت المستخدم لدى كل التجار. الحقول تشمل `id` و`cardNumber` و`qrCode` و`status` و`merchantId` و`merchantNameAr` و`merchantNameEn` و`merchantLogoUrl` و`planId` والأسماء و`subscriptionId` و`assignmentType` و`startsAt` و`endsAt` و`remainingDays` و`subscriptionStatus` و`canRenew` و`renewalUnavailableReason`. QR يظهر فقط إذا كان الكارت ملك المستخدم وحالته `Active` أو `Expired`. الكارت الموقوف أو المستبدل أو الملغى لا يعيد QR.

قائمة الاشتراك وتفاصيله تضيف شعار التاجر ورقم الكارت عند الربط المتسق، و`recordedPrice` و`recordedDurationDays` من الحقول المحفوظة، و`remainingDays`، وحالة دورة الحياة، وسبب عدم التجديد. السعر والمدة القديمان يبقيان كما كانا للتوافق. `recordedPrice` يكون `null` إذا لم يُحفظ السعر.

التفاصيل تستخدم أهلية الاستفادة الحالية: المزايا المضمونة والعروض والتصنيف و`originalPrice` و`specialPrice` و`imageUrl` وقواعد الإتاحة وحدود الاستخدام والمجموعات المشتركة و`usedCount` و`remainingCount` و`windowStart` و`windowEnd`. `windowEnd` حصرية. `limitRenewsOn` هو نفس تاريخ بداية النافذة التالية عندما تكون النافذة قابلة للتحديد.

مسارات جديدة، وكلها Array مع `X-Total-Count` و`X-Page` و`X-Page-Size`. الصفحة الافتراضية 50 والحد 100:
- `GET /api/user-subscriptions/me/redemptions`
- `GET /api/user-subscriptions/me/payments`
- `GET /api/user-subscriptions/me/periods`

فلاتر الاستفادة: `merchantId`, `cardId`, `subscriptionId`, `sourceType`, `dateFrom`, `dateTo`, `isCancelled`, `page`, `pageSize`. `sourceType` يقبل `Guaranteed` أو `GuaranteedBenefit` أو `DynamicOffer` أو `Legacy`. فلتر `cardId` يعتمد مرجع التدقيق المؤكد فقط.

صف الاستفادة: `redemptionId`, `subscriptionId`, `subscriptionPeriodId`, بيانات التاجر والفرع، اسم الباقة من اللقطة، اسم الميزة أو العرض من اللقطة أو نسخة العرض، `sourceType`, `periodBenefitId`, `offerId`, `offerVersionId`, `benefitType`, `originalPrice`, `specialPrice`, `quantity`, `redeemedAt`, `isCancelled`, `cancelledAt`. `cardId` و`cardNumber` يظهران فقط مع `redemptionId` و`cardId` و`cardNumber` في metadata. غير ذلك `null`. لا يُعاد QR ولا بيانات الكاشير ولا metadata التدقيق.

فلاتر الدفع: `merchantId`, `cardId`, `subscriptionId`, `dateFrom`, `dateTo`, `page`, `pageSize`. الصف: `paymentId`, التاجر، `subscriptionId`, الباقة، `cardId` و`cardNumber` من مرجع الدفع المحفوظ، `amount` المسجل، `operationType`، `paidAt`، والفرع عند حفظه. لا توجد وسيلة دفع مخترعة. `originalPrice` و`specialPrice` ليسا مبلغًا مدفوعًا.

فلاتر الفترات: `merchantId`, `cardId`, `subscriptionId`, `dateFrom`, `dateTo`, `page`, `pageSize`. الصف يعيد الفترة الحالية أو السابقة أو المعلقة بتواريخها وحالتها وسعرها ومدتها المحفوظين، و`renewedFromSubscriptionId` و`nextSubscriptionId` عند تسجيلهما، والمدفوعات المرتبطة بنفس `subscriptionId`. لا تُنشأ فترات أو تواريخ تجديد غير محفوظة. لا يوجد تجديد ذاتي ولا دفع إلكتروني ولا تجديد تلقائي.

## فروع الكاشير

`GET /api/branches/me` للتاجر فقط. الكاشير لا يستخدمه ولا يحصل على كل فروع التاجر.

`GET /api/cashier/summary` للكاشير فقط. يعيد عملياته داخل فروعه المعيّنة النشطة، ومعها:

- `branchIds`: أرقام الفروع المعيّنة النشطة فقط.
- `assignedBranches`: `branchId`, `branchNameAr`, `branchNameEn` لنفس الفروع. لا يوجد رجوع إلى كل فروع التاجر.

الفلاتر المسموحة: `merchantId`, `branchId`, `dateFrom`, `dateTo`. فرع خارج التعيين يُرفض.

## ما يحتاجه كل دور في الواجهة

- Admin: قوائم الإدارة بقيت Array، مع `X-Total-Count` و`X-Page` و`X-Page-Size`. استخدم الصفحات للقوائم الكبيرة. أسماء الباقات التاريخية منفصلة عن الحالية. السعر الأصلي والصورة اختياريان للعرض فقط.
- Merchant: نفس قوائم الإدارة ضمن تاجره، وإدارة التصنيفات والعروض والباقات. `GET /api/subscription-plans/manage` و`GET /api/subscription-cards` و`GET /api/subscription-card-batches` ترجع Array كما كانت عند عدم إرسال الصفحة، وتقبل `search` و`page` و`pageSize` مع الحد 100. الهيدر نفسه مكشوف عبر CORS.
- Cashier: سجل العمليات يضيف أسماء الفرع والعميل. `paymentId` و`redemptionId` يظهران فقط للعمليات الجديدة التي حفظت المعرف صراحة. السجلات القديمة ترجع هذه الحقول `null`. `operationTypes` يقبل أكثر من نوع.
- Customer: تفاصيل الاشتراك والمزايا والعروض تضيف التصنيف والسعر الأصلي والصورة. غيابهما لا يغيّر الاستفادة. لا توجد صلاحيات إدارة جديدة.

## قوائم الإدارة

`GET /api/admin/subscriptions` والقوائم `payments` و`redemptions` و`audits` و`customers` ما زالت تُرجع Array حتى لا ينكسر المستهلك الحالي. الفلاتر تُطبَّق قبل الصفحة: `merchantId`, `branchId`, `customerId`, `subscriptionId`, `planId`, `cardId`, `cardNumber`, `status`, `search`, `dateFrom`, `dateTo`, `page`, `pageSize`, `sort`, `sortDirection`. إذا لم يُرسل `page` و`pageSize` تُعاد أول 200 نتيجة، والعدد الكامل بعد الفلترة في `X-Total-Count` مع `X-Page` و`X-Page-Size`. الحد الأقصى 200.

صف العميل يضيف اسم التاجر و`createdAt` المحفوظ للمستخدم، وعدادات الاشتراكات والكروت داخل نطاق التاجر فقط. لا يُستنتج تاريخ التسجيل من أول اشتراك.

صف الاشتراك يضيف الهاتف واسم التاجر واسم الباقة التاريخي والاسم الحالي في حقل منفصل، والكارت فقط إذا كان الربط متسقًا، و`remainingDays` بقواعد التغطية الحالية، و`totalRecordedPayments` من المدفوعات المسجلة. غياب السعر أو المدة أو المدفوعات يبقى `null`.

صف الدفع يعيد المبلغ المسجل و`paymentStatus: Recorded`. `paymentMethod` و`paymentChannel` و`createdAt` تكون `null` لأنها غير محفوظة. الكارت من `subscriptionCardId` المحفوظ على الدفعة.

صف الاستفادة يعيد الأسماء الحالية ومصدر الاستفادة من اللقطة أو نسخة العرض المحفوظة. `cardId` و`cardNumber` يظهران فقط إذا حفظ تدقيق الاستفادة `redemptionId` و`cardId` و`cardNumber` معًا. لا يُستخدم تطابق التوقيت ولا الكارت الحالي أو البديل. السجلات القديمة بلا هذا المرجع ترجع `null`. QR لا يظهر في التقارير.

`GET /api/subscription-plans/manage` يقبل `search` و`isActive` و`page` و`pageSize`. بدون الصفحة تُعاد القائمة كاملة مع `X-Total-Count`. مع الصفحة يكون الحد 100.

`GET /api/subscription-cards` و`GET /api/subscription-cards/catalog` و`GET /api/subscription-cards/inventory/cards` يفلترون حالة الكارت حسب التغطية الحالية قبل الصفحة. `Active` لا يشمل كارتًا منتهي التغطية، و`Expired` يشمل الكارت الذي انتهت تغطيته حتى لو كانت حالته المخزنة ما زالت `Active`. `Blocked` و`Disabled` و`Replaced` و`Revoked` و`Unassigned` تبقى على حالتها المحفوظة. `X-Total-Count` يُحسب بعد هذا الفلتر. `GET /api/subscription-card-batches` يقبل البحث والصفحة بنفس قاعدة الباقات.

`GET /api/user-subscriptions/merchant/pending` يبقى Array. بدون `page` و`pageSize` تُعاد القائمة المفلترة كاملة. مع الصفحة يكون الحد 100، والعدد بعد الفلترة في `X-Total-Count`.

CORS يكشف `X-Total-Count` و`X-Page` و`X-Page-Size` دون إضافة Origins.

عمليات التأكيد والتجديد وتفعيل الكارت والاستفادة الجديدة تحفظ `paymentId` أو `redemptionId` داخل metadata داخل نفس المعاملة. الاستفادة الجديدة تحفظ أيضًا `cardId` و`cardNumber` للكارت المستخدم وقت العملية. القراءة تستخدم هذه المعرفات فقط. السجلات القديمة بلا المعرف ترجع `null` ولا يُنفَّذ backfill.

تقرير التدقيق وقائمة `GET /api/admin/subscriptions/audits` يملآن `periodBenefitId` و`offerVersionId` و`sourcePlanBenefitId` و`categoryId` و`paymentId` و`redemptionId` وأسماء اللقطة أو النسخة عند وجودها في metadata. الاسم الحالي للباقة يبقى في `currentPlanNameAr`. عمليات التصنيفات والتغييرات التسويقية تظهر كصفوف تدقيق لأن التقرير لا يستبعد أنواعها. السجلات القديمة بلا هذه المعرفات ترجعها `null`.

## التقارير

الأدوار: `Admin` و`Merchant` على `/api/admin/reports`. التاجر مقيد بتاجره. الصفحات الافتراضية 50. التواريخ بتوقيت القاهرة و`dateTo` شاملة.

- `GET /api/admin/reports/dashboard`: حالات الاشتراك، الكروت، المدفوعات، الاسترداد، و`merchantMetrics.lowStockPlans` و`pendingPaymentSubscriptions`.
- `GET /api/admin/reports/subscriptions`: التفصيل والحالات. `customerId` يعيد تاريخ اشتراكات عميل.
- `GET /api/admin/reports/payments`: المبلغ المسجّل، لا سعر الباقة الحالي.
- `GET /api/subscription-cards/inventory`: المخزون، `stockStatus` (`InStock` أو `LowStock`)، الطلبات المعلقة، و`hasPotentialShortage`. التصدير الموجود للكروت يبقى على مسارات الدفعات والكروت.
- `GET /api/user-subscriptions/merchant/pending`: طلبات الاشتراك المعلقة.
- `GET /api/admin/reports/benefit-usage`: كل صف لقطة فترة (`periodBenefitId`) مع `sourcePlanBenefitId` وفترة الاشتراك. الشروط من اللقطة لا من كتالوج الباقة الحالي. `planNameAr` اسم اللقطة، و`currentPlanNameAr` الاسم الحالي. `uniqueCustomers` و`activeRedemptions` و`usageCount` تستبعد الإلغاء بعد الفلاتر. `cancelledRedemptions` منفصل، و`totalRedemptions` يشمل الملغى. كان `uniqueCustomers` سابقًا يشمل العملاء ذوي العمليات الملغاة فقط. لا تُدمج مزايا مختلفة لتطابق الاسم. يمكن الفلترة بـ `sourcePlanBenefitId` و`periodBenefitId` و`categoryId` و`customerId`. `offerRows` و`sharedGroups` كما هما. الإلغاء مستبعد من `sharedGroups`.
- `GET /api/admin/reports/redemption-history`: تفاصيل الاستفادة التاريخية. الميزة المضمونة من `SubscriptionPeriodBenefit`. العرض من `offerVersionId` المسجّل على الاستفادة، وليس من النسخة الحالية. الحقول السابقة باقية. أُضيف `sourceType` (`Guaranteed` أو `DynamicOffer` أو `Legacy`)، و`sourcePlanBenefitId`، و`versionNumber`، والوصف، و`specialPrice`، و`originalPrice`، و`imageUrl`، وحد الاستخدام، وقواعد الإتاحة، و`categoryId` التاريخي، وأسماء التصنيف الحالية مع `categoryNameSource: CurrentCategory`. أسماء العميل والفرع والكاشير والتاجر حالية. `cardId` و`cardNumber` يظهران فقط إذا سجّلهما تدقيق الاستفادة وقت العملية. الاستفادة الرقمية أو التي بلا دليل محفوظ تُرجع الكارت `null`. لا يُعرض QR. `originalPrice` و`specialPrice` ليسا مبلغًا مدفوعًا. الفلاتر: `merchantId`, `branchId`, `subscriptionPlanId`, `customerId`, `sourceType`, `offerId`, `offerVersionId`, `sourcePlanBenefitId`, `periodBenefitId`, `categoryId`, `isCancelled`, `dateFrom`, `dateTo`, `page`, `pageSize`, `sort`, `sortDirection`. الفلترة قبل الصفحات، و`total` بعد الفلترة.
- `GET /api/admin/reports/offer-version-usage`: استخدام كل عرض ديناميكي حسب نسخه المنشورة، بما فيها النسخ التي لم تُستخدم بعدد صفر. المسودة مستبعدة. لكل عرض الاسم الحالي و`currentVersionId` والاستفادات الناجحة والملغاة والكمية والعملاء الفريدون. عملاء العرض `Distinct` على مستوى العرض ولا يُجمعون من النسخ. لكل نسخة رقمها ووقت نشرها وحالتها وشروطها التاريخية و`categoryId` التاريخي وإحصاءاتها. الإلغاء مستبعد من الناجح والكمية والعملاء، ومعروض منفصلًا. نفس فلاتر التاجر والفرع والباقة والعميل والعرض والنسخة والتصنيف التاريخي والتاريخ والإلغاء والصفحات.
- `GET /api/admin/reports/operations` و`GET /api/cashier/operations`: عمليات الكاشير. مجموعات العمليات تضيف `branchNameAr` و`branchNameEn` و`cashierName`. سجل عمليات الكاشير يضيف العميل والفرع بالاسمين، ومعرفات الاستفادة أو الدفعة عند وجود علاقة مؤكدة من المعرف أو من تطابق وحيد للاشتراك والمنفّذ ووقت التسجيل المحفوظ مع العملية. إذا تعددت المطابقات أو غابت تُرجع الحقول `null`. `operationType` القديم باقٍ، و`operationTypes` يقبل أكثر من نوع مفصولة بفاصلة. قيود فروع الكاشير كما هي.
- `GET /api/subscription-offers`: يدعم `search` و`categoryId` مع الفلاتر والصفحات السابقة.
- `GET /api/admin/reports/payments`: يدعم `customerId`. الصف يضيف أسماء التاجر والباقة والفرع والكارت المحفوظ. `paidAmount` هو المبلغ المسجل.
- `GET /api/admin/reports/audits`: الصف يضيف الأسماء الحالية للعميل والتاجر والفرع والمنفّذ ورقم الكارت المحفوظ واسم الباقة التاريخي والحالي. السجلات القديمة لا تُعاد كتابتها.
- `GET /api/admin/reports/audits`: سجل التدقيق مع `merchantId`, `branchId`, `customerId`, `dateFrom`, `dateTo`, وترقيم الصفحات. `GET /api/admin/subscriptions/audits` يبقى قراءة أقدم بحد ثابت.

## التكامل

`POST /api/integrations/bubble-hope/link-card` و`POST /api/integrations/bubble-hope/my-subscriptions` بمفتاح `X-Loya-Integration-Key`.

حقول العضوية السابقة تبقى: `canRedeemToday`, `isRedeemedToday`, `isRenewable`. أُضيف `guaranteedBenefits` و`dynamicOffers`. كل عنصر: `sourceType`, `periodBenefitId`, `offerId`, `offerVersionId`, `nameAr`, `nameEn`, `isUnlimited`, `remainingCount`, `canRedeem`, `rejectionReason`, `rejectionMessage`, `sharedUsage`. الأهلية محسوبة على الخادم بنفس حكم المسح والاسترداد. `canRedeemToday` يبقى علم اليوم السابق حتى لا ينكسر المستهلك الحالي.

## التعدادات

`UsageLimitType`: `Unlimited`, `Daily`, `Weekly`, `Monthly`, `PerSubscription`. المجموعات المشتركة لا تقبل `Unlimited`.

`BenefitRejectionReason`: `MembershipExpired` 1، `MembershipSuspended` 2، `MembershipTerminated` 3، `InvalidCard` 4، `CardBlocked` 5، `BranchNotAllowed` 6، `BenefitNotStarted` 7، `BenefitAvailabilityEnded` 8، `DayNotAllowed` 9، `OutsideAllowedTime` 10، `UsageLimitReached` 11، `BenefitNotFound` 12، `BenefitDoesNotBelong` 13، `InvalidTimeZone` 14، `OfferVersionChanged` 15، `OfferNotEligible` 16، `OfferStopped` 17، `SharedUsageLimitReached` 18.

`OfferStatus`: `Draft` 1، `Published` 2، `Stopped` 3.

## تصنيفات المزايا والعروض

التصنيف للتنظيم والعرض فقط، وليس جزءًا من الأهلية أو حدود الاستخدام أو المجموعات المشتركة. كل تاجر له تصنيفاته. الميزة أو العرض يرتبط بتصنيف واحد اختياري. الربط بتصنيف تاجر آخر مرفوض. لا يوجد حذف نهائي.

الإدارة لـ `Admin` و`Merchant` فقط. `Cashier` و`User` يحصلان على 403.

- `GET /api/subscription-categories` يدعم `merchantId` و`search` و`isActive` و`sortBy` (`sortOrder`, `nameAr`, `nameEn`, `createdAt`, `isActive`) و`sortDir` و`page` و`pageSize`. النتيجة `page`, `pageSize`, `total`, `items`.
- `GET /api/subscription-categories/{id}`
- `POST /api/subscription-categories` و`PUT /api/subscription-categories/{id}` بالجسم `merchantId`, `nameAr`, `nameEn`, `descriptionAr`, `descriptionEn`, `sortOrder`, `isActive`. التعديل لا يغيّر `isActive`.
- `POST /api/subscription-categories/{id}/activate` و`POST /api/subscription-categories/{id}/deactivate`

اسم التصنيف يُطبَّع بإزالة الفراغات الزائدة، والتكرار داخل التاجر مرفوض حتى لو كان التصنيف غير فعال.

إنشاء أو تعديل ميزة الباقة يقبل `categoryId` و`clearCategory`. غياب `categoryId` عند التعديل يُبقي التصنيف الحالي. `clearCategory: true` يزيل الربط.

إنشاء العرض وتعديل المسودة ونشر نسخة يقبلان الحقلين نفسيهما. تغيير تصنيف عرض منشور بدون نسخة جديدة: `PUT /api/subscription-offers/{id}/category` بالجسم `categoryId` و`clearCategory`. هذا لا ينشر نسخة ولا يصفّر الاستهلاك ولا يعدّل `categoryId` المحفوظ على النسخ المنشورة السابقة. بيانات العرض الحالية للتاجر، ومعها `currentVersion` و`draftVersion` في نفس الاستجابة، تعرض التصنيف الحالي فورًا. `GET /api/subscription-offers/{id}/versions` يعرض التصنيف المحفوظ على كل نسخة.

استجابات الباقات ومزاياها والعروض ونسخها وتفاصيل اشتراك العميل ومسح الكاشير وتكامل Bubble Hope تضيف `categoryId`, `categoryNameAr`, `categoryNameEn`, `categorySortOrder`, `categoryIsActive`. الحقول السابقة كما هي. المزايا والعروض بلا تصنيف تُرجع هذه الحقول `null`. أسماء التصنيف تُقرأ من التصنيف الحالي، فإعادة التسمية تظهر في البيانات المرتبطة.

إيقاف التصنيف لا يوقف الميزة أو العرض ولا يمنع الاستفادة ولا يغيّر `canRedeem`. العنصر المرتبط يبقى ظاهرًا ومعه `categoryIsActive: false`.

لقطة الميزة المضمونة تحفظ `categoryId` وقت بداية الفترة. نسخة العرض تحفظ التصنيف وقت كتابة النسخة. تعديل التصنيف لاحقًا لا يعيد كتابة اللقطات أو النسخ المنشورة السابقة. السجلات الحالية بلا تصنيف تبقى صالحة.

إنشاء التصنيف وتعديله وتفعيله وإيقافه تُسجَّل في سجل التدقيق: `CategoryCreated` 35، `CategoryUpdated` 36، `CategoryActivated` 37، `CategoryDeactivated` 38. السجل يحمل المنفّذ والتاجر، والـ metadata تحمل `categoryId` والتغييرات الفعلية. التعديل بلا تغيير لا يكتب سجلًا.

## السعر الأصلي والصورة

`originalPrice` و`imageUrl` للعرض والتسويق فقط. لا يدخلان في أهلية الاستفادة ولا في حساب المدفوعات أو الإيراد. لا يُحفظ مبلغ التوفير كحقل مستقل. السجلات القديمة تبقى بلا سعر أصلي وبلا صورة.

`originalPrice` اختياري. عند إدخاله يكون أكبر من صفر وبدقتين عشريتين. مع `SpecialPrice` لا يقل السعر الأصلي عن السعر الخاص. مع `FixedDiscount` لا يتجاوز الخصم السعر الأصلي عند تحديده. يمكن عرض السعر الأصلي مع `PercentageDiscount` و`FreeQuantity` من غير تغيير قواعد الاستفادة.

`imageUrl` اختياري. يُقبل رابط HTTPS فقط حتى 1000 حرف، بما فيها روابط Cloudinary. يُحفظ الرابط فقط، ولا يُرفع ملف ولا تُحمَّل الصورة على السيرفر. غياب الصورة لا يؤثر على الصلاحية.

أماكن الحفظ: صورة التصنيف على `SubscriptionCategory`. السعر الأصلي وصورة الميزة على ميزة الباقة ولقطة الفترة. صورة العرض على العرض وعلى نسخة العرض. السعر الأصلي للعرض على نسخة العرض.

في التعديل، غياب `originalPrice` أو `imageUrl` يُبقي القيمة الحالية. الإزالة الصريحة بـ `clearOriginalPrice: true` أو `clearImageUrl: true`. إرسال قيمة جديدة مع طلب الإزالة لنفس الحقل مرفوض.

لقطة الميزة المضمونة تحفظ السعر والصورة عند بداية الفترة. تعديل الكتالوج لا يعيد كتابة اللقطات السابقة. تعديل عرض منشور ينشئ نسخة جديدة ويحفظ السعر والصورة على النسخة الجديدة، والنسخ السابقة تبقى كما هي، والاستهلاك لا يُصفَّر. تعديل صورة التصنيف يتم من واجهة التصنيفات ولا ينشئ نسخة عرض.

الاستجابات تضيف `originalPrice` و`imageUrl` لمزايا الباقة، بما فيها تفاصيل الباقة العامة، ونسخ العروض وبيانات العرض الحالية وتفاصيل العميل ومسح الكاشير وBubble Hope. التصنيف يرجع `imageUrl`. الحقول السابقة كما هي. طلبات إنشاء وتعديل الميزة والعرض تقبل `originalPrice` و`clearOriginalPrice` و`imageUrl` و`clearImageUrl`. طلب التصنيف يقبل `imageUrl` و`clearImageUrl`.

تغيير السعر الأصلي أو الصورة يُسجَّل في تدقيق تعديل الميزة والعرض والتصنيف عند حدوث تغيير فعلي.

هذه العقود تصف البناء الحالي الذي نجح ترجمته. ليست نتيجة تشغيل انحدار جديد.

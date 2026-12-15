# Loya frontend API contracts

This package is the integration contract for the Angular dashboard. It describes the local backend that passed regression, not Production and not later unfinished work.

## Package files

| File | Status |
| --- | --- |
| `docs/loya-backend.openapi.json` | Current machine export. Generated from the local API assembly that passed `dotnet test Loya.Tests` (181 passed, 0 failed, 0 skipped). No connection was opened to Production or to `LoyaDb`. |
| `docs/loya-subscription.openapi.json` | Stale. Do not implement from it. |
| This document | Roles, validation, error text, idempotency, and behavior that Swagger does not emit. |

Swagger is the path, method, and request-schema list. It does not list `[Authorize]` roles. It also emits `BenefitType`, `UsageLimitType`, `OfferStatus`, `OfferAudience`, and `BenefitRejectionReason` as integers. At runtime those properties carry `[JsonConverter(typeof(JsonStringEnumConverter))]`, so JSON uses the **enum name**. Status fields that do not have that converter are **numbers**, with a separate `*Name` string.

Base path is `/api`. Send `Authorization: Bearer {token}` except where a route is marked anonymous. Business failures are usually `400` with `{ "message": "..." }`. An idempotency key reused for a different payload is `409` with `{ "message": "..." }`. Missing authenticated user id on an action that checks it is `401`. A role mismatch is `403`. Unknown routes and missing records are `404`. Unhandled errors outside Development are `500` with `{ "message": "حدث خطأ غير متوقع." }`.

Role strings in the JWT are `Admin`, `Merchant`, `Cashier`, and `User`.

| Group | Roles |
| --- | --- |
| Subscription managers | `Admin`, `Merchant` |
| Subscription operators | `Admin`, `Merchant`, `Cashier` |
| Customer | `User` |

The Angular names `superAdmin` and `customer` are not backend roles. Map them to `Admin` and `User`.

## Completed and unfinished

Completed and covered by the exported OpenAPI plus the 181 passing tests:

- Authentication, cashier accounts, and cashier branch assignment.
- Plan catalog, guaranteed benefits, card batches, inventory, allocation, activation, confirmation, renewal, scan, and explicit redemption.
- Dynamic offers.
- Customer membership and QR payload.
- Admin subscription lists and `/api/admin/reports/*`.
- The `sharedUsage` array already returned on each benefit-availability object.

Unfinished. Do not build UI or clients for these:

- **Shared-usage pool management.** After the green build, the working tree gained `SubscriptionUsagePoolsController` (`/api/subscription-usage-pools`) and related entities. That tree does not compile (`CS0136` in `SubscriptionRedemptionEngine`, duplicate local `days`), those routes are absent from `loya-backend.openapi.json`, and they were not in the 181 tests. No request or response contract is given for them below.
- **Card disable.** `SubscriptionCardStatus.Disabled = 4` exists. There is no card-disable HTTP route. Cashier `POST /api/cashiers/{id}/disable` disables a cashier account, not a card.
- **`UserSubscriptionStatus` has no Suspended value.** Suspension is `IsSuspended` / agreement status, not a sixth subscription status.
- Stamp-card routes remain in the export and are unchanged. This package does not redefine them.
- `POST /api/integrations/bubble-hope/link-card` and `POST /api/integrations/bubble-hope/my-subscriptions` exist. They are an integration, not a dashboard flow to add.

## Enums

Numeric values are the ones in the tested assembly. Send names, not numbers, where the column says string.

| Enum | JSON | Values |
| --- | --- | --- |
| `BenefitType` | string on benefit and offer writes and on availability | `PercentageDiscount=1`, `FixedDiscount=2`, `FreeQuantity=3`, `SpecialPrice=4` |
| `UsageLimitType` | string on the same objects and on `sharedUsage` | `Unlimited=1`, `Daily=2`, `Weekly=3`, `Monthly=4`, `PerSubscription=5` |
| `OfferStatus` | string | `Draft=1`, `Published=2`, `Stopped=3` |
| `OfferAudience` | string | `CurrentAndFuture=1`, `FuturePeriodsOnly=2` |
| `BenefitRejectionReason` | string | `MembershipExpired=1`, `MembershipSuspended=2`, `MembershipTerminated=3`, `InvalidCard=4`, `CardBlocked=5`, `BranchNotAllowed=6`, `BenefitNotStarted=7`, `BenefitAvailabilityEnded=8`, `DayNotAllowed=9`, `OutsideAllowedTime=10`, `UsageLimitReached=11`, `BenefitNotFound=12`, `BenefitDoesNotBelong=13`, `InvalidTimeZone=14`, `OfferVersionChanged=15`, `OfferNotEligible=16`, `OfferStopped=17`, `SharedUsageLimitReached=18` |
| `UserSubscriptionStatus` | number, plus `statusName` | `PendingPayment=1`, `Active=2`, `Expired=3`, `Cancelled=4`, `Terminated=5` |
| `SubscriptionCardStatus` | number, plus `statusName` | `Unassigned=1`, `Active=2`, `Expired=3`, `Disabled=4`, `Blocked=5`, `Replaced=6`, `Revoked=7` |
| `SubscriptionAgreementStatus` | number, plus `agreementStatusName` | `Open=1`, `Suspended=2`, `Terminated=3` |
| `PlanAssignmentMode` | number on plan write | `Both=1`, `DigitalOnly=2`, `PhysicalOnly=3` |
| `CardAssignmentType` | number when present | `Unassigned=1`, `Digital=2`, `Physical=3`. Null means historical unknown. The card DTO omits `assignmentType` when null. |
| `SubscriptionCardScanReason` | **number**, plus `reasonName` | `Ok=1`, `InvalidCard=2`, `WrongMerchant=3`, `Disabled=4`, `NotActivated=5`, `Expired=6`, `AlreadyRedeemedToday=7`, `NotStarted=8`, `Blocked=9`, `Suspended=10`, `Terminated=11`, `Replaced=12`, `SelectionRequired=13` |
| `SubscriptionPaymentKind` | number | `PaymentConfirmation=1`, `CardActivation=2`, `Renewal=3` |
| `PeriodOfferGrantReason` | number | `PeriodStarted=1`, `PublishedToCurrent=2` |
| `RedemptionChannel` | number | `Digital=1`, `Card=2` |
| `BenefitPeriod` | number | `Day=1` |
| `BusinessCategory` | number | `1` through `7` |

`DaysOfWeek` is an integer bitmask from 1 to 127. Bit 0 (value 1) is Sunday, then Monday=2, Tuesday=4, Wednesday=8, Thursday=16, Friday=32, Saturday=64. All week = 127. The operating zone is `Africa/Cairo`. An empty eligible-branch list means every branch of the merchant.

## Validation and rejection text

Benefit and offer writes reject with `400 { "message" }` using these exact strings:

| Rule | Message |
| --- | --- |
| Names | `اسم الميزة بالعربي والإنجليزي مطلوب.` / `اسم الميزة أطول من 150 حرف.` |
| Description | `وصف الميزة أطول من 1000 حرف.` |
| Type | `نوع الميزة غير صحيح.` / `نوع حد الاستخدام غير صحيح.` |
| Percentage | `خصم النسبة لازم يكون أكبر من صفر وحتى 100، والمبلغ الثابت فاضي.` |
| Fixed amount | `الخصم الثابت لازم يكون أكبر من صفر، والنسبة فاضية.` |
| Free quantity | `الكمية المجانية مش بتاخد نسبة ولا مبلغ ثابت.` |
| Special price | `السعر الخاص لازم يكون أكبر من صفر، من غير نسبة أو خصم ثابت.` |
| Money scale | `النسبة والمبلغ يدعموا منزلتين عشريتين.` |
| Days | `أيام الأسبوع لازم تكون قناعًا من 1 إلى 127.` |
| Dates | `تاريخ نهاية الإتاحة لازم يكون بعد تاريخ البداية أو مساويًا له.` |
| Time window | `نافذة الوقت لازم يكون لها بداية ونهاية مختلفتين.` |
| Branches | `الفروع المختارة لازم تكون فروعًا نشطة لنفس التاجر ومن غير تكرار.` |
| Unlimited | `الاستخدام المفتوح مش بياخد حد.` |
| Limited | `حد الاستخدام لازم يكون رقم صحيح أكبر من صفر.` |
| Sort | `ترتيب العرض لازم يكون من 1 إلى 10000 ومن غير تكرار.` |
| Active catalog | `الباقة لازم تحتوي على ميزة نشطة واحدة على الأقل.` / `لا يمكن إيقاف آخر ميزة نشطة في باقة متاحة للبيع.` / `لا يمكن إتاحة الباقة للبيع من غير ميزة نشطة.` |
| Plan missing | `Subscription plan not found.` |
| Plan inactive | `This subscription plan is not active.` |

A plan can be sold when it has an active guaranteed benefit or a positive eligible dynamic-offer count. Empty sellable content returns `لا يمكن بيع باقة بدون ميزة مضمونة أو عرض مؤهل.`

Allocation and lifecycle messages the UI should surface:

| Situation | Message |
| --- | --- |
| No unassigned stock | `لا توجد كروت متاحة لهذه الباقة.` |
| Code cannot be allocated | `الكارت غير صالح للتخصيص.` |
| Printed card is for another plan | `الكارت مش تابع للباقة المطلوبة.` |
| Plan forbids digital | `الباقة لا تسمح بالتخصيص الرقمي.` |
| Plan forbids physical | `الباقة لا تسمح بالتخصيص الفعلي.` |
| Plan required | `الباقة مطلوبة.` |
| Renew before the paid period ends | `التجديد متاح بعد انتهاء الفترة المدفوعة.` |
| Overlapping paid period | `لا يمكن إنشاء فترة متداخلة مع فترة مدفوعة.` |
| Future period payment | `لا يمكن دفع فترة اشتراك مستقبلية.` |
| Reassign a sold card | `إعادة التخصيص متاحة للكروت غير المباعة فقط.` |
| Plan belongs to another merchant | `الباقة لا تتبع نفس التاجر.` |
| Not active / not started | `الاشتراك مش شغال.` / `الاشتراك لسه ما بدأش.` |
| Expired | `الاشتراك خلص.` |
| Blocked / replaced / revoked card | `الكارت موقف.` / `الكارت اتبدل.` / `الكارت اتلغى نهائيًا.` |
| Suspended / terminated agreement | `الاشتراك معلق.` / `الاشتراك اتلغى نهائيًا.` |
| Reason missing | `السبب مطلوب.` |
| Payment idempotency clash | `مفتاح الدفع مستخدم لعملية مختلفة.` |
| Redemption idempotency clash | `مفتاح الاستفادة مستخدم لعملية مختلفة.` |
| Key used by a cancelled redemption | `مفتاح الاستفادة مستخدم لعملية اتلغت ومش ممكن يتنفذ تاني.` |
| Bad idempotency key | `Idempotency key must be 8 to 80 characters without spaces.` |
| Both a benefit and an offer | `اختر ميزة مضمونة أو عرضًا واحدًا فقط.` |
| Offer version omitted | `حدد العرض والنسخة الظاهرة.` |
| Cashier branch not owned by the merchant | `الفرع غير تابع للتاجر.` |
| Limit consumed | `تم استهلاك الحد المتاح لهذه الميزة.` |
| Shared pool consumed | `تم استهلاك الحد المشترك لهذه المجموعة.` |
| Offer version changed | `OfferVersionChanged` |
| Offer stopped | `العرض متوقف وغير متاح لاستفادات جديدة.` |
| Offer not eligible | `العرض غير متاح لهذه العضوية.` |
| Cashier must choose | `اختر الميزة المطلوبة.` |
| Recorded | `تم تسجيل الاستفادة بنجاح.` |

Redeem `400` responses that match a known availability reason also include `reason` set to the `BenefitRejectionReason` name (for example `"BranchNotAllowed"`).

## Pagination

List endpoints that page use `{ "page", "pageSize", "total", "items" }`.

| Route | Default page | Default pageSize |
| --- | --- | --- |
| `GET /api/subscription-offers` | 1 | 50 |
| `GET /api/subscription-cards/inventory/cards` | 1 | 50 |
| `GET /api/cashier/operations` | 1 | 20 |

`GET /api/cashier/summary` accepts only `merchantId`, `branchId`, `dateFrom`, and `dateTo`. Any other query key is `400`.

## Idempotency

Keys are 8–80 characters with no whitespace, after trim. Send the key in the body field `idempotencyKey` or, when that field is empty, in the header `Idempotency-Key`.

Required on card generation, batch create, activation, payment confirmation, renewal, and redemption. Replaying the same key and the same operation returns the stored result. Redemption results include `replayed: true` on a replay. The same key with a different payload is `409`.

Generate a new key per user action. Do not reuse a key across activate, renew, and redeem.

## Authentication and cashier branch assignment

| Method | Path | Roles |
| --- | --- | --- |
| POST | `/api/Auth/register` | anonymous |
| POST | `/api/Auth/login` | anonymous |
| POST | `/api/Auth/change-password` | any authenticated |
| GET | `/api/Auth/me` | any authenticated |
| GET | `/api/Auth/phone-review` | `Admin` |
| GET | `/api/Auth/admin-only` | `Admin` |
| GET | `/api/Auth/merchant-only` | `Merchant` |
| GET | `/api/Auth/user-only` | `User` |

Login body: `emailOrPhone`, `password`. Success:

```json
{
  "succeeded": true,
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.example.signature",
  "expiresAt": "2026-12-16T09:00:00Z",
  "userId": "8f3c1a20-6b14-4d2e-9c11-0a7b6e5d4c31",
  "email": "cashier.nour@example.com",
  "phoneNumber": "01055551234",
  "fullName": "Nour Adel",
  "roles": ["Cashier"],
  "errors": []
}
```

Failed login is `400` with `succeeded: false` and `errors`. There is no refresh-token route in this export.

Cashier accounts are managed by subscription managers (`Admin`, `Merchant`):

| Method | Path | Body |
| --- | --- | --- |
| POST | `/api/cashiers` | `CreateCashierRequest`: `fullName`, `phoneNumber`, `email`, `branchIds`, `merchantId` |
| GET | `/api/cashiers` | query filters as implemented by the list action |
| GET | `/api/cashiers/{id}` | |
| PUT | `/api/cashiers/{id}` | `fullName`, `phoneNumber`, `merchantId` |
| PUT | `/api/cashiers/{id}/branches` | `branchIds`, `merchantId` |
| GET | `/api/cashiers/{id}/operations` | |
| POST | `/api/cashiers/{id}/disable` | |
| POST | `/api/cashiers/{id}/enable` | |
| POST | `/api/cashiers/{id}/reset-password` | |

Every id in `branchIds` must be a branch of that merchant. A foreign id returns `400` with `الفرع غير تابع للتاجر.` The cashier session does not fall back to all merchant branches. Cashier screens call `/api/cashier/*` with role `Cashier` only:

| Method | Path | Query |
| --- | --- | --- |
| GET | `/api/cashier/summary` | `merchantId`, `branchId`, `dateFrom`, `dateTo` |
| GET | `/api/cashier/customers` | `phone` |
| GET | `/api/cashier/plans` | |
| GET | `/api/cashier/operations` | `from`, `to`, `branchId`, `operationType`, `page`, `pageSize` |

`Admin` and `Merchant` are not authorized on `/api/cashier/*`. They use the operator routes under `/api/subscription-cards` and `/api/user-subscriptions`.

## Card allocation and inventory

A physical card and a digital card are the same card. `assignment` `"Digital"` (any casing) takes the next unassigned card from stock. Any other assignment is a scan of an already printed code. After allocation, `cardNumber` and `qrCode` stay the ones printed on that card. Do not generate a second QR.

| Method | Path | Roles | Notes |
| --- | --- | --- | --- |
| POST | `/api/subscription-cards/batches` | managers | `planId`, `count`, `merchantId`, `idempotencyKey` |
| POST | `/api/subscription-card-batches` | managers | `subscriptionPlanId`, `quantity`, `merchantId`, `idempotencyKey` |
| GET | `/api/subscription-card-batches` | managers | |
| GET | `/api/subscription-card-batches/catalog` | managers | |
| GET | `/api/subscription-card-batches/{id}` | managers | |
| GET | `/api/subscription-card-batches/{id}/cards` | managers | |
| GET | `/api/subscription-card-batches/{id}/export` | managers | file for print |
| GET | `/api/subscription-cards` | managers | no QR |
| GET | `/api/subscription-cards/catalog` | managers | |
| GET | `/api/subscription-cards/inventory` | operators | query `merchantId`, `planId`, `batchId`, `stockStatus` = `InStock`, `LowStock`, or `OutOfStock` |
| GET | `/api/subscription-cards/inventory/cards` | operators | query `merchantId`, `planId`, `batchId`, `status` (card status int), `assignmentType` (int), `page`, `pageSize`. No QR |
| GET | `/api/subscription-cards/code/{cardNumber}` | operators | no QR |
| GET | `/api/subscription-cards/me` | `User` | QR only when the card is Active or Expired |
| GET | `/api/subscription-cards/batches/{batchId}/export` | managers | |
| GET | `/api/subscription-cards/{cardId}/export` | managers | |
| POST | `/api/subscription-cards/export` | managers | `cardIds`, `batchId`, `format` |
| POST | `/api/subscription-cards/{id}/block` | managers | |
| POST | `/api/subscription-cards/{id}/unblock` | managers | |
| POST | `/api/subscription-cards/{id}/reassign` | managers | unassigned cards only. Body `planId`, `merchantId` |
| POST | `/api/subscription-cards/{id}/replace` | managers | `newCardCode`, `reason`, `merchantId`, `assignment` |

Export files include `qrCode` because they are the print source. JSON lists for managers and operators omit it. `qrCode` is a 32-character hex payload, not an image URL. `cardNumber` looks like `K7NP-24HX`.

Card flags are authoritative: `canActivate`, `canRenew`, `canRedeem`, `canUnblock`, `canReplace`. Do not default a missing flag to true. `canRenew` is true only after the paid period has ended.

Inventory example, fictional:

```json
{
  "page": 1,
  "pageSize": 50,
  "total": 1,
  "items": [
    {
      "id": 4401,
      "batchId": 90,
      "cardNumber": "K7NP-24HX",
      "planId": 15,
      "planNameAr": "باقة القهوة",
      "planNameEn": "Coffee Plan",
      "merchantId": 4,
      "status": 1,
      "statusName": "Unassigned",
      "assignmentTypeName": "Unassigned",
      "canActivate": true,
      "canRenew": false,
      "canRedeem": false,
      "canUnblock": false,
      "canReplace": false
    }
  ]
}
```

`qrCode` is absent on that payload.

## Activation, confirmation, and renewal

Pending payment does not allocate a card and does not return a new QR.

| Method | Path | Roles | Body |
| --- | --- | --- | --- |
| POST | `/api/user-subscriptions/subscribe/{planId}` | `User` | creates `PendingPayment` |
| GET | `/api/user-subscriptions/merchant/pending` | operators | |
| POST | `/api/user-subscriptions/{id}/confirm` | operators | `ConfirmSubscriptionRequest` |
| POST | `/api/subscription-cards/activate` | operators | `ActivateSubscriptionCardRequest` |
| POST | `/api/user-subscriptions/{id}/renew` | operators | `RenewSubscriptionRequest` |
| POST | `/api/user-subscriptions/me/{id}/cancel` | `User` | |
| POST | `/api/user-subscriptions/{id}/cancel` | operators | |
| POST | `/api/user-subscriptions/{id}/suspend` | managers | reason |
| POST | `/api/user-subscriptions/{id}/resume` | managers | `reason`, `unblockCard`, `merchantId` |
| POST | `/api/user-subscriptions/{id}/terminate` | managers | reason |

`ConfirmSubscriptionRequest`: `branchId`, `merchantId`, `cardCode`, `assignment`, `idempotencyKey`.

`ActivateSubscriptionCardRequest`: `code`, `assignment`, `subscriptionPlanId`, `idempotencyKey`, `fullName`, `phoneNumber`, `email`, `branchId`, `merchantId`.

`RenewSubscriptionRequest`: `idempotencyKey`, `branchId`, `merchantId`.

Renewal before the paid period ends returns `400` `التجديد متاح بعد انتهاء الفترة المدفوعة.` A second paid period that overlaps returns `لا يمكن إنشاء فترة متداخلة مع فترة مدفوعة.`

Activate example:

```json
{
  "code": "",
  "assignment": "Digital",
  "subscriptionPlanId": 15,
  "idempotencyKey": "act-7f3a9c2e-1044",
  "fullName": "Lina Hassan",
  "phoneNumber": "01044449876",
  "email": "lina.hassan@example.com",
  "branchId": 22,
  "merchantId": 4
}
```

```json
{
  "card": {
    "id": 4402,
    "cardNumber": "Q8MW-61TD",
    "qrCode": "a1b2c3d4e5f6789012345678abcdef01",
    "planId": 15,
    "status": 2,
    "statusName": "Active",
    "assignmentType": 2,
    "assignmentTypeName": "Digital",
    "userSubscriptionId": 880,
    "canActivate": false,
    "canRenew": false,
    "canRedeem": true
  },
  "accountCreated": true,
  "temporaryPassword": "Tmp-example-4821"
}
```

`qrCode` is present on the activation result for the card that was just allocated. `temporaryPassword` is returned only when `accountCreated` is true. Show it once.

Physical activation sends the printed code and `assignment` other than `"Digital"`:

```json
{
  "code": "K7NP-24HX",
  "assignment": "Physical",
  "subscriptionPlanId": 15,
  "idempotencyKey": "act-physical-91c0aa17",
  "fullName": "Lina Hassan",
  "phoneNumber": "01044449876",
  "email": "lina.hassan@example.com",
  "branchId": 22,
  "merchantId": 4
}
```

Renewal example, only after `canRenew` is true:

```json
{
  "idempotencyKey": "renew-880-20261215",
  "branchId": 22,
  "merchantId": 4
}
```

Early renewal example response:

```json
{ "message": "التجديد متاح بعد انتهاء الفترة المدفوعة." }
```

## Scan and redemption

`POST /api/subscription-cards/scan` is a read. It does not record a redemption.

Body: `code`, `branchId`, `merchantId`. Roles: operators.

`reason` is the numeric `SubscriptionCardScanReason`. `reasonName` is the name. `allowed: false` with `reason: 13` (`SelectionRequired`) means the cashier must pick one benefit or one offer and then call redeem. Do not treat scan as success-and-done.

```json
{
  "code": "Q8MW-61TD",
  "branchId": 22,
  "merchantId": 4
}
```

```json
{
  "allowed": false,
  "reason": 13,
  "reasonName": "SelectionRequired",
  "message": "اختر الميزة المطلوبة.",
  "customerName": "Lina Hassan",
  "requireCardholderPresence": true,
  "cardNumber": "Q8MW-61TD",
  "endsAt": "2027-01-14T21:59:59Z",
  "benefits": [
    {
      "periodBenefitId": 501,
      "sourceType": "Guaranteed",
      "identifier": "benefit:501",
      "nameAr": "خصم القهوة",
      "nameEn": "Coffee discount",
      "benefitType": "PercentageDiscount",
      "percentage": 20,
      "usageLimitType": "Daily",
      "usageLimit": 1,
      "usedCount": 0,
      "remainingCount": 1,
      "isUnlimited": false,
      "eligibleBranchIds": [],
      "canRedeem": true,
      "sharedUsage": []
    }
  ],
  "dynamicOffers": [
    {
      "periodBenefitId": 770,
      "sourceType": "DynamicOffer",
      "identifier": "offer:33:v9",
      "nameAr": "عرض المساء",
      "nameEn": "Evening offer",
      "benefitType": "SpecialPrice",
      "specialPrice": 35.00,
      "usageLimitType": "Weekly",
      "usageLimit": 2,
      "usedCount": 0,
      "remainingCount": 2,
      "canRedeem": true,
      "sharedUsage": []
    }
  ]
}
```

`percentage`, `fixedAmount`, and `specialPrice` are `[JsonIgnore]` on `BenefitAvailabilityDto` when null. The scan example above shows them only to name the fields; if the serializer omits nulls, a percentage benefit will not include `specialPrice`. `offerId` and `offerVersionId` on that DTO are also ignored. The cashier still must send `offerId` and `expectedOfferVersionId` on redeem; take those ids from the offer payload the details/scan offer object exposes (the dynamic-offer row used by redeem is selected by `offerId`, not by guessing).

Explicit redeem is `POST /api/subscription-cards/redeem` (operators).

`ConfirmBenefitRedemptionRequest`:

| Field | Rule |
| --- | --- |
| `code` | card number |
| `periodBenefitId` | guaranteed benefit. Do not also send an offer |
| `offerId` | dynamic offer |
| `expectedOfferVersionId` | required with `offerId`. The version the cashier saw |
| `branchId` | required |
| `merchantId` | operator merchant scope |
| `idempotencyKey` | required, 8–80, no spaces |

Exactly one source. Both `periodBenefitId` and `offerId` returns `اختر ميزة مضمونة أو عرضًا واحدًا فقط.`

Guaranteed redeem:

```json
{
  "code": "Q8MW-61TD",
  "periodBenefitId": 501,
  "offerId": null,
  "expectedOfferVersionId": null,
  "branchId": 22,
  "merchantId": 4,
  "idempotencyKey": "redeem-501-20261215-a"
}
```

Offer redeem:

```json
{
  "code": "Q8MW-61TD",
  "periodBenefitId": 0,
  "offerId": 33,
  "expectedOfferVersionId": 9,
  "branchId": 22,
  "merchantId": 4,
  "idempotencyKey": "redeem-offer-33-v9-a"
}
```

Success:

```json
{
  "redemptionId": 9901,
  "periodBenefitId": 501,
  "offerId": null,
  "offerVersionId": null,
  "replayed": false,
  "remainingCount": 0,
  "message": "تم تسجيل الاستفادة بنجاح.",
  "benefitNameAr": "خصم القهوة",
  "customerName": "Lina Hassan",
  "cardNumber": "Q8MW-61TD",
  "endsAt": "2027-01-14T21:59:59Z"
}
```

Same key and same payload returns the same body with `replayed: true`. A different payload with that key:

```json
{ "message": "مفتاح الاستفادة مستخدم لعملية مختلفة." }
```

Branch closed to the benefit:

```json
{
  "message": "الفرع غير مسموح لهذه الميزة.",
  "reason": "BranchNotAllowed"
}
```

Use the `message` from the server. The `reason` name is the stable switch for UI state.

Legacy `POST /api/user-subscriptions/{id}/redeem` still exists for operators. Body `RedeemSubscriptionRequest`: `branchId`, `merchantId`, `periodBenefitId`, `offerId`, `expectedOfferVersionId`, `idempotencyKey`. Prefer `/api/subscription-cards/redeem` for the cashier card flow. Cancelling a redemption is `POST /api/user-subscriptions/redemptions/{redemptionId}/cancel` (managers). Same-day only; later attempts return `إلغاء الاستلام متاح في نفس اليوم بس.`

## Guaranteed benefits and dynamic offers

Plan reads:

| Method | Path | Who |
| --- | --- | --- |
| GET | `/api/subscription-plans/merchant/{merchantId}` | anonymous catalog |
| GET | `/api/subscription-plans/{id}` | anonymous if the plan is active. Inactive plans are visible to the owner; others get `404` |
| GET | `/api/subscription-plans/me` | `Merchant` |
| GET | `/api/subscription-plans/manage` | managers |
| POST | `/api/subscription-plans` | managers |
| PUT | `/api/subscription-plans/{id}` | managers |
| DELETE | `/api/subscription-plans/{id}` | `Merchant` only |

`UpsertSubscriptionPlanRequest` still accepts the legacy single-benefit fields (`benefitNameAr`, `benefitNameEn`, `redemptionsPerPeriod`) and the current fields: `durationDays`, `price`, `requireCardholderPresence`, `assignmentMode` (`1` Both, `2` DigitalOnly, `3` PhysicalOnly), `lowStockThreshold`, `merchantId`, and `benefits`.

Benefit routes, all managers:

| Method | Path |
| --- | --- |
| GET | `/api/subscription-plans/{id}/benefits` |
| POST | `/api/subscription-plans/{id}/benefits` |
| PUT | `/api/subscription-plans/{id}/benefits/{benefitId}` |
| PUT | `/api/subscription-plans/{id}/benefits/order` |
| POST | `/api/subscription-plans/{id}/benefits/{benefitId}/activate` |
| POST | `/api/subscription-plans/{id}/benefits/{benefitId}/deactivate` |

`SubscriptionPlanBenefitWriteRequest` example. Enums are strings. `daysOfWeek` 62 is Monday–Friday.

```json
{
  "nameAr": "خصم القهوة",
  "nameEn": "Coffee discount",
  "descriptionAr": "خصم على مشروبات القهوة",
  "descriptionEn": "Discount on coffee drinks",
  "benefitType": "PercentageDiscount",
  "percentage": 20,
  "fixedAmount": null,
  "specialPrice": null,
  "availableFrom": "2026-12-15",
  "availableUntil": "2027-03-15",
  "daysOfWeek": 62,
  "startTime": "08:00:00",
  "endTime": "18:00:00",
  "eligibleBranchIds": [22, 23],
  "usageLimitType": "Daily",
  "usageLimit": 1,
  "sortOrder": 1,
  "isActive": true
}
```

Special price sends `benefitType: "SpecialPrice"`, `specialPrice`, and null percentage and fixed amount. Unlimited sends `usageLimitType: "Unlimited"` and no `usageLimit`.

Reorder body:

```json
{ "benefits": [ { "id": 12, "sortOrder": 1 }, { "id": 13, "sortOrder": 2 } ] }
```

Offers, all subscription managers, under `/api/subscription-offers`:

| Method | Path | Body |
| --- | --- | --- |
| POST | `/api/subscription-offers` | `CreateOfferRequest` |
| PUT | `/api/subscription-offers/{id}` | offer terms |
| GET | `/api/subscription-offers/{id}` | |
| GET | `/api/subscription-offers` | query `merchantId`, `subscriptionPlanId`, `offerStatus`, `offerAudience`, `benefitType`, `usageLimitType`, `branchId`, `page`, `pageSize` |
| POST | `/api/subscription-offers/{id}/publish` | |
| POST | `/api/subscription-offers/{id}/versions` | new draft version |
| GET | `/api/subscription-offers/{id}/versions` | |
| PUT | `/api/subscription-offers/{id}/availability` | dates, `daysOfWeek`, times, `branchIds` |
| PUT | `/api/subscription-offers/{id}/limits` | `usageLimitType`, `usageLimit` |
| POST | `/api/subscription-offers/{id}/stop` | |
| POST | `/api/subscription-offers/{id}/reactivate` | |
| PUT | `/api/subscription-offers/{id}/audience` | `audience` |
| PUT | `/api/subscription-offers/{id}/plans` | `appliesToAllPlans`, `planIds` |

Create example:

```json
{
  "merchantId": 4,
  "audience": "FuturePeriodsOnly",
  "appliesToAllPlans": false,
  "planIds": [15],
  "nameAr": "عرض المساء",
  "nameEn": "Evening offer",
  "descriptionAr": "سعر خاص بعد الخامسة",
  "descriptionEn": "Special price after 17:00",
  "termsAr": "ساري داخل فرعين",
  "termsEn": "Valid at two branches",
  "benefitType": "SpecialPrice",
  "percentage": null,
  "fixedAmount": null,
  "specialPrice": 35,
  "usageLimitType": "Weekly",
  "usageLimit": 2,
  "availableFrom": "2026-12-15",
  "availableUntil": null,
  "daysOfWeek": 127,
  "startTime": "17:00:00",
  "endTime": "22:00:00",
  "branchIds": [22, 23]
}
```

List page:

```json
{
  "page": 1,
  "pageSize": 50,
  "total": 1,
  "items": [
    {
      "id": 33,
      "merchantId": 4,
      "status": "Published",
      "audience": "CurrentAndFuture",
      "audienceEffectiveAt": "2026-12-15T08:00:00Z",
      "appliesToAllPlans": false,
      "planIds": [15],
      "createdAt": "2026-12-01T08:00:00Z",
      "updatedAt": "2026-12-15T08:00:00Z",
      "currentVersion": { "id": 9 },
      "draftVersion": null
    }
  ]
}
```

`CurrentAndFuture` can grant the offer onto an already paid period (`PublishedToCurrent`). `FuturePeriodsOnly` applies when a later period starts (`PeriodStarted`). Publishing an offer does not by itself redeem it. The cashier still scans, selects, and confirms.

`sourceType` on availability is `"Guaranteed"` or `"DynamicOffer"`.

## Shared usage

Completed read shape, already on each item in `benefits` and `dynamicOffers`:

```json
"sharedUsage": [
  {
    "groupId": 3,
    "periodGroupId": 18,
    "nameAr": "حد المشروبات",
    "nameEn": "Drinks cap",
    "usageLimitType": "Daily",
    "usageLimit": 1,
    "usedCount": 1,
    "remainingCount": 0,
    "windowIndex": 0,
    "windowStart": "2026-12-15",
    "windowEnd": "2026-12-16"
  }
]
```

When this array says the shared remaining count is 0, redeem fails with `reason: "SharedUsageLimitReached"`. An empty array means the benefit is not in a shared pool.

Not a contract: creating, editing, activating, or listing pools. Those routes are in the working tree as `/api/subscription-usage-pools` and are not in the exported OpenAPI because that tree does not compile and has not passed regression. Leave them unwired.

## Customer membership and QR

| Method | Path | Roles |
| --- | --- | --- |
| GET | `/api/user-subscriptions/me` | `User` |
| GET | `/api/user-subscriptions/me/{id}` | `User` |
| GET | `/api/user-subscriptions/me/{id}/details` | `User` |
| GET | `/api/subscription-cards/me` | `User` |
| GET | `/api/user-subscriptions/{id}/details` | operators |
| GET | `/api/user-subscriptions/{id}/benefits` | operators |
| GET | `/api/user-subscriptions/merchant/{id}` | managers |
| GET | `/api/admin/subscriptions` | managers |
| GET | `/api/admin/subscriptions/{id}` | managers |
| GET | `/api/admin/subscriptions/payments` | managers |
| GET | `/api/admin/subscriptions/redemptions` | managers |
| GET | `/api/admin/subscriptions/audits` | managers |
| GET | `/api/admin/subscriptions/customers` | managers |

Customer details include `benefits`, `guaranteedBenefits`, `dynamicOffers`, `currentPeriod`, and `futurePaidPeriods`.

`GET /api/subscription-cards/me` is the only customer QR source. The payload includes `qrCode` for cards in status Active (`2`) or Expired (`3`) that belong to the caller. Pending payment has no card QR. Do not synthesize a QR from the subscription id. Render the hex string the server returns.

```json
[
  {
    "id": 4402,
    "cardNumber": "Q8MW-61TD",
    "qrCode": "a1b2c3d4e5f6789012345678abcdef01",
    "planId": 15,
    "planNameAr": "باقة القهوة",
    "planNameEn": "Coffee Plan",
    "merchantId": 4,
    "userSubscriptionId": 880,
    "status": 2,
    "statusName": "Active",
    "agreementStatus": 1,
    "agreementStatusName": "Open",
    "canRenew": false,
    "canRedeem": true,
    "startsAt": "2026-12-15T08:00:00Z",
    "endsAt": "2027-01-14T21:59:59Z"
  }
]
```

A suspended agreement stays `status: 2` (Active) and sets `agreementStatus: 2` (`Suspended`). There is no subscription status named Suspended.

## Reports

Managers. All under `/api/admin/reports`:

`GET dashboard`, `cards`, `subscriptions`, `redemptions`, `operations`, `benefit-usage`, `redemption-history`, `payments`, `integrations`.

Query names are on the exported operations. These routes exist and returned from the tested host's Swagger document.

## Cities, branches, merchants

Kept here because cashier assignment and benefit branches depend on them.

| Method | Path | Roles |
| --- | --- | --- |
| GET | `/api/Cities` | authenticated catalog (no extra role attribute) |
| GET | `/api/Cities/{id}` | same |
| POST, PUT, DELETE | `/api/Cities` and `/api/Cities/{id}` | `Admin` |
| GET | `/api/Branches/nearby` | open |
| GET | `/api/Branches/merchant/{merchantProfileId}` | open |
| GET | `/api/Branches/{id}` | open |
| GET | `/api/Branches/me` | `Merchant` |
| POST, PUT, DELETE | `/api/Branches` | `Merchant` |
| GET | `/api/Merchants` | open |
| GET | `/api/Merchants/categories` | open |
| GET | `/api/Merchants/{id}` | open |
| GET | `/api/Merchants/me` | `Merchant` |
| POST, PUT | `/api/Merchants/profile` | `Merchant` |

Branch write body is `UpsertBranchRequest` (`branchNameEn`, `branchNameAr`, country, governorate, `cityId`, address, `latitude`, `longitude`, `phone`, `isActive`). Merchant profile uses `UpsertMerchantProfileRequest`. `category` is `BusinessCategory` 1–7.

## What the stale OpenAPI got wrong

`docs/loya-subscription.openapi.json` must not be used for new work. Against the tested backend it is wrong in these ways:

- Activate has no `idempotencyKey`, no `assignment`, and no `subscriptionPlanId`, and it forbids extra properties. The live request has all three.
- Redeem is only `POST /user-subscriptions/{id}/redeem` with `branchId` and `merchantId`. The live cashier confirm is `POST /api/subscription-cards/redeem` and requires one benefit or one offer version.
- Scan is not a redemption. `reason: 13` means choose, then confirm.
- Benefit types stop before `SpecialPrice`. The live enum includes it as `"SpecialPrice"`.
- Renewal is not allowed before the paid period ends.
- Subscription status has `PendingPayment=1` and `Cancelled=4`. It does not have a `notStarted` or `Suspended` status value.
- Plan benefits, offers, inventory, reassign, and `/api/admin/reports` exist. The stale file does not describe them.
- Customer QR is the `qrCode` string on `GET /api/subscription-cards/me` for Active or Expired cards only.

## Regression note

`dotnet test Loya.Tests\Loya.Tests.csproj` from the backend solution completed with 181 passed, 0 failed, 0 skipped. The OpenAPI file was generated from that build's assemblies. The generator did not start the site against Production and did not use `LoyaDb`.

Source saved after that build, including shared-usage pool routes, is not part of this contract until that tree compiles and its regression run is green. Re-export `loya-backend.openapi.json` at that point before wiring those routes.

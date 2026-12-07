# Cashier API (Bubble Hope "Morning Club")

Spec for the endpoints the dashboard's Cashier page (`/cashier`) calls. Until they exist, the dashboard runs on a
localStorage mock. To switch to the real API, set `cashierMock: false` in `src/environments/environment.ts` and
`environment.prod.ts`, and delete `cashierMockLogin` there. Nothing else changes in the frontend.

## Conventions

- Base path: `/api/Cashier` (same host and JWT as the other controllers).
- Auth: the cashier is **independent from the dashboard accounts** (`/api/Auth`). It signs in with
  `POST /api/Cashier/login` and sends `Authorization: Bearer <cashier jwt>` on every other `/api/Cashier/*` call.
  Do not accept dashboard (admin/merchant) tokens here, and do not accept cashier tokens on other controllers.
  Missing, invalid or expired token returns `401`, and the frontend then sends the user back to `/cashier/login`.
- JSON in camelCase. Send `Content-Type: application/json`.
- Dates are `yyyy-MM-dd` (a Cairo calendar day). Instants are ISO-8601 UTC with a `Z` suffix, e.g. `2026-12-06T07:42:10Z`.
- The frontend also accepts the existing `{ data | result | value | items }` wrapper on success bodies.
- Every error body is `{ "code": string, "message": string, ...extra }`. `message` is Arabic and shown to the cashier as-is.

## Rules (enforced on the server, never only in the UI)

| Rule | Detail |
| --- | --- |
| Time zone | All "today" and "expired" decisions use `Africa/Cairo` (on Windows hosts `Egypt Standard Time`). |
| Validity | `expiryDate = purchaseDate + 30 days`. The card still works on `expiryDate` itself and is expired from the next Cairo day. |
| Purchase date | Set by the server to today (Cairo) when the member is registered. |
| One breakfast a day | At most one redemption per `cardId` per Cairo day, across all branches. |
| Concurrency | Two branches can scan the same card at the same moment. Back the rule with a unique constraint on `(cardId, businessDate)` and treat a violation as `ALREADY_USED_TODAY`, returning the winning row. |
| Card id | `^BH\d{4,6}$`, trimmed and upper-cased by the server (`bh0001` becomes `BH0001`). |
| Mobile | After removing spaces, dashes and parentheses: `^\+?\d{8,15}$`. |
| Name | 2 to 120 characters after trim. |
| Branch ids | Whitelist: `hadayek-ahram` (حدائق الأهرام), `fill-up` (فيول اب), `zewail` (زويل). Anything else is `400 VALIDATION_ERROR`. |

## Models

```jsonc
// Member
{
  "cardId": "BH0001",
  "name": "أحمد محمد",
  "mobile": "01012345678",
  "purchaseDate": "2026-12-06",
  "expiryDate": "2027-01-05",
  "isExpired": false          // computed by the server: today (Cairo) > expiryDate
}

// Redemption
{
  "id": 41,
  "cardId": "BH0001",
  "customerName": "أحمد محمد",   // snapshot, so the row survives a member delete
  "branch": "fill-up",
  "redeemedAt": "2026-12-06T07:42:10Z"
}
```

## Endpoints

### `POST /api/Cashier/login`

Anonymous. Signs a cashier in. How cashier accounts are created (seeded, or managed by an admin) is up to the backend;
the frontend has no registration screen for them.

```json
{ "username": "cashier", "password": "••••••••" }
```

`200`:

```json
{ "token": "<jwt>", "name": "كاشير Bubble Hope" }
```

`name` is shown in the cashier header. Suggested token lifetime: one shift, e.g. 12 hours.

| Status | `code` | When |
| --- | --- | --- |
| 401 | `INVALID_CREDENTIALS` | Wrong username or password (`message`: `اسم المستخدم أو كلمة المرور غلط.`) |

### `GET /api/Cashier/members`

All members, newest first.

`200` returns `Member[]`.

### `POST /api/Cashier/members`

Registers a customer and links the card. The server sets `purchaseDate` and `expiryDate`.

```json
{ "cardId": "BH0012", "name": "أحمد محمد", "mobile": "01012345678" }
```

`200` returns the created `Member`.

| Status | `code` | When |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR` | Card id, name or mobile fails the rules above |
| 409 | `CARD_ALREADY_EXISTS` | `cardId` is already registered |

### `PUT /api/Cashier/members/{cardId}`

Edits name and mobile only. The card id, purchase date and expiry never change.

```json
{ "name": "أحمد محمد علي", "mobile": "01099998888" }
```

`200` returns the updated `Member`.

| Status | `code` | When |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR` | Name or mobile fails the rules |
| 404 | `MEMBER_NOT_FOUND` | No such card |

### `DELETE /api/Cashier/members/{cardId}`

Deletes the member. Past redemptions stay (they keep `customerName`).

`204` with no body, or `404 MEMBER_NOT_FOUND`.

### `GET /api/Cashier/redemptions/today`

Redemptions whose Cairo business day is today, newest first.

`200` returns `Redemption[]`.

### `POST /api/Cashier/redeem`

Records one breakfast for a card at a branch.

```json
{ "cardId": "BH0012", "branch": "fill-up" }
```

**Success `200`**, the breakfast was recorded:

```json
{
  "cardId": "BH0012",
  "customerName": "أحمد محمد",
  "branch": "fill-up",
  "redeemedAt": "2026-12-06T07:42:10Z",
  "expiryDate": "2027-01-05"
}
```

**Rejections.** The card is valid input but a rule refuses it. Nothing is recorded. The body always has `code`,
`message` and `cardId`.

| Status | `code` | When | Extra fields |
| --- | --- | --- | --- |
| 404 | `NOT_REGISTERED` | No member with this card id | none |
| 422 | `EXPIRED` | Today (Cairo) is after `expiryDate` | `customerName`, `expiryDate` |
| 409 | `ALREADY_USED_TODAY` | A redemption for this card already exists for today (Cairo) | `customerName`, `expiryDate`, `previousUse` |

Check order: `NOT_REGISTERED`, then `EXPIRED`, then `ALREADY_USED_TODAY`.

```json
// 404
{
  "code": "NOT_REGISTERED",
  "message": "الكارت ده مش مسجّل.",
  "cardId": "BH0099"
}

// 422
{
  "code": "EXPIRED",
  "message": "الكارت منتهي.",
  "cardId": "BH0012",
  "customerName": "أحمد محمد",
  "expiryDate": "2026-11-30"
}

// 409: previousUse is the earlier redemption today (where and when)
{
  "code": "ALREADY_USED_TODAY",
  "message": "الكارت اتستخدم النهارده.",
  "cardId": "BH0012",
  "customerName": "أحمد محمد",
  "expiryDate": "2027-01-05",
  "previousUse": { "branch": "zewail", "at": "2026-12-06T05:15:03Z" }
}
```

Other failures use the generic error body: `400 VALIDATION_ERROR` (unknown branch, malformed card id) and `401`.

## Suggested storage (SQL Server)

```sql
CREATE TABLE BreakfastMembers (
  CardId       NVARCHAR(16)  NOT NULL PRIMARY KEY,
  Name         NVARCHAR(120) NOT NULL,
  Mobile       NVARCHAR(20)  NOT NULL,
  PurchaseDate DATE          NOT NULL,
  ExpiryDate   DATE          NOT NULL,
  CreatedAt    DATETIME2     NOT NULL
);

CREATE TABLE BreakfastRedemptions (
  Id           INT IDENTITY PRIMARY KEY,
  CardId       NVARCHAR(16)  NOT NULL,
  CustomerName NVARCHAR(120) NOT NULL,
  Branch       NVARCHAR(32)  NOT NULL,
  BusinessDate DATE          NOT NULL,   -- Cairo day, set by the server
  RedeemedAt   DATETIME2     NOT NULL,   -- UTC
  CONSTRAINT UX_Redemptions_Card_Day UNIQUE (CardId, BusinessDate)
);
```

## Test checklist

0. Log in with wrong credentials: `401 INVALID_CREDENTIALS`. Call any other endpoint with a dashboard token: `401`.
1. Register `BH0001`, then register it again: `409 CARD_ALREADY_EXISTS`.
2. Redeem `BH9999` (not registered): `404 NOT_REGISTERED`.
3. Redeem `BH0001` at `fill-up`: `200`. Redeem it again at `zewail`: `409 ALREADY_USED_TODAY` with `previousUse.branch = "fill-up"`.
4. Fire the same redeem from two branches at once: exactly one `200`, the other `409`.
5. Set a member's `ExpiryDate` to yesterday (Cairo): redeem returns `422 EXPIRED`, and `GET members` shows `isExpired: true`.
6. Redeem at 23:30 and 00:30 Cairo time: the second is allowed (new Cairo day), even though both fall on the same UTC day.

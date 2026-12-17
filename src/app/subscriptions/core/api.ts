import { Observable, of, throwError } from 'rxjs';
import {
  AccountProfile,
  ActivationInput,
  ActivationQuote,
  ActivationResult,
  AdminOverview,
  AuditEntry,
  BatchExport,
  BranchInput,
  BranchRecord,
  CardBatch,
  CatalogMerchant,
  CatalogPlan,
  CashierAccount,
  CashierInput,
  CashierOverview,
  CashierTransaction,
  Customer,
  CustomerDetail,
  CustomerLookup,
  ListQuery,
  InventoryPlan,
  Lookups,
  MemberCard,
  Offer,
  OfferInput,
  OfferStatusName,
  OfferVersionView,
  MemberSubscription,
  OpResult,
  Page,
  PhoneIssue,
  PhysicalCard,
  Plan,
  PlanInput,
  Payment,
  RedeemInput,
  RedeemResult,
  Redemption,
  RenewalQuote,
  RenewalResult,
  ReportResult,
  ReportType,
  ScanResult,
  SessionProfile,
  UsageGroup,
  UsageGroupInput,
  SubRole,
  SubscriptionDetail,
  SubscriptionRow,
  TempPassword,
} from './models';

/** Error codes the UI knows how to present. Anything else falls back to the generic error state. */
export type ApiErrorCode =
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'VALIDATION'
  | 'INVALID_CARD'
  | 'INVALID_PHONE'
  | 'INVALID_EMAIL'
  | 'CONFLICTING_PHONE'
  | 'INACTIVE_PLAN'
  | 'INACTIVE_BRANCH'
  | 'INACTIVE_CASHIER'
  | 'ALREADY_REDEEMED_TODAY'
  | 'LIMIT_REACHED'
  | 'BENEFIT_UNAVAILABLE'
  | 'BRANCH_REQUIRED'
  | 'SUBSCRIPTION_EXPIRED'
  | 'SUBSCRIPTION_SUSPENDED'
  | 'SUBSCRIPTION_TERMINATED'
  | 'CARD_BLOCKED'
  | 'CARD_REPLACED'
  | 'NETWORK'
  | 'UNKNOWN';

export class ApiError extends Error {
  constructor(
    readonly code: ApiErrorCode,
    /** Backend message, shown to the user as-is. */
    override readonly message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

export function asApiError(error: unknown): ApiError {
  if (error instanceof ApiError) {
    return error;
  }
  const message = error instanceof Error ? error.message : '';
  return new ApiError('UNKNOWN', message, 500);
}

export interface ScopeQuery {
  merchantId?: string;
  branchId?: string;
  from?: string;
  to?: string;
}

/**
 * The Subscription Module's only gateway to data.
 *
 * Nothing here is a final contract: it is the shape the screens need. When the Backend contracts are
 * approved, add an HTTP implementation of this class and change the provider in `subscriptions.module.ts`.
 */
export abstract class SubscriptionsApi {
  abstract profile(role: SubRole): Observable<SessionProfile>;
  abstract lookups(): Observable<Lookups>;

  abstract adminOverview(scope: ScopeQuery): Observable<AdminOverview>;
  abstract cashierOverview(branchId: string): Observable<CashierOverview>;

  abstract plans(query: ListQuery): Observable<Page<Plan>>;
  /** One plan with all of its benefits. */
  abstract plan(id: string): Observable<Plan>;
  /** Saves the plan, then each benefit through the benefits endpoints. */
  abstract savePlan(id: string | null, input: PlanInput): Observable<OpResult>;
  abstract setPlanActive(id: string, active: boolean): Observable<OpResult>;

  abstract cards(query: ListQuery): Observable<Page<PhysicalCard>>;
  abstract card(id: string): Observable<PhysicalCard>;
  abstract blockCard(cardId: string, reason: string): Observable<OpResult>;
  abstract unblockCard(cardId: string, reason: string): Observable<OpResult>;

  abstract batches(query: ListQuery): Observable<Page<CardBatch>>;
  abstract generateBatch(input: { merchantId: string; planId: string; quantity: number; idempotencyKey: string }): Observable<CardBatch>;
  abstract exportBatch(id: string, format: string): Observable<BatchExport>;

  abstract subscriptions(query: ListQuery): Observable<Page<SubscriptionRow>>;
  abstract subscription(id: string): Observable<SubscriptionDetail>;
  abstract suspend(id: string, reason: string): Observable<OpResult>;
  abstract resume(id: string, reason: string): Observable<OpResult>;
  abstract terminate(id: string, reason: string): Observable<OpResult>;
  abstract blockCardOnly(id: string, reason: string): Observable<OpResult>;
  abstract blockCardAndSuspend(id: string, reason: string): Observable<OpResult>;
  abstract replaceCard(id: string, newCardNumber: string, reason: string): Observable<OpResult>;
  /** Registers one benefit chosen after a scan. The idempotency key identifies the intended operation. */
  abstract redeem(input: RedeemInput): Observable<RedeemResult>;

  abstract renewalQuote(subscriptionId: string): Observable<RenewalQuote>;
  abstract renew(subscriptionId: string, branchId: string, idempotencyKey: string): Observable<RenewalResult>;

  abstract activationQuote(cardNumber: string): Observable<ActivationQuote>;
  abstract activate(input: ActivationInput): Observable<ActivationResult>;

  abstract customers(query: ListQuery): Observable<Page<Customer>>;
  abstract customer(id: string): Observable<CustomerDetail>;
  abstract lookupCustomer(phone: string): Observable<CustomerLookup>;

  /**
   * Scans a card (number or QR payload) at a branch. The Backend may register a redemption by itself
   * (single eligible benefit), so this is only called on a deliberate scan, never to refresh a screen.
   */
  abstract scan(code: string, branchId: string): Observable<ScanResult[]>;
  /** Read-only lookup by card number or phone. Never registers anything. */
  abstract inspect(query: string): Observable<ScanResult[]>;

  abstract payments(query: ListQuery): Observable<Page<Payment>>;
  abstract pendingPayments(query: ListQuery): Observable<Page<Payment>>;
  /** Subscriptions of the signed-in merchant. Status is the backend UserSubscriptionStatus number. */
  abstract merchantSubscriptions(status: number): Observable<SubscriptionRow[]>;
  abstract confirmPayment(id: string, input?: { idempotencyKey?: string; assignment?: string; cardCode?: string; branchId?: string }): Observable<OpResult>;

  abstract redemptions(query: ListQuery): Observable<Page<Redemption>>;
  abstract cancelRedemption(id: string, reason: string): Observable<OpResult>;

  abstract cashiers(query: ListQuery): Observable<Page<CashierAccount>>;
  abstract saveCashier(id: string | null, input: CashierInput): Observable<OpResult & TempPassword>;
  abstract assignBranches(id: string, branchIds: string[]): Observable<OpResult>;
  abstract setCashierEnabled(id: string, enabled: boolean, reason: string): Observable<OpResult>;
  abstract resetCashierPassword(id: string): Observable<OpResult & TempPassword>;
  abstract cashierOperations(id: string, query: ListQuery): Observable<Page<CashierTransaction>>;

  abstract branches(query: ListQuery): Observable<Page<BranchRecord>>;
  abstract saveBranch(id: string | null, input: BranchInput): Observable<OpResult>;
  deleteBranch(_id: string): Observable<OpResult> {
    return throwError(() => new ApiError('UNKNOWN', 'حذف الفرع غير متاح في هذا الوضع.', 404));
  }
  cancelPending(_id: string, _reason: string): Observable<OpResult> {
    return throwError(() => new ApiError('UNKNOWN', 'إلغاء الطلب المعلق غير متاح في هذا الوضع.', 404));
  }

  /** Customer app: the signed-in customer's own cards and subscriptions only. */
  abstract myCards(): Observable<MemberCard[]>;
  abstract mySubscription(id: string): Observable<MemberSubscription>;
  myRequests(): Observable<MemberCard[]> {
    return of([]);
  }
  catalogMerchants(): Observable<CatalogMerchant[]> {
    return of([]);
  }
  catalogPlans(_merchantId: string): Observable<CatalogPlan[]> {
    return of([]);
  }
  subscribe(_planId: string): Observable<OpResult> {
    return throwError(() => new ApiError('UNKNOWN', 'طلب الاشتراك غير متاح في هذا الوضع.', 404));
  }
  cancelMyRequest(_id: string): Observable<OpResult> {
    return throwError(() => new ApiError('UNKNOWN', 'إلغاء الطلب غير متاح في هذا الوضع.', 404));
  }
  account(): Observable<AccountProfile> {
    return of({ name: '', email: '', phone: '' });
  }
  changePassword(_currentPassword: string, _newPassword: string): Observable<OpResult> {
    return throwError(() => new ApiError('UNKNOWN', 'تغيير كلمة المرور غير متاح في هذا الوضع.', 404));
  }

  abstract report(type: ReportType, query: ListQuery): Observable<ReportResult>;
  abstract audit(query: ListQuery): Observable<Page<AuditEntry>>;
  abstract phoneIssues(query: ListQuery): Observable<Page<PhoneIssue>>;
  abstract myTransactions(query: ListQuery): Observable<Page<CashierTransaction>>;

  /** Preview only: card numbers that demonstrate each scan state. The real API has no such endpoint. */
  samples(): Observable<{ label: string; value: string }[]> {
    return of([]);
  }

  /** Plan stock from `GET /subscription-cards/inventory`. */
  inventory(_query: ListQuery): Observable<InventoryPlan[]> {
    return of([]);
  }

  /** One card's print file. Managers only. */
  exportCard(cardId: string, _format = 'png'): Observable<BatchExport> {
    return throwError(() => new ApiError('UNKNOWN', 'تصدير الكارت غير متاح في هذا الوضع.', 404));
  }

  offers(_query: ListQuery): Observable<Page<Offer>> {
    return of({ items: [], total: 0 });
  }

  saveOffer(id: string | null, input: OfferInput, status: OfferStatusName | null): Observable<OpResult> {
    return throwError(() => new ApiError('UNKNOWN', 'العروض غير متاحة في هذا الوضع.', 404));
  }

  setOfferStatus(id: string, action: 'publish' | 'stop' | 'reactivate'): Observable<OpResult> {
    return throwError(() => new ApiError('UNKNOWN', 'العروض غير متاحة في هذا الوضع.', 404));
  }

  offerHistory(id: string): Observable<OfferVersionView[]> {
    return of([]);
  }

  usageGroups(_query: ListQuery): Observable<Page<UsageGroup>> {
    return of({ items: [], total: 0 });
  }

  saveUsageGroup(id: string | null, input: UsageGroupInput): Observable<OpResult> {
    return throwError(() => new ApiError('UNKNOWN', 'مجموعات الاستخدام غير متاحة في هذا الوضع.', 404));
  }

  setUsageGroupActive(id: string, active: boolean): Observable<OpResult> {
    return throwError(() => new ApiError('UNKNOWN', 'مجموعات الاستخدام غير متاحة في هذا الوضع.', 404));
  }

  reassignCard(cardId: string, planId: string): Observable<OpResult> {
    return throwError(() => new ApiError('UNKNOWN', 'إعادة تعيين الكارت غير متاحة في هذا الوضع.', 404));
  }
}

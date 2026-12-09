import { Observable, of } from 'rxjs';
import {
  ActivationInput,
  ActivationQuote,
  ActivationResult,
  AdminOverview,
  AuditEntry,
  BatchExport,
  CardBatch,
  CashierAccount,
  CashierInput,
  CashierOverview,
  CashierTransaction,
  Customer,
  CustomerDetail,
  CustomerLookup,
  ListQuery,
  Lookups,
  OpResult,
  Page,
  PhoneIssue,
  PhysicalCard,
  Plan,
  PlanInput,
  Payment,
  RedeemResult,
  Redemption,
  RenewalQuote,
  RenewalResult,
  ReportResult,
  ReportType,
  ScanResult,
  SessionProfile,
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
  | 'CONFLICTING_PHONE'
  | 'INACTIVE_PLAN'
  | 'INACTIVE_BRANCH'
  | 'INACTIVE_CASHIER'
  | 'ALREADY_REDEEMED_TODAY'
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
  abstract savePlan(id: string | null, input: PlanInput): Observable<OpResult>;
  abstract setPlanActive(id: string, active: boolean): Observable<OpResult>;

  abstract cards(query: ListQuery): Observable<Page<PhysicalCard>>;
  abstract card(id: string): Observable<PhysicalCard>;
  abstract blockCard(cardId: string, reason: string): Observable<OpResult>;
  abstract unblockCard(cardId: string, reason: string): Observable<OpResult>;

  abstract batches(query: ListQuery): Observable<Page<CardBatch>>;
  abstract generateBatch(input: { merchantId: string; planId: string; quantity: number }): Observable<CardBatch>;
  abstract exportBatch(id: string, reexport: boolean): Observable<BatchExport>;

  abstract subscriptions(query: ListQuery): Observable<Page<SubscriptionRow>>;
  abstract subscription(id: string): Observable<SubscriptionDetail>;
  abstract suspend(id: string, reason: string): Observable<OpResult>;
  abstract resume(id: string, reason: string): Observable<OpResult>;
  abstract terminate(id: string, reason: string): Observable<OpResult>;
  abstract blockCardOnly(id: string, reason: string): Observable<OpResult>;
  abstract blockCardAndSuspend(id: string, reason: string): Observable<OpResult>;
  abstract replaceCard(id: string, newCardNumber: string, reason: string): Observable<OpResult>;
  abstract redeem(subscriptionId: string, branchId: string): Observable<RedeemResult>;

  abstract renewalQuote(subscriptionId: string): Observable<RenewalQuote>;
  abstract renew(subscriptionId: string, branchId: string, idempotencyKey: string): Observable<RenewalResult>;

  abstract activationQuote(cardNumber: string): Observable<ActivationQuote>;
  abstract activate(input: ActivationInput): Observable<ActivationResult>;

  abstract customers(query: ListQuery): Observable<Page<Customer>>;
  abstract customer(id: string): Observable<CustomerDetail>;
  abstract lookupCustomer(phone: string): Observable<CustomerLookup>;

  /** Card number, phone or raw QR payload. Several results when a phone owns several cards. */
  abstract scan(query: string): Observable<ScanResult[]>;

  abstract payments(query: ListQuery): Observable<Page<Payment>>;
  abstract pendingPayments(query: ListQuery): Observable<Page<Payment>>;
  abstract confirmPayment(id: string): Observable<OpResult>;

  abstract redemptions(query: ListQuery): Observable<Page<Redemption>>;
  abstract cancelRedemption(id: string, reason: string): Observable<OpResult>;

  abstract cashiers(query: ListQuery): Observable<Page<CashierAccount>>;
  abstract saveCashier(id: string | null, input: CashierInput): Observable<OpResult & TempPassword>;
  abstract assignBranches(id: string, branchIds: string[]): Observable<OpResult>;
  abstract setCashierEnabled(id: string, enabled: boolean, reason: string): Observable<OpResult>;
  abstract resetCashierPassword(id: string): Observable<OpResult & TempPassword>;

  abstract report(type: ReportType, query: ListQuery): Observable<ReportResult>;
  abstract audit(query: ListQuery): Observable<Page<AuditEntry>>;
  abstract phoneIssues(query: ListQuery): Observable<Page<PhoneIssue>>;
  abstract myTransactions(query: ListQuery): Observable<Page<CashierTransaction>>;

  /** Preview only: card numbers that demonstrate each scan state. The real API has no such endpoint. */
  samples(): Observable<{ label: string; value: string }[]> {
    return of([]);
  }
}

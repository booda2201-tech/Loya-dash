/**
 * Subscription module view-models.
 *
 * These are UI assumptions that let the screens be built before the Backend contract is final.
 * Every rule that decides what is allowed (eligibility, prices, dates, durations) is produced by the
 * Backend (or by the mock stand-in) and only *displayed* here. Nothing in the UI derives a business decision.
 */

export type Lang = 'ar' | 'en';

/** Bilingual content coming from the Backend (names, descriptions). */
export interface Loc {
  ar: string;
  en: string;
}

export type SubRole = 'superAdmin' | 'merchant' | 'cashier' | 'customer';

export type BenefitType = 'percentageDiscount' | 'fixedDiscount' | 'freeQuantity';
export type UsageLimitType = 'unlimited' | 'daily' | 'weekly' | 'monthly' | 'perSubscription';
/** Decided by the Backend for the current usage window; the UI only renders it. */
export type BenefitStatus = 'available' | 'usedToday' | 'limitReached' | 'unavailable' | 'suspended' | 'expired';

export const BENEFIT_TYPES: BenefitType[] = ['percentageDiscount', 'fixedDiscount', 'freeQuantity'];
export const USAGE_LIMIT_TYPES: UsageLimitType[] = ['unlimited', 'daily', 'weekly', 'monthly', 'perSubscription'];

/** A benefit as defined on the plan (template for future periods). */
export interface PlanBenefit {
  id: string;
  name: Loc;
  description: Loc;
  type: BenefitType;
  /** PercentageDiscount only. */
  percentage: number | null;
  /** FixedDiscount only. */
  fixedAmount: number | null;
  usageLimitType: UsageLimitType;
  /** Null when unlimited. */
  usageLimit: number | null;
  sortOrder: number;
  active: boolean;
}

export interface PlanBenefitInput extends Omit<PlanBenefit, 'id'> {
  /** Null for a benefit that does not exist on the Backend yet. */
  id: string | null;
}

/**
 * A benefit copied into one paid period, with its balance as computed by the Backend.
 * Redemptions are registered against `periodBenefitId`, never against the plan benefit id.
 */
export interface PeriodBenefit {
  periodBenefitId: string;
  planBenefitId: string | null;
  name: Loc;
  description: Loc;
  type: BenefitType;
  percentage: number | null;
  fixedAmount: number | null;
  usageLimitType: UsageLimitType;
  usageLimit: number | null;
  used: number;
  /** Null when unlimited or when the Backend did not send a balance. */
  remaining: number | null;
  status: BenefitStatus;
  canUse: boolean;
  windowStart: string | null;
  windowEnd: string | null;
  nextAvailableAt: string | null;
  lastUsedAt: string | null;
  /** Backend explanation when the benefit cannot be used. */
  message: string;
}

export type CardStatus = 'unassigned' | 'active' | 'expired' | 'disabled' | 'blocked' | 'replaced' | 'revoked';
export type SubscriptionStatus = 'notStarted' | 'active' | 'expired' | 'suspended' | 'terminated';
export type PlanStatus = 'active' | 'inactive';
export type PaymentStatus = 'confirmed' | 'pending';
export type PaymentOperation = 'activation' | 'renewal';
export type PaymentChannel = 'cash' | 'digital';
export type RedemptionStatus = 'completed' | 'cancelled';
export type AccountStatus = 'enabled' | 'disabled';
export type AssignmentStatus = 'assigned' | 'unassigned';
export type PeriodKind = 'current' | 'future' | 'previous';

export interface Merchant {
  id: string;
  name: Loc;
  initials: string;
  active: boolean;
}

export interface Branch {
  id: string;
  merchantId: string;
  name: Loc;
  active: boolean;
}

export interface BranchRecord extends Branch {
  merchant: Loc;
  address: Loc;
  phone: string;
}

export interface BranchInput {
  merchantId: string;
  name: Loc;
  address: Loc;
  phone: string;
  active: boolean;
}

export interface StaffRef {
  id: string;
  name: string;
  merchantId: string;
}

export interface Lookups {
  merchants: Merchant[];
  branches: Branch[];
  plans: PlanRef[];
  staff: StaffRef[];
}

export interface PlanRef {
  id: string;
  merchantId: string;
  name: Loc;
}

/** What the Backend says is possible right now. The UI only shows actions whose flag is true. */
export interface Eligibility {
  canActivate: boolean;
  canRenew: boolean;
  canRedeem: boolean;
  canSuspend: boolean;
  canResume: boolean;
  canTerminate: boolean;
  canBlockCard: boolean;
  canUnblockCard: boolean;
  canBlockAndSuspend: boolean;
  canReplaceCard: boolean;
}

export interface ApiMessage {
  code: string;
  message: string;
}

export interface Plan {
  id: string;
  merchantId: string;
  merchant: Loc;
  name: Loc;
  description: Loc;
  durationDays: number;
  price: number;
  benefits: PlanBenefit[];
  status: PlanStatus;
  activeSubscriptions: number;
  createdAt: string;
}

export interface PlanInput {
  merchantId: string;
  name: Loc;
  description: Loc;
  durationDays: number;
  price: number;
  active: boolean;
  benefits: PlanBenefitInput[];
}

export interface PhysicalCard {
  id: string;
  cardNumber: string;
  merchantId: string;
  merchant: Loc;
  plan: Loc | null;
  customerName: string | null;
  customerId: string | null;
  subscriptionId: string | null;
  status: CardStatus;
  createdAt: string;
  activationDate: string | null;
  expirationDate: string | null;
  batchCode: string;
  flags: Eligibility;
}

export interface CardReplacement {
  id: string;
  oldCardNumber: string;
  newCardNumber: string;
  reason: string;
  performedBy: string;
  at: string;
}

export interface PaidPeriod {
  id: string;
  kind: PeriodKind;
  startDate: string;
  endDate: string;
  amount: number;
  /** Benefits of this period with their own balances; undefined when the Backend did not send them. */
  benefits?: PeriodBenefit[];
}

export interface SubscriptionRow {
  id: string;
  customerId: string;
  customerName: string;
  phone: string;
  merchantId: string;
  merchant: Loc;
  planId: string;
  plan: Loc;
  planStatus: PlanStatus;
  cardNumber: string;
  cardStatus: CardStatus;
  startDate: string;
  endDate: string;
  remainingDays: number;
  paidAmount: number;
  status: SubscriptionStatus;
  flags: Eligibility;
}

export interface SubscriptionDetail extends SubscriptionRow {
  customer: Customer;
  card: PhysicalCard;
  /** Current period benefits; null when the Backend could not return them. */
  benefits: PeriodBenefit[] | null;
  periods: PaidPeriod[];
  payments: Payment[];
  redemptions: Redemption[];
  replacements: CardReplacement[];
  activity: AuditEntry[];
  reasons: ApiMessage[];
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  merchants: Loc[];
  subscriptionsCount: number;
  cardsCount: number;
  createdAt: string;
}

export interface CustomerDetail extends Customer {
  subscriptions: SubscriptionRow[];
  cards: PhysicalCard[];
  payments: Payment[];
  redemptions: Redemption[];
}

export interface Payment {
  id: string;
  reference: string;
  customerName: string;
  merchant: Loc;
  branch: Loc;
  subscriptionId: string;
  plan: Loc;
  cardNumber: string;
  amount: number;
  operation: PaymentOperation;
  channel: PaymentChannel;
  status: PaymentStatus;
  performedBy: string;
  date: string;
  canConfirm: boolean;
}

export interface Redemption {
  id: string;
  customerName: string;
  merchant: Loc;
  branch: Loc;
  plan: Loc;
  cardNumber: string;
  subscriptionId: string;
  benefit: Loc | null;
  benefitType: BenefitType | null;
  at: string;
  performedBy: string;
  status: RedemptionStatus;
  cancelReason: string | null;
  /** Backend decides (same Cairo day only). */
  canCancel: boolean;
}

export interface CardBatch {
  id: string;
  code: string;
  merchant: Loc;
  plan: Loc;
  quantity: number;
  eligibleForPrint: number;
  createdAt: string;
  createdBy: string;
  exports: number;
  lastExportedAt: string | null;
}

export interface BatchExport {
  fileName: string;
  /** CSV text: CardNumber,QrCode — only for cards still eligible for printing. */
  content: string;
  rows: number;
}

export interface CashierAccount {
  id: string;
  name: string;
  login: string;
  merchantId: string;
  merchant: Loc;
  branches: { id: string; name: Loc }[];
  accountStatus: AccountStatus;
  assignmentStatus: AssignmentStatus;
  createdAt: string;
}

export interface CashierInput {
  name: string;
  login: string;
  merchantId: string;
  branchIds: string[];
}

export interface TempPassword {
  /** Shown exactly once, only when the Backend returns it. */
  tempPassword?: string;
}

export type TransactionType = 'activation' | 'paymentConfirmation' | 'renewal' | 'redemption';

export interface CashierTransaction {
  id: string;
  type: TransactionType;
  branch: Loc;
  customerName: string;
  cardNumber: string;
  /** Redemptions only. */
  benefit: Loc | null;
  amount: number | null;
  at: string;
  status: 'completed' | 'cancelled';
  reference: string;
}

export interface AuditEntry {
  id: string;
  operation: string;
  merchant: Loc | null;
  branch: Loc | null;
  customerName: string | null;
  cardNumber: string | null;
  subscriptionRef: string | null;
  performedBy: string;
  previousStatus: string | null;
  newStatus: string | null;
  reason: string | null;
  at: string;
}

export const AUDIT_FAMILY_OPS: Record<string, string[]> = {
  plans: ['createPlan', 'updatePlan', 'activatePlan', 'deactivatePlan'],
  cards: ['generateBatch', 'exportBatch', 'reexportBatch', 'activateCard', 'blockCard', 'unblockCard', 'replaceCard'],
  subscriptions: ['renewSubscription', 'suspendSubscription', 'resumeSubscription', 'terminateSubscription', 'blockAndSuspend'],
  money: ['registerRedemption', 'cancelRedemption', 'confirmPayment'],
  staff: ['createCashier', 'updateCashier', 'assignBranches', 'enableCashier', 'disableCashier', 'resetPassword'],
};

export function auditFamilyOf(operation: string): string {
  return Object.keys(AUDIT_FAMILY_OPS).find((key) => AUDIT_FAMILY_OPS[key].includes(operation)) ?? 'staff';
}

export type PhoneIssueKind = 'conflicting' | 'invalid' | 'review';

export interface PhoneIssue {
  id: string;
  phone: string;
  kind: PhoneIssueKind;
  accounts: { id: string; name: string; merchant: Loc }[];
  note: Loc;
  detectedAt: string;
}

export type ScanState =
  | 'unassigned'
  | 'active'
  | 'notStarted'
  | 'expired'
  | 'blocked'
  | 'suspended'
  | 'replaced'
  | 'terminated'
  | 'disabled'
  | 'revoked'
  | 'invalid';

/**
 * What the scan did, as reported by the Backend:
 * - `redeemed`: the Backend registered the only eligible benefit by itself (no further request is sent);
 * - `selectionRequired`: several benefits are usable, the cashier must pick one and confirm;
 * - `notAllowed`: nothing can be used now (the Backend message says why);
 * - `info`: a read-only lookup (no subscription in use, or a lookup that never redeems).
 */
export type ScanOutcome = 'redeemed' | 'selectionRequired' | 'notAllowed' | 'info';

export interface ScanResult {
  query: string;
  outcome: ScanOutcome;
  /** Backend reason code and name (e.g. 13 / SelectionRequired). */
  reason: number | null;
  reasonName: string;
  message: string;
  states: ScanState[];
  flags: Eligibility;
  messages: ApiMessage[];
  card: PhysicalCard | null;
  subscription: SubscriptionRow | null;
  plan: Plan | null;
  customer: Customer | null;
  /** Current period benefits with their balances. */
  benefits: PeriodBenefit[];
  /** Set when the scan registered a redemption automatically. */
  redemption: Redemption | null;
  redeemedBenefit: PeriodBenefit | null;
}

export interface RedeemInput {
  /** Card number or QR payload that was scanned. */
  code: string;
  periodBenefitId: string;
  branchId: string;
  idempotencyKey: string;
}

export interface ActivationQuote {
  card: PhysicalCard;
  plan: Plan;
  /** Read-only: the Backend owns price and duration. */
  price: number;
  durationDays: number;
  startDate: string;
  endDate: string;
}

export interface ActivationInput {
  idempotencyKey: string;
  cardNumber: string;
  phone: string;
  customerName: string | null;
  /** Optional, new customers only. */
  email: string | null;
  branchId: string;
}

export interface ActivationResult extends TempPassword {
  message: string;
  subscription: SubscriptionRow;
  payment: Payment;
  newCustomer: boolean;
}

export interface RenewalQuote {
  subscription: SubscriptionRow;
  plan: Plan;
  price: number;
  durationDays: number;
  newStart: string;
  newEnd: string;
  reasons: ApiMessage[];
  canRenew: boolean;
}

export interface RenewalResult {
  message: string;
  subscription: SubscriptionRow;
  payment: Payment;
  /** True when the Backend answered a repeated Idempotency-Key with the stored first result. */
  replayed: boolean;
}

export interface CustomerLookup {
  found: boolean;
  customer: Customer | null;
  /** Conflicting numbers are never auto-merged. */
  conflict: boolean;
  message: string | null;
}

export interface OpResult {
  message?: string;
}

export interface RedeemResult extends OpResult {
  redemption: Redemption | null;
  /** The benefit after the redemption, with the balance the Backend computed. */
  benefit: PeriodBenefit | null;
  /** All benefits after the redemption, when the Backend returns them. */
  benefits: PeriodBenefit[] | null;
  replayed: boolean;
}

export interface Page<T> {
  items: T[];
  total: number;
}

export interface ListQuery {
  page: number;
  pageSize: number;
  search?: string;
  merchantId?: string;
  branchId?: string;
  from?: string;
  to?: string;
  [key: string]: string | number | undefined;
}

export interface AdminOverview {
  totalRevenue: number;
  todayRevenue: number;
  activeSubscriptions: number;
  newSubscriptions: number;
  renewedSubscriptions: number;
  expiredSubscriptions: number;
  suspendedSubscriptions: number;
  expiringSoon: number;
  totalCards: number;
  availableCards: number;
  soldCards: number;
  todayRedemptions: number;
  totalRedemptions: number;
  series: { date: string; sales: number; renewals: number; redemptions: number }[];
  merchants: { name: Loc; revenue: number; subscriptions: number; redemptions: number }[];
  branches: { name: Loc; revenue: number; subscriptions: number; redemptions: number }[];
  cardStatuses: { status: CardStatus; count: number }[];
  benefitUsage: { name: Loc; type: BenefitType | null; count: number }[];
  cashiers: { name: string; activations: number; renewals: number; redemptions: number }[];
  recent: RecentOperation[];
}

export interface RecentOperation {
  id: string;
  type: TransactionType;
  at: string;
  customerName: string;
  cardNumber: string;
  benefit: Loc | null;
  branch: Loc;
  performedBy: string;
  amount: number | null;
}

export interface CashierOverview {
  activations: number;
  renewals: number;
  confirmedPayments: number;
  redemptions: number;
  merchant: Loc;
  branches: { id: string; name: Loc }[];
}

export type ReportType =
  | 'sales'
  | 'revenue'
  | 'renewals'
  | 'redemptions'
  | 'benefitUsage'
  | 'merchantPerformance'
  | 'branchPerformance'
  | 'cashierPerformance'
  | 'cardInventory'
  | 'expiring';

export interface ReportColumn {
  key: string;
  label: Loc;
  kind: 'text' | 'number' | 'money' | 'date' | 'loc';
}

export interface ReportResult {
  columns: ReportColumn[];
  rows: Record<string, string | number | Loc>[];
  summary: { label: Loc; value: number; kind: 'number' | 'money' }[];
}

export interface SessionProfile {
  id: string;
  name: string;
  role: SubRole;
  /** Cashier and merchant only. */
  merchant: Loc | null;
  merchantId: string | null;
  branches: { id: string; name: Loc }[];
}

/** A card in the customer app. Only what the Backend returns for the signed-in customer. */
export interface MemberCard {
  id: string;
  subscriptionId: string | null;
  cardNumber: string;
  /** QR image (URL or data URI) when the Backend provides one. It is never generated in the UI. */
  qrImage: string | null;
  merchant: Loc;
  merchantLogo: string | null;
  plan: Loc;
  cardStatus: CardStatus;
  subscriptionStatus: SubscriptionStatus | null;
  startDate: string | null;
  endDate: string | null;
  remainingDays: number | null;
  benefitsCount: number;
}

export interface MemberUsage {
  id: string;
  at: string;
  benefit: Loc;
  branch: Loc;
  status: RedemptionStatus;
}

export interface MemberSubscription extends MemberCard {
  totalDays: number | null;
  /** Null when the Backend could not return them. */
  benefits: PeriodBenefit[] | null;
  periods: PaidPeriod[];
  /** Null when the Backend does not provide a usage history. */
  history: MemberUsage[] | null;
}

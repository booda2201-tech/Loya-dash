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

export type SubRole = 'superAdmin' | 'cashier';

export type CardStatus = 'unassigned' | 'active' | 'expired' | 'disabled' | 'blocked' | 'replaced' | 'revoked';
export type SubscriptionStatus = 'notStarted' | 'active' | 'expired' | 'suspended' | 'terminated';
export type PlanStatus = 'active' | 'inactive';
export type PaymentStatus = 'confirmed' | 'pending';
export type PaymentOperation = 'activation' | 'renewal';
export type PaymentChannel = 'cash' | 'digital';
export type RedemptionStatus = 'completed' | 'cancelled';
export type AccountStatus = 'enabled' | 'disabled';
export type AssignmentStatus = 'assigned' | 'unassigned';
export type TodayRedemption = 'available' | 'redeemed' | 'unavailable';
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
  dailyBenefit: Loc;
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
  dailyBenefit: Loc;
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
}

export interface SubscriptionRow {
  id: string;
  customerId: string;
  customerName: string;
  phone: string;
  merchantId: string;
  merchant: Loc;
  plan: Loc;
  planStatus: PlanStatus;
  cardNumber: string;
  cardStatus: CardStatus;
  startDate: string;
  endDate: string;
  remainingDays: number;
  paidAmount: number;
  status: SubscriptionStatus;
  todayRedemption: TodayRedemption;
  flags: Eligibility;
}

export interface SubscriptionDetail extends SubscriptionRow {
  customer: Customer;
  card: PhysicalCard;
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
  | 'redeemable'
  | 'redeemedToday'
  | 'notStarted'
  | 'expired'
  | 'blocked'
  | 'suspended'
  | 'replaced'
  | 'terminated'
  | 'disabled'
  | 'revoked'
  | 'invalid';

export interface ScanResult {
  query: string;
  states: ScanState[];
  flags: Eligibility;
  messages: ApiMessage[];
  card: PhysicalCard | null;
  subscription: SubscriptionRow | null;
  plan: Plan | null;
  customer: Customer | null;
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
  redemption: Redemption;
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
  series: { date: string; sales: number; renewals: number; redemptions: number }[];
  merchants: { name: Loc; revenue: number; subscriptions: number; redemptions: number }[];
  branches: { name: Loc; revenue: number; subscriptions: number; redemptions: number }[];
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
  /** Cashier only. */
  merchant: Loc | null;
  merchantId: string | null;
  branches: { id: string; name: Loc }[];
}

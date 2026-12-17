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

export type BenefitType = 'percentageDiscount' | 'fixedDiscount' | 'freeQuantity' | 'specialPrice';
export type UsageLimitType = 'unlimited' | 'daily' | 'weekly' | 'monthly' | 'perSubscription';
/** Decided by the Backend for the current usage window; the UI only renders it. */
export type BenefitStatus = 'available' | 'usedToday' | 'limitReached' | 'unavailable' | 'suspended' | 'expired';

/** Shared pool balance returned with a benefit. The UI displays it and does not recompute it. */
export interface SharedUsage {
  name: Loc;
  usageLimitType: UsageLimitType;
  usageLimit: number;
  usedCount: number | null;
  remainingCount: number;
}

export const BENEFIT_TYPES: BenefitType[] = ['percentageDiscount', 'fixedDiscount', 'freeQuantity', 'specialPrice'];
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
  /** SpecialPrice only. Omitted by older rows. */
  specialPrice?: number | null;
  usageLimitType: UsageLimitType;
  /** Null when unlimited. */
  usageLimit: number | null;
  sortOrder: number;
  active: boolean;
  /** Date-only `yyyy-mm-dd`. Empty means the backend did not limit the date. */
  availableFrom?: string | null;
  availableUntil?: string | null;
  /** Sunday is bit 0. 127 is every day. Omitted means the backend did not send a mask. */
  daysOfWeek?: number | null;
  startTime?: string | null;
  endTime?: string | null;
  /** Empty means every branch of the merchant. */
  eligibleBranchIds?: string[];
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
  specialPrice?: number | null;
  /** Set when this row is a dynamic offer. Redeem sends these instead of a guaranteed benefit id. */
  offerId?: string | null;
  offerVersionId?: string | null;
  /** Null when the payload did not name a limit type. That is not the same as unlimited. */
  usageLimitType: UsageLimitType | null;
  usageLimit: number | null;
  /** Null when the payload did not include a used count. */
  used: number | null;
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
  sourceType?: string;
  /** Shared pool rows from the backend. Display only. */
  sharedUsage?: SharedUsage[];
}

export type CardStatus = 'unassigned' | 'active' | 'expired' | 'disabled' | 'blocked' | 'replaced' | 'revoked';
export type SubscriptionStatus = 'pendingPayment' | 'notStarted' | 'active' | 'expired' | 'cancelled' | 'suspended' | 'terminated';
export type PlanStatus = 'active' | 'inactive';
export type AssignmentMode = 'both' | 'digitalOnly' | 'physicalOnly';
export type OfferStatusName = 'draft' | 'published' | 'stopped';
export type OfferAudienceName = 'currentAndFuture' | 'futurePeriodsOnly';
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
  /** Absent when the list payload did not say. Inactive plans are excluded from batch generation. */
  active?: boolean;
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
  assignmentMode: AssignmentMode;
  lowStockThreshold: number;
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
  assignmentMode: AssignmentMode;
  lowStockThreshold: number;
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
  /** How this card was allocated. Null when the backend omitted it. */
  assignment: 'digital' | 'physical' | 'unassigned' | null;
  flags: Eligibility;
}

/** Stock for one plan, as returned by the inventory summary. Counts are not recomputed here. */
export interface InventoryPlan {
  planId: string;
  merchantId: string;
  name: Loc;
  availableCards: number;
  assignedDigital: number;
  assignedPhysical: number;
  stockStatus: string;
  lowStockThreshold: number;
  pendingRequests: number;
  pendingWithoutStock: number;
}

export interface OfferVersionView {
  versionNumber: number;
  current: boolean;
  publishedAt: string | null;
  name: Loc;
}

export interface Offer {
  id: string;
  merchantId: string;
  status: OfferStatusName;
  audience: OfferAudienceName;
  appliesToAllPlans: boolean;
  planIds: string[];
  name: Loc;
  description: Loc;
  terms: Loc;
  type: BenefitType;
  percentage: number | null;
  fixedAmount: number | null;
  specialPrice: number | null;
  /** Null when the saved offer did not name a limit type. That is not unlimited. */
  usageLimitType: UsageLimitType | null;
  usageLimit: number | null;
  availableFrom: string | null;
  availableUntil: string | null;
  daysOfWeek: number;
  startTime: string | null;
  endTime: string | null;
  branchIds: string[];
  updatedAt: string;
}

export interface OfferInput {
  merchantId: string;
  audience: OfferAudienceName;
  appliesToAllPlans: boolean;
  planIds: string[];
  name: Loc;
  description: Loc;
  terms: Loc;
  type: BenefitType;
  percentage: number | null;
  fixedAmount: number | null;
  specialPrice: number | null;
  usageLimitType: UsageLimitType;
  usageLimit: number | null;
  availableFrom: string | null;
  availableUntil: string | null;
  daysOfWeek: number;
  startTime: string | null;
  endTime: string | null;
  branchIds: string[];
}

export interface UsageGroupMember {
  id: string;
  planBenefitId: string | null;
  offerId: string | null;
  planId: string | null;
  nameAr: string;
}

/** One shared allowance. Members are guaranteed benefits, dynamic offers, or both. */
export interface UsageGroup {
  id: string;
  merchantId: string;
  name: Loc;
  description: Loc;
  usageLimitType: UsageLimitType;
  usageLimit: number;
  active: boolean;
  members: UsageGroupMember[];
}

export interface UsageGroupInput {
  merchantId: string;
  name: Loc;
  description: Loc;
  usageLimitType: UsageLimitType;
  usageLimit: number;
  members: { planBenefitId: string | null; offerId: string | null }[];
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
  /** Null when the subscription payload has no card status and no single linked card. */
  cardStatus: CardStatus | null;
  startDate: string;
  endDate: string;
  /** Null when the payload did not include a remaining-day count. */
  remainingDays: number | null;
  /** Recorded payment total. Null when no payment amount was returned. */
  paidAmount: number | null;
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
  /** Null when the customer payload has no count and the scoped lists could not be read. */
  subscriptionsCount: number | null;
  cardsCount: number | null;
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
  channel: PaymentChannel | null;
  status: PaymentStatus;
  performedBy: string;
  date: string;
  canConfirm: boolean;
  /** Present only when the pending-request payload includes a phone. */
  phone?: string;
  planId?: string;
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
  /** Text body for CSV. Empty when the file is binary. */
  content: string;
  rows: number;
  /** Binary export (pdf, png, zip, xlsx) exactly as the backend returned it. */
  blob?: Blob;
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
  /** Present when the operation belongs to a subscription. Used to load its redemptions. */
  subscriptionId?: string;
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
  plans: ['createPlan', 'updatePlan', 'activatePlan', 'deactivatePlan', 'createBenefit', 'updateBenefit', 'activateBenefit', 'deactivateBenefit', 'reorderBenefit', 'createOffer', 'updateOffer', 'publishOffer', 'publishOfferVersion', 'stopOffer', 'reactivateOffer', 'createPool', 'updatePool', 'activatePool', 'deactivatePool', 'changePoolMembers'],
  cards: ['generateBatch', 'exportBatch', 'reexportBatch', 'cardGenerated', 'activateCard', 'blockCard', 'unblockCard', 'replaceCard', 'reassignCard'],
  subscriptions: ['renewSubscription', 'suspendSubscription', 'resumeSubscription', 'terminateSubscription', 'blockAndSuspend', 'cancelPending'],
  money: ['registerRedemption', 'cancelRedemption', 'confirmPayment'],
  staff: ['createCashier', 'updateCashier', 'assignBranches', 'enableCashier', 'disableCashier', 'resetPassword', 'linkAccount', 'createBranch', 'updateBranch'],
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
 * What the scan screen shows. A scan never redeems.
 * - `redeemed`: only after the cashier confirms `POST /subscription-cards/redeem`;
 * - `selectionRequired`: the cashier must choose one guaranteed benefit or one offer, then confirm;
 * - `notAllowed`: nothing can be used now (the Backend message says why);
 * - `info`: a read-only lookup.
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
  /** Membership end from a scan payload that has no nested subscription. */
  endsAt: string;
  /** Current period benefits with their balances. */
  benefits: PeriodBenefit[];
  /** Set only after an explicit redeem confirmation. */
  redemption: Redemption | null;
  redeemedBenefit: PeriodBenefit | null;
}

export interface RedeemInput {
  /** Card number or QR payload that was scanned. */
  code: string;
  periodBenefitId: string;
  /** Dynamic offer. Mutually exclusive with a guaranteed period benefit. */
  offerId?: string | null;
  offerVersionId?: string | null;
  /** Guaranteed or DynamicOffer. Decides which identifiers are sent. */
  sourceType?: string | null;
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
  /** Printed card (`Physical`) or stock allocation (`Digital`). Same card either way. */
  assignment?: 'Physical' | 'Digital';
  subscriptionPlanId?: string;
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
  /** Null when the dated payments request failed. A successful report may still be zero. */
  todayRevenue: number | null;
  activeSubscriptions: number;
  /** Null when the operations report failed. */
  newSubscriptions: number | null;
  renewedSubscriptions: number | null;
  expiredSubscriptions: number;
  suspendedSubscriptions: number;
  expiringSoon: number;
  totalCards: number;
  availableCards: number;
  soldCards: number;
  todayRedemptions: number;
  totalRedemptions: number;
  pendingRequests: number;
  lowStockPlans: number;
  /** Count of merchants from GET /api/Merchants. Null when that list was not requested. */
  totalMerchants: number | null;
  series: { date: string; sales: number; renewals: number; redemptions: number }[];
  merchants: { name: Loc; revenue: number; subscriptions: number; redemptions: number }[];
  branches: { name: Loc; revenue: number; subscriptions: number; redemptions: number }[];
  cardStatuses: { status: CardStatus; count: number }[];
  benefitUsage: { name: Loc; type: BenefitType | null; count: number }[];
  cashiers: { name: string; activations: number; renewals: number; redemptions: number }[];
  recent: RecentOperation[];
  /** False when that secondary report failed. The headline figures still come from the dashboard. */
  paymentsOk?: boolean;
  redemptionsOk?: boolean;
  operationsOk?: boolean;
  usageOk?: boolean;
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
  | 'payments'
  | 'subscriptions'
  | 'renewals'
  | 'redemptions'
  | 'benefitUsage'
  | 'merchantPerformance'
  | 'branchPerformance'
  | 'cashierPerformance'
  | 'cardInventory'
  | 'cardAllocation'
  | 'expiring';

export interface ReportColumn {
  key: string;
  label: Loc;
  kind: 'text' | 'number' | 'money' | 'date' | 'loc';
}

export interface ReportSection {
  title: Loc;
  note?: Loc;
  columns: ReportColumn[];
  rows: Record<string, string | number | Loc>[];
}

export interface ReportResult {
  columns: ReportColumn[];
  rows: Record<string, string | number | Loc>[];
  summary: { label: Loc; value: number; kind: 'number' | 'money' }[];
  title?: Loc;
  note?: string;
  noteKey?: string;
  sections?: ReportSection[];
  page?: number;
  pageSize?: number;
  total?: number;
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
  /** Plan id from the subscription or card, used to match an existing membership. */
  planId?: string | null;
  cardNumber: string;
  /** QR image when the Backend provides one. A hex payload is drawn from that value, never invented. */
  qrImage: string | null;
  /** Hex QR payload from `GET /subscription-cards/me`. Present only for Active or Expired cards. */
  qrCode?: string | null;
  merchant: Loc;
  merchantLogo: string | null;
  plan: Loc;
  cardStatus: CardStatus;
  subscriptionStatus: SubscriptionStatus | null;
  startDate: string | null;
  endDate: string | null;
  remainingDays: number | null;
  benefitsCount: number;
  /** Backend renewal flag. Missing stays closed. */
  canRenew?: boolean | null;
  /** False when this membership has no card. A real Unassigned card stays true. */
  cardLinked?: boolean;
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
  /** Present only when the membership payload includes a payment list. */
  payments: { at: string; amount: number | null; kind: string }[] | null;
  /** True when GET /subscription-cards/me failed, so a missing number is not treated as proof. */
  cardsUnavailable?: boolean;
  /** Plan cover from the subscription payload, when it is an image URL. */
  coverUrl?: string | null;
  /** Plan accent from the subscription payload, when it is a hex color. */
  accent?: string | null;
}

export interface CatalogMerchant {
  id: string;
  name: Loc;
  category: string;
  city: string;
  logoUrl: string | null;
}

export interface CatalogOffer {
  name: Loc;
  description: Loc;
  type: BenefitType;
  usageLimitType: UsageLimitType;
  usageLimit: number | null;
  availableFrom: string | null;
  availableUntil: string | null;
  daysOfWeek: number | null;
  startTime: string | null;
  endTime: string | null;
}

export interface CatalogPlan extends Plan {
  offers: CatalogOffer[];
}

export interface AccountProfile {
  name: string;
  email: string;
  phone: string;
}

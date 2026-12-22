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
  groupId: string | null;
  periodGroupId: string | null;
  name: Loc;
  usageLimitType: UsageLimitType;
  usageLimit: number;
  usedCount: number | null;
  remainingCount: number;
  windowStart: string | null;
  windowEnd: string | null;
}

/** Configured shared-usage group on a plan benefit or offer. This is the rule, not membership consumption. */
export interface SharedUsageRule {
  groupId: string;
  name: Loc;
  usageLimitType: UsageLimitType;
  usageLimit: number | null;
  isActive: boolean;
}

/** Marketing and category fields returned by the current benefit and offer contracts. */
export interface CatalogMarks {
  originalPrice?: number | null;
  imageUrl?: string | null;
  categoryId?: string | null;
  categoryName?: Loc | null;
  categoryIsActive?: boolean | null;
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
  originalPrice?: number | null;
  imageUrl?: string | null;
  categoryId?: string | null;
  categoryName?: Loc | null;
  categoryIsActive?: boolean | null;
  categorySortOrder?: number | null;
  /** Configured group rules from the plan payload. Display only. */
  sharedUsageRules?: SharedUsageRule[];
}

export interface PlanBenefitInput extends Omit<PlanBenefit, 'id'> {
  /** Null for a benefit that does not exist on the Backend yet. */
  id: string | null;
  clearOriginalPrice?: boolean;
  clearImageUrl?: boolean;
  clearCategory?: boolean;
  imageFile?: File | null;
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
  originalPrice?: number | null;
  imageUrl?: string | null;
  categoryId?: string | null;
  categoryName?: Loc | null;
  categoryIsActive?: boolean | null;
  limitRenewsOn?: string | null;
  /** Backend CanRedeem. Display only; the redeem call still uses Backend eligibility. */
  canRedeem?: boolean;
  /** Shared pool rows from the backend. Display only. */
  sharedUsage?: SharedUsage[];
  availableFrom?: string | null;
  availableUntil?: string | null;
  daysOfWeek?: number | null;
  startTime?: string | null;
  endTime?: string | null;
  eligibleBranchIds?: string[];
  categorySortOrder?: number | null;
  terms?: Loc;
  rejectionReason?: string | null;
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
export type AccountStatus = 'enabled' | 'disabled' | 'unknown';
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
  /** Plan offers from the backend. Public and cashier reads contain published offers only. */
  offers?: CatalogOffer[];
  status: PlanStatus;
  assignmentMode: AssignmentMode;
  lowStockThreshold: number;
  activeSubscriptions: number;
  createdAt: string;
  cardCoverImageUrl?: string | null;
  primaryColor?: string | null;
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
  cardCoverImageUrl?: string | null;
  primaryColor?: string | null;
  coverFile?: File | null;
  clearCover?: boolean;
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
  /** Null when the inventory payload omitted the count. Missing is not zero. */
  availableCards: number | null;
  assignedDigital: number | null;
  assignedPhysical: number | null;
  stockStatus: string;
  lowStockThreshold: number | null;
  pendingRequests: number | null;
  pendingWithoutStock: number | null;
  hasPotentialShortage: boolean | null;
}

/** One inventory catalog card. QR is never included. */
export interface InventoryCard {
  id: string;
  cardNumber: string;
  merchantId: string;
  planId: string;
  batchId: string | null;
  status: CardStatus;
  assignment: 'digital' | 'physical' | 'unassigned' | null;
  assigned: boolean | null;
  createdAt: string;
  /** Only when the catalog row carries the holder's name. */
  customerName?: string | null;
}

export type OfferVersionStatus = 'current' | 'previous' | 'published' | 'draft';

export interface OfferVersionView {
  versionNumber: number;
  current: boolean;
  publishedAt: string | null;
  supersededAt: string | null;
  name: Loc;
  description: Loc;
  terms: Loc;
  type: BenefitType;
  percentage: number | null;
  fixedAmount: number | null;
  specialPrice: number | null;
  originalPrice: number | null;
  imageUrl: string | null;
  usageLimitType: UsageLimitType | null;
  usageLimit: number | null;
  availableFrom: string | null;
  availableUntil: string | null;
  daysOfWeek: number | null;
  startTime: string | null;
  endTime: string | null;
  branchIds: string[];
  categoryId: string | null;
  categoryName: Loc | null;
  categoryIsActive: boolean | null;
  /** Present on report rows. Version history names are current category names when this is CurrentCategory. */
  categoryNameSource?: string | null;
  status: OfferVersionStatus;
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
  originalPrice?: number | null;
  imageUrl?: string | null;
  categoryId?: string | null;
  categoryName?: Loc | null;
  categoryIsActive?: boolean | null;
  currentVersionNumber?: number | null;
  draftVersionNumber?: number | null;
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
  originalPrice?: number | null;
  imageUrl?: string | null;
  categoryId?: string | null;
  clearOriginalPrice?: boolean;
  clearImageUrl?: boolean;
  clearCategory?: boolean;
  imageFile?: File | null;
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
  planIds: string[];
  paidSnapshots: UsageGroupSnapshot[];
}

export interface UsageGroupSnapshot {
  id: string;
  userSubscriptionId: string;
  name: Loc;
  usageLimitType: UsageLimitType | null;
  usageLimit: number | null;
  memberCount: number | null;
  snapshottedAt: string;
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
  amount: number | null;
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
  currentPlan?: Loc | null;
  recordedPrice?: number | null;
  recordedDurationDays?: number | null;
  renewalUnavailableReason?: string | null;
  agreementStatus?: string | null;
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
  amount: number | null;
  operation: PaymentOperation;
  channel: PaymentChannel | null;
  status: PaymentStatus;
  performedBy: string;
  date: string;
  canConfirm: boolean;
  /** Present only when the pending-request payload includes a phone. */
  phone?: string;
  planId?: string;
  availableCards?: number | null;
  stockStatus?: string | null;
  /** Plan assignment mode when the payload or the plan record states it. */
  assignmentMode?: AssignmentMode | null;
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
  sourceType?: string | null;
  offerId?: string | null;
  offerVersionId?: string | null;
  cardId?: string | null;
  quantity?: number | null;
}

export interface MerchantProfile {
  id: string;
  businessName: Loc;
  category: number | null;
  categoryName: string;
  logoUrl: string | null;
  coverImageUrl: string | null;
  description: Loc;
  phone: string;
  businessEmail: string;
  website: string | null;
  application: string | null;
  instagram: string | null;
  facebook: string | null;
  cityId: string | null;
  cityName: Loc;
  isCompleted: boolean | null;
}

export interface MerchantProfileInput {
  businessName: Loc;
  category: number;
  logoUrl: string | null;
  coverImageUrl: string | null;
  description: Loc;
  phone: string;
  businessEmail: string;
  website: string | null;
  application: string | null;
  instagram: string | null;
  facebook: string | null;
  cityId: string | null;
  logoFile?: File | null;
  clearLogo?: boolean;
}

export interface MerchantCreateInput {
  fullName: string;
  email: string;
  password: string;
  phoneNumber: string;
  businessName: Loc;
  category: number;
  description: Loc;
  phone: string;
  businessEmail: string;
  website: string | null;
  instagram: string | null;
  facebook: string | null;
  cityId: string | null;
  logoFile?: File | null;
}

export interface CardBatch {
  id: string;
  code: string;
  merchant: Loc;
  plan: Loc;
  quantity: number;
  /** Unsold cards from the batch DTO. Null when the payload omitted the count. */
  eligibleForPrint: number | null;
  createdAt: string;
  createdBy: string;
  /** Null when the batch payload has no export count. */
  exports: number | null;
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
  password?: string;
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
  paymentId?: string | null;
  redemptionId?: string | null;
  /** Historical plan name when the operation payload included one. Null when absent. */
  plan?: Loc | null;
  operationType?: string;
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
  paymentId?: string | null;
  redemptionId?: string | null;
  categoryId?: string | null;
  benefitName?: Loc | null;
  currentPlanName?: string | null;
  planName?: Loc | null;
  sourceType?: string | null;
  offerId?: string | null;
  offerVersionId?: string | null;
  periodBenefitId?: string | null;
  sourcePlanBenefitId?: string | null;
  performedByUserId?: string | null;
  customerId?: string | null;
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
  /** True when the scan payload actually carried a card status. Missing is not Unassigned. */
  cardStatusKnown?: boolean;
  /** Null when the scan payload did not include renewal eligibility. */
  canRenew?: boolean | null;
  renewalUnavailableReason?: string | null;
  remainingDays?: number | null;
  /** Guaranteed benefits from the scan payload. */
  guaranteedBenefits?: PeriodBenefit[];
  /** Dynamic offers from the scan payload. */
  dynamicOffers?: PeriodBenefit[];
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
  /** Current sale price from the plan payload. Null when the plan price was not returned. */
  price: number | null;
  durationDays: number | null;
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
  id?: string;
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
  /** Null when the dashboard field is absent. A real zero stays zero. */
  totalRevenue: number | null;
  /** Null when the dated payments request failed. A successful report may still be zero. */
  todayRevenue: number | null;
  activeSubscriptions: number | null;
  /** Null when the operations report failed. */
  newSubscriptions: number | null;
  renewedSubscriptions: number | null;
  /** Period redemption count from the operations report. Null when that report failed. */
  periodRedemptions: number | null;
  expiredSubscriptions: number | null;
  suspendedSubscriptions: number | null;
  expiringSoon: number | null;
  totalCards: number | null;
  availableCards: number | null;
  soldCards: number | null;
  /** Active assigned cards from the dashboard card population. */
  assignedCards: number | null;
  todayRedemptions: number | null;
  totalRedemptions: number | null;
  pendingRequests: number | null;
  lowStockPlans: number | null;
  /** Count of merchants from GET /api/Merchants. Null when that list was not requested. */
  totalMerchants: number | null;
  series: { date: string; sales: number; renewals: number; redemptions: number }[];
  merchants: { name: Loc; revenue: number; subscriptions: number; redemptions: number }[];
  branches: { name: Loc; revenue: number | null; subscriptions: number | null; redemptions: number | null }[];
  cardStatuses: { status: CardStatus; count: number | null }[];
  benefitUsage: { name: Loc; type: BenefitType | null; count: number | null }[];
  cashiers: { name: string; activations: number | null; renewals: number | null; redemptions: number | null }[];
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
  /** Period counts from GET /cashier/summary. Null when the field was absent. */
  activations: number | null;
  confirmations: number | null;
  newSubscriptions: number | null;
  renewals: number | null;
  redemptions: number | null;
  /** Summary has no recorded payment total. Always null unless a later contract adds one. */
  recordedPayments: number | null;
  merchant: Loc;
  branches: { id: string; name: Loc }[];
  dateNote: string;
  plans: Plan[];
  plansOk: boolean;
  inventory: InventoryPlan[];
  inventoryOk: boolean;
  recent: CashierTransaction[];
  recentOk: boolean;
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
  | 'offerVersionUsage'
  | 'sharedUsage'
  | 'operations'
  | 'integrations'
  | 'expiring';

export interface ReportColumn {
  key: string;
  label: Loc;
  kind: 'text' | 'number' | 'money' | 'date' | 'loc';
}

export type ReportCell = string | number | Loc | null;

export interface ReportSection {
  title: Loc;
  note?: Loc;
  columns: ReportColumn[];
  rows: Record<string, ReportCell>[];
}

export interface ReportResult {
  columns: ReportColumn[];
  rows: Record<string, ReportCell>[];
  summary: { label: Loc; value: number | string; kind: 'number' | 'money' }[];
  title?: Loc;
  note?: string;
  noteKey?: string;
  sections?: ReportSection[];
  page?: number;
  pageSize?: number;
  total?: number | null;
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
  recordedPrice?: number | null;
  recordedDurationDays?: number | null;
  renewalUnavailableReason?: string | null;
  /** False when this membership has no card. A real Unassigned card stays true. */
  cardLinked?: boolean;
  merchantId?: string | null;
  agreementStatus?: string | null;
  requestedAt?: string | null;
  coverUrl?: string | null;
  accent?: string | null;
  /** Current plan price from the subscription payload. Not a recorded payment. */
  listedPrice?: number | null;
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
  recordedDurationDays?: number | null;
  renewedFromSubscriptionId?: string | null;
  nextSubscriptionId?: string | null;
}

export interface CatalogMerchant {
  id: string;
  name: Loc;
  category: string;
  city: string;
  logoUrl: string | null;
  coverUrl?: string | null;
  description?: Loc;
  phone?: string;
  branches?: { id: string; name: Loc }[];
}

export interface CatalogOffer {
  id?: string;
  status?: OfferStatusName;
  audience?: OfferAudienceName;
  audienceEffectiveAt?: string | null;
  appliesToAllPlans?: boolean;
  offerVersionId?: string | null;
  versionNumber?: number | null;
  name: Loc;
  description: Loc;
  terms?: Loc;
  type: BenefitType;
  usageLimitType: UsageLimitType;
  usageLimit: number | null;
  availableFrom: string | null;
  availableUntil: string | null;
  daysOfWeek: number | null;
  startTime: string | null;
  endTime: string | null;
  eligibleBranchIds?: string[];
  originalPrice?: number | null;
  specialPrice?: number | null;
  percentage?: number | null;
  fixedAmount?: number | null;
  imageUrl?: string | null;
  categoryId?: string | null;
  categoryName?: Loc | null;
  categoryIsActive?: boolean | null;
  categorySortOrder?: number | null;
  sharedUsageRules?: SharedUsageRule[];
}

export interface CatalogPlan extends Plan {
  offers: CatalogOffer[];
}

export interface AccountProfile {
  name: string;
  email: string;
  phone: string;
}

export interface SubscriptionCategory {
  id: string;
  merchantId: string;
  name: Loc;
  description: Loc;
  sortOrder: number;
  isActive: boolean;
  imageUrl: string | null;
  createdAt: string;
  updatedAt: string | null;
}

export interface SubscriptionCategoryInput {
  merchantId: string;
  name: Loc;
  description: Loc;
  sortOrder: number;
  isActive: boolean;
  imageUrl?: string | null;
  clearImageUrl?: boolean;
  imageFile?: File | null;
}

export interface CustomerHistoryQuery {
  merchantId?: string;
  cardId?: string;
  subscriptionId?: string;
  sourceType?: string;
  dateFrom?: string;
  dateTo?: string;
  isCancelled?: boolean;
  page: number;
  pageSize: number;
}

export interface CustomerRedemptionHistory {
  redemptionId: string;
  subscriptionId: string;
  merchant: Loc;
  branch: Loc;
  plan: Loc;
  benefit: Loc;
  sourceType: string | null;
  offerId: string | null;
  offerVersionId: string | null;
  cardId: string | null;
  cardNumber: string | null;
  originalPrice: number | null;
  specialPrice: number | null;
  quantity: number | null;
  redeemedAt: string;
  isCancelled: boolean;
  cancelledAt: string | null;
}

export interface CustomerPaymentHistory {
  paymentId: string;
  subscriptionId: string;
  merchant: Loc;
  plan: Loc;
  branch: Loc;
  cardId: string | null;
  cardNumber: string | null;
  amount: number | null;
  operationType: string;
  paidAt: string;
}

export interface CustomerPeriodHistory {
  subscriptionId: string;
  subscriptionPeriodId: string | null;
  merchant: Loc;
  plan: Loc;
  cardId: string | null;
  cardNumber: string | null;
  startsAt: string | null;
  endsAt: string | null;
  recordedPrice: number | null;
  recordedDurationDays: number | null;
  status: string;
  agreementStatus: string | null;
  renewedFromSubscriptionId: string | null;
  nextSubscriptionId: string | null;
  payments: CustomerPaymentHistory[];
}

import { Injectable } from '@angular/core';
import { AccountProfile, CatalogMerchant, CatalogPlan, CustomerHistoryQuery, CustomerRedemptionHistory } from '../models';
import { Observable, of } from 'rxjs';
import { addDays, cairoDate } from '../dates';
import { ApiError, ApiErrorCode, ScopeQuery, SubscriptionsApi, asApiError } from '../api';
import { I18nService } from '../i18n.service';
import {
  AUDIT_FAMILY_OPS,
  ActivationInput,
  ActivationQuote,
  ActivationResult,
  AdminOverview,
  ApiMessage,
  AuditEntry,
  BatchExport,
  BenefitStatus,
  BranchInput,
  BranchRecord,
  CardBatch,
  CashierAccount,
  CashierInput,
  CashierOverview,
  CashierTransaction,
  Customer,
  CustomerDetail,
  CustomerLookup,
  Eligibility,
  ListQuery,
  Lookups,
  Loc,
  MemberCard,
  MemberSubscription,
  OpResult,
  Page,
  PaidPeriod,
  Payment,
  PeriodBenefit,
  PhoneIssue,
  PhysicalCard,
  Plan,
  PlanInput,
  RecentOperation,
  RedeemInput,
  RedeemResult,
  Redemption,
  RenewalQuote,
  RenewalResult,
  ReportColumn,
  ReportResult,
  ReportType,
  ScanResult,
  ScanState,
  SessionProfile,
  SubRole,
  SubscriptionDetail,
  SubscriptionRow,
  TempPassword,
} from '../models';
import {
  ADMIN_ID,
  ADMIN_NAME,
  CardRec,
  CashierRec,
  CustRec,
  Db,
  ME_CASHIER,
  ME_MERCHANT,
  PayRec,
  PeriodBenefitRec,
  PeriodRec,
  PlanRec,
  RedRec,
  SubRec,
  at,
  audit,
  buildDb,
  newPeriod,
  usageWindow,
  usedIn,
} from './mock-db';

const PHONE_PATTERN = /^(\+?20|0)1[0125]\d{8}$/;
const CARD_PATTERN = /^[A-Z0-9-]{4,24}$/;

/** Card numbers keep their hyphen (BH-000001); only spacing and Arabic-Indic digits are normalised. */
function cardKey(value: string): string {
  return value
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/\s+/g, '')
    .toUpperCase();
}

function digits(value: string): string {
  return value
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\s\-()]/g, '');
}

function dayOf(iso: string): string {
  return cairoDate(new Date(iso));
}

function between(day: string, from?: string, to?: string): boolean {
  return (!from || day >= from) && (!to || day <= to);
}

function diffDays(a: string, b: string): number {
  return Math.round((new Date(`${b}T00:00:00Z`).getTime() - new Date(`${a}T00:00:00Z`).getTime()) / 86400000);
}

function text(query: ListQuery, key: string): string | undefined {
  const value = query[key];
  return typeof value === 'string' && value && value !== 'all' ? value : undefined;
}

function page<T>(rows: T[], query: ListQuery): Page<T> {
  const size = query.pageSize || 10;
  const start = ((query.page || 1) - 1) * size;
  return { items: rows.slice(start, start + size), total: rows.length };
}

/**
 * Preview implementation of `SubscriptionsApi`. Everything the Backend will decide (eligibility, dates,
 * status transitions, Cairo-day rules, idempotency) is decided here, so the UI only renders flags and messages.
 */
@Injectable()
export class SubscriptionsMockApi extends SubscriptionsApi {
  private readonly db: Db = buildDb();
  private role: SubRole = 'superAdmin';
  private readonly idem = new Map<string, unknown>();

  constructor(private readonly i18n: I18nService) {
    super();
  }

  // ───────────────────────────── plumbing ─────────────────────────────

  private reply<T>(work: () => T): Observable<T> {
    const delay = 260 + Math.floor(Math.random() * 380);
    return new Observable<T>((subscriber) => {
      const timer = window.setTimeout(() => {
        try {
          subscriber.next(work());
          subscriber.complete();
        } catch (error) {
          subscriber.error(asApiError(error));
        }
      }, delay);
      return () => window.clearTimeout(timer);
    });
  }

  private fail(code: ApiErrorCode, key: string, status = 400): never {
    throw new ApiError(code, this.i18n.t(key), status);
  }

  private get today(): string {
    return cairoDate();
  }

  private get isCashier(): boolean {
    return this.role === 'cashier';
  }

  private get isMerchant(): boolean {
    return this.role === 'merchant';
  }

  private get isCustomer(): boolean {
    return this.role === 'customer';
  }

  private get me(): CashierRec {
    return this.db.cashiers.find((item) => item.id === ME_CASHIER) as CashierRec;
  }

  private get merchantManagerName(): string {
    return `${this.merchantName(ME_MERCHANT).en} Manager`;
  }

  /** The merchant a cashier or merchant account is bound to; null for the Super Admin. */
  private get ownMerchant(): string | null {
    return this.isCashier ? this.me.merchantId : this.isMerchant ? ME_MERCHANT : null;
  }

  private get actor(): { id: string; name: string } {
    if (this.isCashier) {
      return { id: this.me.id, name: this.me.name };
    }
    return this.isMerchant ? { id: 'merchant', name: this.merchantManagerName } : { id: ADMIN_ID, name: ADMIN_NAME };
  }

  /** Management endpoints: Super Admin, or a merchant on its own data. */
  private adminOnly(): void {
    if (this.isCashier || this.isCustomer) {
      this.fail('FORBIDDEN', 'msg.FORBIDDEN', 403);
    }
  }

  private superOnly(): void {
    if (this.role !== 'superAdmin') {
      this.fail('FORBIDDEN', 'msg.FORBIDDEN', 403);
    }
  }

  private staffOnly(): void {
    if (this.isCustomer) {
      this.fail('FORBIDDEN', 'msg.FORBIDDEN', 403);
    }
  }

  private cashierMustBeActive(): void {
    this.staffOnly();
    if (this.isCashier && !this.me.enabled) {
      this.fail('INACTIVE_CASHIER', 'msg.INACTIVE_CASHIER', 403);
    }
  }

  private visibleMerchant(merchantId: string | undefined): string | undefined {
    return this.ownMerchant ?? merchantId;
  }

  private foreign(merchantId: string): boolean {
    return !!this.ownMerchant && merchantId !== this.ownMerchant;
  }

  private allowedBranch(branchId: string): boolean {
    if (this.isCashier) {
      return this.me.branchIds.includes(branchId);
    }
    const branch = this.db.branches.find((item) => item.id === branchId);
    return !!branch && !this.foreign(branch.merchantId);
  }

  private nextId(head: string): string {
    return `${head}${(this.db.seq += 1)}`;
  }

  // ───────────────────────────── lookups of records ─────────────────────────────

  private planRec(id: string): PlanRec {
    return this.db.plans.find((item) => item.id === id) as PlanRec;
  }

  private merchantName(id: string): Loc {
    return this.db.merchants.find((item) => item.id === id)?.name ?? { ar: '—', en: '—' };
  }

  private branchName(id: string): Loc {
    return this.db.branches.find((item) => item.id === id)?.name ?? { ar: '—', en: '—' };
  }

  private cust(id: string): CustRec {
    return this.db.customers.find((item) => item.id === id) as CustRec;
  }

  private cardRec(id: string): CardRec {
    const card = this.db.cards.find((item) => item.id === id);
    if (!card || this.foreign(card.merchantId)) {
      this.fail('NOT_FOUND', 'msg.NOT_FOUND', 404);
    }
    return card;
  }

  private subRec(id: string): SubRec {
    const sub = this.db.subs.find((item) => item.id === id);
    if (!sub || this.foreign(sub.merchantId)) {
      this.fail('NOT_FOUND', 'msg.NOT_FOUND', 404);
    }
    return sub;
  }

  private cardOfSub(sub: SubRec): CardRec {
    return this.db.cards.find((item) => item.id === sub.cardId) as CardRec;
  }

  // ───────────────────────────── rules (Backend stand-in) ─────────────────────────────

  private startOf(sub: SubRec): string {
    return sub.periods[0].start;
  }

  private endOf(sub: SubRec): string {
    return sub.periods[sub.periods.length - 1].end;
  }

  /** The period in use today; a subscription that has not started shows its first period. */
  private periodNow(sub: SubRec): PeriodRec {
    const today = this.today;
    return (
      sub.periods.find((period) => period.start <= today && period.end >= today) ??
      sub.periods.find((period) => period.start > today) ??
      sub.periods[sub.periods.length - 1]
    );
  }

  /** Balance and availability of one period benefit (Backend stand-in: the UI never computes this). */
  private benefitView(sub: SubRec, period: PeriodRec, item: PeriodBenefitRec): PeriodBenefit {
    const today = this.today;
    const def = item.def;
    const card = this.cardOfSub(sub);
    const unlimited = def.usageLimitType === 'unlimited';
    const window = usageWindow(def, period, today);
    const used = usedIn(this.db, item.id, unlimited ? period : window);
    const remaining = unlimited ? null : Math.max(0, (def.usageLimit ?? 0) - used);
    let status: BenefitStatus = 'available';
    let message = '';
    let nextAvailableAt: string | null = null;
    if (sub.status === 'suspended') {
      status = 'suspended';
      message = this.i18n.t('msg.SUBSCRIPTION_SUSPENDED');
    } else if (sub.status === 'expired' || sub.status === 'terminated' || period.end < today) {
      status = 'expired';
      message = this.i18n.t('msg.SUBSCRIPTION_EXPIRED', { date: this.i18n.date(period.end) });
    } else if (period.start > today || sub.status === 'notStarted') {
      status = 'unavailable';
      message = this.i18n.t('msg.SUBSCRIPTION_NOT_STARTED', { date: this.i18n.date(period.start) });
    } else if (card.status !== 'active') {
      status = 'unavailable';
      message = this.reasonsFor(card, sub)[0]?.message ?? this.i18n.t('msg.BENEFIT_UNAVAILABLE');
    } else if (remaining === 0) {
      status = def.usageLimitType === 'daily' ? 'usedToday' : 'limitReached';
      message = this.i18n.t(def.usageLimitType === 'daily' ? 'msg.BENEFIT_USED_TODAY' : 'msg.LIMIT_REACHED');
      const next = addDays(window.end, 1);
      nextAvailableAt = def.usageLimitType !== 'perSubscription' && next <= period.end ? at(next, 0) : null;
    }
    const last = this.db.redemptions.find((red) => red.periodBenefitId === item.id && red.status === 'completed');
    return {
      periodBenefitId: item.id,
      planBenefitId: item.planBenefitId,
      name: def.name,
      description: def.description,
      type: def.type,
      percentage: def.percentage,
      fixedAmount: def.fixedAmount,
      usageLimitType: def.usageLimitType,
      usageLimit: def.usageLimit,
      used,
      remaining,
      status,
      canUse: status === 'available',
      windowStart: unlimited ? null : window.start,
      windowEnd: unlimited ? null : window.end,
      nextAvailableAt,
      lastUsedAt: last?.at ?? null,
      message,
    };
  }

  private benefitsOf(sub: SubRec, period: PeriodRec = this.periodNow(sub)): PeriodBenefit[] {
    return period.benefits.map((item) => this.benefitView(sub, period, item));
  }

  private findPeriodBenefit(sub: SubRec, periodBenefitId: string): { period: PeriodRec; item: PeriodBenefitRec } | null {
    for (const period of sub.periods) {
      const item = period.benefits.find((row) => row.id === periodBenefitId);
      if (item) {
        return { period, item };
      }
    }
    return null;
  }

  private flagsFor(card: CardRec, sub: SubRec | null): Eligibility {
    const plan = this.planRec(card.planId);
    const none: Eligibility = {
      canActivate: false,
      canRenew: false,
      canRedeem: false,
      canSuspend: false,
      canResume: false,
      canTerminate: false,
      canBlockCard: false,
      canUnblockCard: false,
      canBlockAndSuspend: false,
      canReplaceCard: false,
    };
    if (card.status === 'unassigned') {
      return { ...none, canActivate: plan.active };
    }
    if (!sub) {
      return none;
    }
    const live = sub.status !== 'terminated';
    const cardOk = card.status === 'active' || card.status === 'expired';
    return {
      canActivate: false,
      canRenew: cardOk && plan.active && (sub.status === 'active' || sub.status === 'expired' || sub.status === 'notStarted'),
      canRedeem: card.status === 'active' && sub.status === 'active' && this.benefitsOf(sub).some((item) => item.canUse),
      canSuspend: live && (sub.status === 'active' || sub.status === 'notStarted'),
      canResume: sub.status === 'suspended',
      canTerminate: live,
      canBlockCard: cardOk,
      canUnblockCard: card.status === 'blocked',
      canBlockAndSuspend: cardOk && (sub.status === 'active' || sub.status === 'notStarted'),
      canReplaceCard: live && (card.status === 'active' || card.status === 'blocked' || card.status === 'expired'),
    };
  }

  private reasonsFor(card: CardRec, sub: SubRec | null): ApiMessage[] {
    const list: ApiMessage[] = [];
    const add = (code: string) => list.push({ code, message: this.i18n.t(`msg.${code}`) });
    const plan = this.planRec(card.planId);
    if (card.status === 'unassigned' && !plan.active) {
      add('INACTIVE_PLAN');
    }
    if (card.status === 'blocked') {
      add('CARD_BLOCKED');
    }
    if (card.status === 'replaced') {
      add('CARD_REPLACED');
    }
    if (card.status === 'disabled') {
      add('CARD_DISABLED');
    }
    if (card.status === 'revoked') {
      add('CARD_REVOKED');
    }
    if (sub) {
      if (sub.status === 'expired') {
        list.push({ code: 'SUBSCRIPTION_EXPIRED', message: this.i18n.t('msg.SUBSCRIPTION_EXPIRED', { date: this.i18n.date(this.endOf(sub)) }) });
      }
      if (sub.status === 'suspended') {
        add('SUBSCRIPTION_SUSPENDED');
      }
      if (sub.status === 'terminated') {
        add('SUBSCRIPTION_TERMINATED');
      }
      if (sub.status === 'notStarted') {
        list.push({ code: 'SUBSCRIPTION_NOT_STARTED', message: this.i18n.t('msg.SUBSCRIPTION_NOT_STARTED', { date: this.i18n.date(this.startOf(sub)) }) });
      }
      if (sub.status === 'active' && card.status === 'active' && !this.benefitsOf(sub).some((item) => item.canUse)) {
        add('NO_BENEFIT_AVAILABLE');
      }
      if (!plan.active && (sub.status === 'active' || sub.status === 'expired')) {
        add('INACTIVE_PLAN_RENEWAL');
      }
    }
    return list;
  }

  private errorCodeFor(reasons: ApiMessage[]): ApiError {
    const first = reasons[0];
    const map: Record<string, ApiErrorCode> = {
      INACTIVE_PLAN: 'INACTIVE_PLAN',
      INACTIVE_PLAN_RENEWAL: 'INACTIVE_PLAN',
      CARD_BLOCKED: 'CARD_BLOCKED',
      CARD_REPLACED: 'CARD_REPLACED',
      SUBSCRIPTION_EXPIRED: 'SUBSCRIPTION_EXPIRED',
      SUBSCRIPTION_SUSPENDED: 'SUBSCRIPTION_SUSPENDED',
      SUBSCRIPTION_TERMINATED: 'SUBSCRIPTION_TERMINATED',
      NO_BENEFIT_AVAILABLE: 'BENEFIT_UNAVAILABLE',
    };
    return new ApiError(map[first?.code ?? ''] ?? 'CONFLICT', first?.message ?? this.i18n.t('msg.CONFLICT'), 409);
  }

  private statusOnTime(sub: SubRec): PaidPeriod[] {
    const today = this.today;
    return sub.periods.map((period) => ({
      id: period.id,
      startDate: period.start,
      endDate: period.end,
      amount: period.amount,
      kind: period.end < today ? 'previous' : period.start > today ? 'future' : 'current',
      benefits: this.benefitsOf(sub, period),
    }));
  }

  private log(
    operation: string,
    card: CardRec | null,
    sub: SubRec | null,
    previous: string | null,
    next: string | null,
    reason: string | null,
    branchId?: string,
  ): void {
    const merchantId = card?.merchantId ?? sub?.merchantId;
    audit(this.db, {
      operation,
      merchant: merchantId ? this.merchantName(merchantId) : null,
      branch: branchId ? this.branchName(branchId) : null,
      customerName: sub ? this.cust(sub.customerId).name : null,
      cardNumber: card?.number ?? null,
      subscriptionRef: sub?.id ?? null,
      performedBy: this.actor.name,
      previousStatus: previous,
      newStatus: next,
      reason,
      at: new Date().toISOString(),
    });
    this.db.audit.sort((a, b) => b.at.localeCompare(a.at));
  }

  // ───────────────────────────── view builders ─────────────────────────────

  private cardView(card: CardRec): PhysicalCard {
    const sub = card.subId ? (this.db.subs.find((item) => item.id === card.subId) ?? null) : null;
    const current = sub && sub.cardId === card.id ? sub : null;
    return {
      id: card.id,
      cardNumber: card.number,
      merchantId: card.merchantId,
      merchant: this.merchantName(card.merchantId),
      plan: this.planRec(card.planId).name,
      customerName: sub ? this.cust(sub.customerId).name : null,
      customerId: sub?.customerId ?? null,
      subscriptionId: card.subId,
      status: card.status,
      createdAt: card.createdAt,
      activationDate: card.activationDate,
      expirationDate: sub ? this.endOf(sub) : null,
      batchCode: this.db.batches.find((item) => item.id === card.batchId)?.code ?? '',
      assignment: null,
      flags: this.flagsFor(card, current),
    };
  }

  private subRow(sub: SubRec): SubscriptionRow {
    const card = this.cardOfSub(sub);
    const customer = this.cust(sub.customerId);
    const plan = this.planRec(sub.planId);
    const flags = this.flagsFor(card, sub);
    return {
      id: sub.id,
      planId: sub.planId,
      customerId: customer.id,
      customerName: customer.name,
      phone: customer.phone,
      merchantId: sub.merchantId,
      merchant: this.merchantName(sub.merchantId),
      plan: plan.name,
      planStatus: plan.active ? 'active' : 'inactive',
      cardNumber: card.number,
      cardStatus: card.status,
      startDate: this.startOf(sub),
      endDate: this.endOf(sub),
      remainingDays: Math.max(0, diffDays(this.today, this.endOf(sub)) + (this.endOf(sub) >= this.today ? 1 : 0)),
      paidAmount: sub.periods.reduce((sum, period) => sum + period.amount, 0),
      status: sub.status,
      flags,
    };
  }

  private planView(plan: PlanRec): Plan {
    return {
      id: plan.id,
      merchantId: plan.merchantId,
      merchant: this.merchantName(plan.merchantId),
      name: plan.name,
      description: plan.description,
      durationDays: plan.durationDays,
      price: plan.price,
      benefits: [...plan.benefits].sort((a, b) => a.sortOrder - b.sortOrder).map((item) => ({ ...item })),
      status: plan.active ? 'active' : 'inactive',
      assignmentMode: 'both',
      lowStockThreshold: 0,
      activeSubscriptions: this.db.subs.filter((sub) => sub.planId === plan.id && sub.status === 'active').length,
      createdAt: plan.createdAt,
    };
  }

  private customerView(customer: CustRec): Customer {
    // A merchant or cashier never learns about the customer's subscriptions with other merchants.
    const subs = this.db.subs.filter((sub) => sub.customerId === customer.id && !this.foreign(sub.merchantId));
    const merchantIds = [...new Set(subs.map((sub) => sub.merchantId))];
    return {
      id: customer.id,
      name: customer.name,
      phone: customer.phone,
      merchants: merchantIds.map((id) => this.merchantName(id)),
      subscriptionsCount: subs.length,
      cardsCount: this.db.cards.filter((card) => card.customerId === customer.id && !this.foreign(card.merchantId)).length,
      createdAt: customer.createdAt,
    };
  }

  private payView(pay: PayRec): Payment {
    const sub = this.db.subs.find((item) => item.id === pay.subId) as SubRec;
    const card = this.cardOfSub(sub);
    const staff = this.db.cashiers.find((item) => item.id === pay.byId);
    return {
      id: pay.id,
      reference: pay.ref,
      customerName: this.cust(sub.customerId).name,
      merchant: this.merchantName(sub.merchantId),
      branch: this.branchName(pay.branchId),
      subscriptionId: sub.id,
      plan: this.planRec(sub.planId).name,
      cardNumber: card.number,
      amount: pay.amount,
      operation: pay.op,
      channel: pay.channel,
      status: pay.status,
      performedBy: staff?.name ?? ADMIN_NAME,
      date: pay.at,
      canConfirm: pay.status === 'pending',
    };
  }

  private redView(red: RedRec): Redemption {
    const sub = this.db.subs.find((item) => item.id === red.subId) as SubRec;
    const card = this.cardOfSub(sub);
    const staff = this.db.cashiers.find((item) => item.id === red.byId);
    const def = this.findPeriodBenefit(sub, red.periodBenefitId)?.item.def ?? null;
    return {
      id: red.id,
      customerName: this.cust(sub.customerId).name,
      merchant: this.merchantName(sub.merchantId),
      branch: this.branchName(red.branchId),
      plan: this.planRec(sub.planId).name,
      cardNumber: card.number,
      subscriptionId: sub.id,
      benefit: def?.name ?? null,
      benefitType: def?.type ?? null,
      at: red.at,
      performedBy: staff?.name ?? (red.byId === 'merchant' ? this.merchantManagerName : ADMIN_NAME),
      status: red.status,
      cancelReason: red.cancelReason,
      canCancel: red.status === 'completed' && dayOf(red.at) === this.today && !this.isCashier,
    };
  }

  private benefitNameOf(red: RedRec): Loc | null {
    const sub = this.db.subs.find((item) => item.id === red.subId);
    return sub ? (this.findPeriodBenefit(sub, red.periodBenefitId)?.item.def.name ?? null) : null;
  }

  private cashierView(row: CashierRec): CashierAccount {
    const branches = row.branchIds.map((id) => ({ id, name: this.branchName(id) }));
    return {
      id: row.id,
      name: row.name,
      login: row.login,
      merchantId: row.merchantId,
      merchant: this.merchantName(row.merchantId),
      branches,
      accountStatus: row.enabled ? 'enabled' : 'disabled',
      assignmentStatus: branches.length ? 'assigned' : 'unassigned',
      createdAt: row.createdAt,
    };
  }

  private scanOf(card: CardRec | null, query: string): ScanResult {
    const empty: Eligibility = {
      canActivate: false, canRenew: false, canRedeem: false, canSuspend: false, canResume: false, canTerminate: false,
      canBlockCard: false, canUnblockCard: false, canBlockAndSuspend: false, canReplaceCard: false,
    };
    if (!card || this.foreign(card.merchantId)) {
      return {
        query,
        outcome: 'notAllowed',
        reason: null,
        reasonName: 'InvalidCard',
        message: this.i18n.t('msg.INVALID_CARD'),
        states: ['invalid'],
        flags: empty,
        messages: [{ code: 'INVALID_CARD', message: this.i18n.t('msg.INVALID_CARD') }],
        card: null,
        subscription: null,
        plan: null,
        customer: null,
        endsAt: '',
        benefits: [],
        redemption: null,
        redeemedBenefit: null,
      };
    }
    const sub = card.subId ? (this.db.subs.find((item) => item.id === card.subId) ?? null) : null;
    const live = sub && sub.cardId === card.id ? sub : null;
    const states: ScanState[] = [];
    if (card.status === 'unassigned') {
      states.push('unassigned');
    }
    if (card.status === 'disabled') {
      states.push('disabled');
    }
    if (card.status === 'replaced') {
      states.push('replaced');
    }
    if (card.status === 'blocked') {
      states.push('blocked');
    }
    if (card.status === 'revoked') {
      states.push('revoked');
    }
    if (live) {
      if (live.status === 'active') {
        states.push('active');
      }
      if (live.status === 'notStarted') {
        states.push('notStarted');
      }
      if (live.status === 'expired') {
        states.push('expired');
      }
      if (live.status === 'suspended') {
        states.push('suspended');
      }
      if (live.status === 'terminated') {
        states.push('terminated');
      }
    }
    return {
      query,
      outcome: 'info',
      reason: null,
      reasonName: '',
      message: '',
      states,
      flags: this.flagsFor(card, live),
      messages: this.reasonsFor(card, live),
      card: this.cardView(card),
      subscription: live ? this.subRow(live) : null,
      plan: this.planView(this.planRec(card.planId)),
      customer: live ? this.customerView(this.cust(live.customerId)) : null,
      endsAt: live ? this.endOf(live) : '',
      benefits: live ? this.benefitsOf(live) : [],
      redemption: null,
      redeemedBenefit: null,
    };
  }

  /** Registers one use of a period benefit after every Backend check. */
  private registerUse(sub: SubRec, card: CardRec, branchId: string, periodBenefitId: string): { red: RedRec; benefit: PeriodBenefit } {
    const found = this.findPeriodBenefit(sub, periodBenefitId);
    if (!found) {
      this.fail('BENEFIT_UNAVAILABLE', 'msg.BENEFIT_NOT_FOUND', 404);
    }
    const before = this.benefitView(sub, found.period, found.item);
    if (!before.canUse) {
      throw new ApiError(before.status === 'usedToday' || before.status === 'limitReached' ? 'LIMIT_REACHED' : 'BENEFIT_UNAVAILABLE', before.message || this.i18n.t('msg.BENEFIT_UNAVAILABLE'), 409);
    }
    const red: RedRec = {
      id: this.nextId('red'),
      subId: sub.id,
      periodBenefitId,
      branchId,
      at: new Date().toISOString(),
      byId: this.actor.id,
      status: 'completed',
      cancelReason: null,
    };
    this.db.redemptions.unshift(red);
    this.log('registerRedemption', card, sub, 'available', 'redeemed', null, branchId);
    return { red, benefit: this.benefitView(sub, found.period, found.item) };
  }

  private checkBranch(branchId: string, merchantId: string): void {
    if (!branchId || branchId === 'all') {
      this.fail('BRANCH_REQUIRED', 'msg.BRANCH_REQUIRED', 422);
    }
    const branch = this.db.branches.find((item) => item.id === branchId);
    if (!branch || branch.merchantId !== merchantId || !this.allowedBranch(branchId)) {
      this.fail('FORBIDDEN', 'msg.BRANCH_NOT_ALLOWED', 403);
    }
    if (!branch.active) {
      this.fail('INACTIVE_BRANCH', 'msg.INACTIVE_BRANCH', 409);
    }
  }

  // ───────────────────────────── session & reference data ─────────────────────────────

  override profile(role: SubRole): Observable<SessionProfile> {
    this.role = role;
    return this.reply(() => {
      if (role === 'cashier') {
        const me = this.me;
        return {
          id: me.id,
          name: me.name,
          role,
          merchant: this.merchantName(me.merchantId),
          merchantId: me.merchantId,
          branches: me.branchIds.map((id) => ({ id, name: this.branchName(id) })),
        };
      }
      if (role === 'merchant') {
        return {
          id: 'merchant',
          name: this.merchantManagerName,
          role,
          merchant: this.merchantName(ME_MERCHANT),
          merchantId: ME_MERCHANT,
          branches: this.db.branches.filter((item) => item.merchantId === ME_MERCHANT && item.active).map((item) => ({ id: item.id, name: item.name })),
        };
      }
      if (role === 'customer') {
        const customer = this.cust(this.db.meCustomer);
        return { id: customer.id, name: customer.name, role, merchant: null, merchantId: null, branches: [] };
      }
      return { id: ADMIN_ID, name: ADMIN_NAME, role, merchant: null, merchantId: null, branches: [] };
    });
  }

  override lookups(): Observable<Lookups> {
    return this.reply(() => {
      this.staffOnly();
      const own = this.ownMerchant;
      const cashier = this.isCashier ? this.me : null;
      return {
        merchants: this.db.merchants.filter((item) => !own || item.id === own),
        branches: this.db.branches
          .filter((item) => !own || item.merchantId === own)
          .filter((item) => !cashier || cashier.branchIds.includes(item.id))
          .map(({ id, merchantId, name, active }) => ({ id, merchantId, name, active })),
        plans: this.db.plans.filter((item) => !own || item.merchantId === own).map((item) => ({ id: item.id, merchantId: item.merchantId, name: item.name })),
        staff: this.db.cashiers
          .filter((item) => !own || item.merchantId === own)
          .filter((item) => !cashier || item.id === cashier.id)
          .map((item) => ({ id: item.id, name: item.name, merchantId: item.merchantId })),
      };
    });
  }

  override samples(): Observable<{ label: string; value: string }[]> {
    return of(this.db.samples.filter((item) => item.value));
  }

  // ───────────────────────────── overview ─────────────────────────────

  override adminOverview(scope: ScopeQuery): Observable<AdminOverview> {
    return this.reply(() => {
      this.adminOnly();
      const scopeMerchant = this.visibleMerchant(scope.merchantId);
      const inM = (merchantId: string) => !scopeMerchant || scopeMerchant === merchantId;
      const pays = this.db.payments.filter((pay) => {
        const sub = this.db.subs.find((item) => item.id === pay.subId) as SubRec;
        return pay.status === 'confirmed' && inM(sub.merchantId) && (!scope.branchId || pay.branchId === scope.branchId) && between(dayOf(pay.at), scope.from, scope.to);
      });
      const subsIn = this.db.subs.filter((sub) => inM(sub.merchantId));
      const cardsIn = this.db.cards.filter((card) => inM(card.merchantId));
      const reds = this.db.redemptions.filter((red) => {
        const sub = this.db.subs.find((item) => item.id === red.subId) as SubRec;
        return red.status === 'completed' && inM(sub.merchantId) && (!scope.branchId || red.branchId === scope.branchId);
      });
      const sum = (rows: PayRec[]) => rows.reduce((total, pay) => total + pay.amount, 0);
      const days: string[] = [];
      for (let day = scope.from ?? addDays(this.today, -29); day <= (scope.to ?? this.today) && days.length < 62; day = addDays(day, 1)) {
        days.push(day);
      }
      const merchants = this.db.merchants.filter((item) => inM(item.id));
      const branches = this.db.branches.filter((item) => inM(item.merchantId) && (!scope.branchId || item.id === scope.branchId));
      const subMerchant = (subId: string) => (this.db.subs.find((item) => item.id === subId) as SubRec).merchantId;
      const redsInRange = reds.filter((red) => between(dayOf(red.at), scope.from, scope.to));
      const usage = new Map<string, { name: Loc; type: PeriodBenefit['type'] | null; count: number }>();
      redsInRange.forEach((red) => {
        const sub = this.db.subs.find((item) => item.id === red.subId) as SubRec;
        const def = this.findPeriodBenefit(sub, red.periodBenefitId)?.item.def;
        const key = def ? `${sub.planId}:${def.id}` : 'unknown';
        const row = usage.get(key) ?? { name: def?.name ?? { ar: '—', en: '—' }, type: def?.type ?? null, count: 0 };
        row.count += 1;
        usage.set(key, row);
      });
      const cardStatuses = (['unassigned', 'active', 'expired', 'blocked', 'disabled', 'replaced', 'revoked'] as const).map((status) => ({
        status,
        count: cardsIn.filter((card) => card.status === status).length,
      }));
      const cashiers = this.db.cashiers
        .filter((row) => inM(row.merchantId))
        .map((row) => ({
          name: row.name,
          activations: pays.filter((pay) => pay.byId === row.id && pay.op === 'activation').length,
          renewals: pays.filter((pay) => pay.byId === row.id && pay.op === 'renewal').length,
          redemptions: redsInRange.filter((red) => red.byId === row.id).length,
        }))
        .sort((a, b) => b.redemptions + b.activations - (a.redemptions + a.activations));
      const recent: RecentOperation[] = [
        ...this.db.payments
          .filter((pay) => pay.status === 'confirmed' && inM(subMerchant(pay.subId)) && (!scope.branchId || pay.branchId === scope.branchId))
          .slice(0, 12)
          .map((pay) => {
            const sub = this.db.subs.find((item) => item.id === pay.subId) as SubRec;
            return {
              id: pay.id,
              type: pay.op,
              at: pay.at,
              customerName: this.cust(sub.customerId).name,
              cardNumber: this.cardOfSub(sub).number,
              benefit: null,
              branch: this.branchName(pay.branchId),
              performedBy: this.db.cashiers.find((item) => item.id === pay.byId)?.name ?? ADMIN_NAME,
              amount: pay.amount,
            } as RecentOperation;
          }),
        ...reds.slice(0, 12).map((red) => {
          const sub = this.db.subs.find((item) => item.id === red.subId) as SubRec;
          return {
            id: red.id,
            type: 'redemption',
            at: red.at,
            customerName: this.cust(sub.customerId).name,
            cardNumber: this.cardOfSub(sub).number,
            benefit: this.benefitNameOf(red),
            branch: this.branchName(red.branchId),
            performedBy: this.db.cashiers.find((item) => item.id === red.byId)?.name ?? ADMIN_NAME,
            amount: null,
          } as RecentOperation;
        }),
      ]
        .sort((a, b) => b.at.localeCompare(a.at))
        .slice(0, 10);
      return {
        totalRedemptions: redsInRange.length,
        cardStatuses,
        benefitUsage: [...usage.values()].sort((a, b) => b.count - a.count),
        cashiers,
        recent,
        totalRevenue: sum(pays),
        todayRevenue: sum(pays.filter((pay) => dayOf(pay.at) === this.today)),
        activeSubscriptions: subsIn.filter((sub) => sub.status === 'active').length,
        newSubscriptions: pays.filter((pay) => pay.op === 'activation').length,
        renewedSubscriptions: pays.filter((pay) => pay.op === 'renewal').length,
        periodRedemptions: redsInRange.length,
        expiredSubscriptions: subsIn.filter((sub) => sub.status === 'expired').length,
        suspendedSubscriptions: subsIn.filter((sub) => sub.status === 'suspended').length,
        expiringSoon: subsIn.filter((sub) => sub.status === 'active' && diffDays(this.today, this.endOf(sub)) <= 7 && this.endOf(sub) >= this.today).length,
        totalCards: cardsIn.length,
        availableCards: cardsIn.filter((card) => card.status === 'unassigned').length,
        soldCards: cardsIn.filter((card) => card.status !== 'unassigned' && card.status !== 'disabled').length,
        assignedCards: cardsIn.filter((card) => card.status !== 'unassigned' && card.status !== 'disabled').length,
        todayRedemptions: reds.filter((red) => dayOf(red.at) === this.today).length,
        pendingRequests: subsIn.filter((sub) => sub.status === 'pendingPayment').length,
        lowStockPlans: 0,
        totalMerchants: null,
        series: days.map((date) => ({
          date,
          sales: pays.filter((pay) => dayOf(pay.at) === date && pay.op === 'activation').length,
          renewals: pays.filter((pay) => dayOf(pay.at) === date && pay.op === 'renewal').length,
          redemptions: reds.filter((red) => dayOf(red.at) === date).length,
        })),
        merchants: merchants.map((merchant) => ({
          name: merchant.name,
          revenue: sum(pays.filter((pay) => subMerchant(pay.subId) === merchant.id)),
          subscriptions: subsIn.filter((sub) => sub.merchantId === merchant.id && sub.status === 'active').length,
          redemptions: reds.filter((red) => subMerchant(red.subId) === merchant.id && between(dayOf(red.at), scope.from, scope.to)).length,
        })),
        branches: branches.map((branch) => ({
          name: branch.name,
          revenue: sum(pays.filter((pay) => pay.branchId === branch.id)),
          subscriptions: pays.filter((pay) => pay.branchId === branch.id && pay.op === 'activation').length,
          redemptions: reds.filter((red) => red.branchId === branch.id && between(dayOf(red.at), scope.from, scope.to)).length,
        })),
      };
    });
  }

  override cashierOverview(scope: ScopeQuery): Observable<CashierOverview> {
    return this.reply(() => {
      const me = this.me;
      const today = this.today;
      const branchId = scope.branchId ?? 'all';
      const mine = this.db.payments.filter((pay) => pay.byId === me.id && dayOf(pay.at) === today && (branchId === 'all' || pay.branchId === branchId));
      return {
        activations: mine.filter((pay) => pay.op === 'activation' && pay.status === 'confirmed').length,
        confirmations: mine.filter((pay) => pay.status === 'confirmed' && pay.channel === 'digital').length,
        newSubscriptions: mine.filter((pay) => pay.op === 'activation' && pay.status === 'confirmed').length,
        renewals: mine.filter((pay) => pay.op === 'renewal' && pay.status === 'confirmed').length,
        redemptions: this.db.redemptions.filter((red) => red.byId === me.id && red.status === 'completed' && dayOf(red.at) === today && (branchId === 'all' || red.branchId === branchId)).length,
        recordedPayments: null,
        merchant: this.merchantName(me.merchantId),
        branches: me.branchIds.map((id) => ({ id, name: this.branchName(id) })),
        dateNote: '',
        plans: [],
        plansOk: true,
        inventory: [],
        inventoryOk: true,
        recent: [],
        recentOk: true,
      };
    });
  }

  // ───────────────────────────── plans ─────────────────────────────

  override plans(query: ListQuery): Observable<Page<Plan>> {
    return this.reply(() => {
      const merchantId = this.visibleMerchant(text(query, 'merchantId'));
      const needle = (query.search ?? '').toLowerCase();
      const status = text(query, 'status');
      const rows = this.db.plans
        .filter((plan) => (!merchantId || plan.merchantId === merchantId) && (!status || (status === 'active') === plan.active))
        .filter((plan) => !needle || `${plan.name.en} ${plan.name.ar}`.toLowerCase().includes(needle))
        // A cashier only sees what can be sold.
        .filter((plan) => !this.isCashier || plan.active)
        .map((plan) => this.planView(plan));
      return page(rows, query);
    });
  }

  override plan(id: string): Observable<Plan> {
    return this.reply(() => {
      this.staffOnly();
      const plan = this.db.plans.find((item) => item.id === id);
      if (!plan || this.foreign(plan.merchantId)) {
        this.fail('NOT_FOUND', 'msg.NOT_FOUND', 404);
      }
      return this.planView(plan);
    });
  }

  private checkBenefits(input: PlanInput): void {
    for (const item of input.benefits) {
      const limited = item.usageLimitType !== 'unlimited';
      if (
        !item.name.ar.trim() ||
        !item.name.en.trim() ||
        (item.type === 'percentageDiscount' && !(Number(item.percentage) > 0 && Number(item.percentage) <= 100)) ||
        (item.type === 'fixedDiscount' && !(Number(item.fixedAmount) > 0)) ||
        (limited && !(Number.isInteger(item.usageLimit) && Number(item.usageLimit) >= 1)) ||
        (!limited && item.usageLimit !== null)
      ) {
        this.fail('VALIDATION', 'msg.BENEFIT_INVALID', 422);
      }
    }
    if (input.active && !input.benefits.some((item) => item.active)) {
      this.fail('VALIDATION', 'msg.BENEFIT_REQUIRED', 422);
    }
  }

  override savePlan(id: string | null, input: PlanInput): Observable<OpResult> {
    return this.reply(() => {
      this.adminOnly();
      const merchantId = this.ownMerchant ?? input.merchantId;
      if (!merchantId || !this.db.merchants.some((item) => item.id === merchantId)) {
        this.fail('VALIDATION', 'msg.MERCHANT_REQUIRED', 422);
      }
      if (!input.name.ar.trim() || !input.name.en.trim() || input.durationDays < 1 || input.price <= 0) {
        this.fail('VALIDATION', 'msg.PLAN_INVALID', 422);
      }
      this.checkBenefits(input);
      const toDef = (item: PlanInput['benefits'][number], benefitId: string) => ({
        id: benefitId,
        name: { ...item.name },
        description: { ...item.description },
        type: item.type,
        percentage: item.type === 'percentageDiscount' ? Number(item.percentage) : null,
        fixedAmount: item.type === 'fixedDiscount' ? Number(item.fixedAmount) : null,
        usageLimitType: item.usageLimitType,
        usageLimit: item.usageLimitType === 'unlimited' ? null : Number(item.usageLimit),
        sortOrder: Number(item.sortOrder) || 0,
        active: item.active,
      });
      if (id) {
        const plan = this.db.plans.find((item) => item.id === id);
        if (!plan || this.foreign(plan.merchantId)) {
          this.fail('NOT_FOUND', 'msg.NOT_FOUND', 404);
        }
        // Only future periods read the plan; periods already sold keep their own copy of the benefits.
        const benefits = plan.benefits.map((existing) => {
          const edited = input.benefits.find((item) => item.id === existing.id);
          return edited ? toDef(edited, existing.id) : existing;
        });
        input.benefits.filter((item) => !item.id).forEach((item) => benefits.push(toDef(item, this.nextId('pb'))));
        Object.assign(plan, { name: input.name, description: input.description, durationDays: input.durationDays, price: input.price, active: input.active, benefits });
        this.log('updatePlan', null, null, null, null, null);
        this.db.audit[0].subscriptionRef = plan.name.en;
        this.db.audit[0].merchant = this.merchantName(plan.merchantId);
        return {};
      }
      const created: PlanRec = {
        id: this.nextId('p'),
        merchantId,
        name: input.name,
        description: input.description,
        durationDays: input.durationDays,
        price: input.price,
        benefits: input.benefits.map((item) => toDef(item, this.nextId('pb'))),
        active: input.active,
        createdAt: new Date().toISOString(),
      };
      this.db.plans.push(created);
      this.log('createPlan', null, null, null, 'active', null);
      this.db.audit[0].subscriptionRef = created.name.en;
      this.db.audit[0].merchant = this.merchantName(created.merchantId);
      return {};
    });
  }

  override setPlanActive(id: string, active: boolean): Observable<OpResult> {
    return this.reply(() => {
      this.adminOnly();
      const plan = this.planRec(id);
      if (!plan || this.foreign(plan.merchantId)) {
        this.fail('NOT_FOUND', 'msg.NOT_FOUND', 404);
      }
      if (plan.active === active) {
        this.fail('CONFLICT', 'msg.PLAN_SAME_STATE', 409);
      }
      if (active && !plan.benefits.some((item) => item.active)) {
        this.fail('VALIDATION', 'msg.BENEFIT_REQUIRED', 422);
      }
      plan.active = active;
      this.log(active ? 'activatePlan' : 'deactivatePlan', null, null, active ? 'inactive' : 'active', active ? 'active' : 'inactive', null);
      this.db.audit[0].subscriptionRef = plan.name.en;
      this.db.audit[0].merchant = this.merchantName(plan.merchantId);
      return {};
    });
  }

  // ───────────────────────────── cards & batches ─────────────────────────────

  override cards(query: ListQuery): Observable<Page<PhysicalCard>> {
    return this.reply(() => {
      this.adminOnly();
      const merchantId = this.visibleMerchant(text(query, 'merchantId'));
      const planId = text(query, 'planId');
      const status = text(query, 'status');
      const needle = (query.search ?? '').toLowerCase();
      const rows = this.db.cards
        .filter((card) => (!merchantId || card.merchantId === merchantId) && (!planId || card.planId === planId) && (!status || card.status === status))
        .map((card) => this.cardView(card))
        .filter((card) => !needle || card.cardNumber.toLowerCase().includes(needle) || (card.customerName ?? '').toLowerCase().includes(needle))
        .sort((a, b) => b.cardNumber.localeCompare(a.cardNumber) * -1);
      return page(rows, query);
    });
  }

  override card(id: string): Observable<PhysicalCard> {
    return this.reply(() => this.cardView(this.cardRec(id)));
  }

  override blockCard(cardId: string, reason: string): Observable<OpResult> {
    return this.reply(() => {
      this.adminOnly();
      const card = this.cardRec(cardId);
      const sub = card.subId ? this.db.subs.find((item) => item.id === card.subId) ?? null : null;
      if (!this.flagsFor(card, sub && sub.cardId === card.id ? sub : null).canBlockCard) {
        throw this.errorCodeFor(this.reasonsFor(card, sub));
      }
      const previous = card.status;
      card.status = 'blocked';
      this.log('blockCard', card, sub, previous, 'blocked', reason);
      return {};
    });
  }

  override unblockCard(cardId: string, reason: string): Observable<OpResult> {
    return this.reply(() => {
      this.adminOnly();
      const card = this.cardRec(cardId);
      const sub = card.subId ? this.db.subs.find((item) => item.id === card.subId) ?? null : null;
      if (card.status !== 'blocked') {
        this.fail('CONFLICT', 'msg.NOT_BLOCKED', 409);
      }
      card.status = sub && sub.status === 'expired' ? 'expired' : sub ? 'active' : 'active';
      this.log('unblockCard', card, sub, 'blocked', card.status, reason);
      return {};
    });
  }

  override batches(query: ListQuery): Observable<Page<CardBatch>> {
    return this.reply(() => {
      this.adminOnly();
      const merchantId = this.visibleMerchant(text(query, 'merchantId'));
      const needle = (query.search ?? '').toLowerCase();
      const rows = this.db.batches
        .filter((batch) => !merchantId || batch.merchantId === merchantId)
        .filter((batch) => !needle || batch.code.toLowerCase().includes(needle))
        .map((batch) => this.batchView(batch.id))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return page(rows, query);
    });
  }

  private batchView(id: string): CardBatch {
    const batch = this.db.batches.find((item) => item.id === id) as Db['batches'][number];
    return {
      id: batch.id,
      code: batch.code,
      merchant: this.merchantName(batch.merchantId),
      plan: this.planRec(batch.planId).name,
      quantity: batch.quantity,
      eligibleForPrint: this.db.cards.filter((card) => card.batchId === id && card.status === 'unassigned').length,
      createdAt: batch.createdAt,
      createdBy: batch.byId === ADMIN_ID ? ADMIN_NAME : (this.db.cashiers.find((item) => item.id === batch.byId)?.name ?? ADMIN_NAME),
      exports: batch.exports,
      lastExportedAt: batch.lastExportedAt,
    };
  }

  override generateBatch(input: { merchantId: string; planId: string; quantity: number; idempotencyKey: string }): Observable<CardBatch> {
    return this.reply(() => {
      this.adminOnly();
      const plan = this.db.plans.find((item) => item.id === input.planId && item.merchantId === input.merchantId);
      if (!plan || this.foreign(input.merchantId)) {
        this.fail('VALIDATION', 'msg.PLAN_MERCHANT_MISMATCH', 422);
      }
      if (!plan.active) {
        this.fail('INACTIVE_PLAN', 'msg.INACTIVE_PLAN', 409);
      }
      if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > 200) {
        this.fail('VALIDATION', 'msg.BATCH_LIMIT', 422);
      }
      const merchant = this.db.merchants.find((item) => item.id === input.merchantId);
      const prefix = merchant?.initials ?? 'LY';
      const existing = this.db.cards.filter((card) => card.merchantId === input.merchantId).length;
      const id = this.nextId('bt');
      const code = `BATCH-${prefix}-${String(this.db.batches.length + 1).padStart(3, '0')}`;
      const now = new Date().toISOString();
      this.db.batches.push({ id, code, merchantId: input.merchantId, planId: input.planId, quantity: input.quantity, createdAt: now, byId: ADMIN_ID, exports: 0, lastExportedAt: null });
      for (let i = 1; i <= input.quantity; i += 1) {
        const n = existing + i;
        this.db.cards.push({
          id: `cd-${input.merchantId}-${n}-${id}`,
          number: `${prefix}-${String(n).padStart(6, '0')}`,
          merchantId: input.merchantId,
          planId: input.planId,
          batchId: id,
          status: 'unassigned',
          createdAt: now,
          subId: null,
          customerId: null,
          activationDate: null,
          qr: `LOYA-${prefix}-${Math.imul(n + 7919, 2654435761).toString(36).toUpperCase()}${Math.imul(n, 40503).toString(36).toUpperCase()}`,
        });
      }
      this.log('generateBatch', null, null, null, 'generated', null);
      this.db.audit[0].merchant = this.merchantName(input.merchantId);
      this.db.audit[0].subscriptionRef = code;
      return this.batchView(id);
    });
  }

  override exportBatch(id: string, format = 'csv'): Observable<BatchExport> {
    return this.reply(() => {
      this.adminOnly();
      const batch = this.db.batches.find((item) => item.id === id);
      if (!batch || this.foreign(batch.merchantId)) {
        this.fail('NOT_FOUND', 'msg.NOT_FOUND', 404);
      }
      // Only cards still waiting to be printed leave the system, and their codes never change on re-export.
      const rows = this.db.cards.filter((card) => card.batchId === id && card.status === 'unassigned');
      batch.exports += 1;
      batch.lastExportedAt = new Date().toISOString();
      this.log(batch.exports > 1 ? 'reexportBatch' : 'exportBatch', null, null, null, null, null);
      this.db.audit[0].merchant = this.merchantName(batch.merchantId);
      this.db.audit[0].subscriptionRef = batch.code;
      return {
        fileName: `${batch.code}.${format}`,
        rows: rows.length,
        content: ['CardNumber,QrCode', ...rows.map((card) => `${card.number},${card.qr}`)].join('\r\n'),
      };
    });
  }

  // ───────────────────────────── subscriptions ─────────────────────────────

  override subscriptions(query: ListQuery): Observable<Page<SubscriptionRow>> {
    return this.reply(() => {
      this.adminOnly();
      const merchantId = this.visibleMerchant(text(query, 'merchantId'));
      const planId = text(query, 'planId');
      const status = text(query, 'status');
      const needle = (query.search ?? '').toLowerCase();
      const rows = this.db.subs
        .filter((sub) => (!merchantId || sub.merchantId === merchantId) && (!planId || sub.planId === planId) && (!status || sub.status === status))
        .map((sub) => this.subRow(sub))
        .filter((row) => !needle || row.customerName.toLowerCase().includes(needle) || row.phone.includes(needle) || row.cardNumber.toLowerCase().includes(needle))
        .sort((a, b) => a.endDate.localeCompare(b.endDate));
      return page(rows, query);
    });
  }

  override subscription(id: string): Observable<SubscriptionDetail> {
    return this.reply(() => {
      this.adminOnly();
      const sub = this.subRec(id);
      const row = this.subRow(sub);
      const card = this.cardOfSub(sub);
      return {
        ...row,
        customer: this.customerView(this.cust(sub.customerId)),
        card: this.cardView(card),
        benefits: this.benefitsOf(sub),
        periods: this.statusOnTime(sub),
        payments: this.db.payments.filter((pay) => pay.subId === id).map((pay) => this.payView(pay)),
        redemptions: this.db.redemptions.filter((red) => red.subId === id).map((red) => this.redView(red)),
        replacements: this.db.replacements
          .filter((item) => item.subId === id)
          .map((item) => ({ id: item.id, oldCardNumber: item.oldNumber, newCardNumber: item.newNumber, reason: item.reason, performedBy: item.by, at: item.at })),
        activity: this.db.audit.filter((entry) => entry.subscriptionRef === id),
        reasons: this.reasonsFor(card, sub),
      };
    });
  }

  private mutateSub(id: string, check: (flags: Eligibility) => boolean, apply: (sub: SubRec, card: CardRec) => void): OpResult {
    this.adminOnly();
    const sub = this.subRec(id);
    const card = this.cardOfSub(sub);
    if (!check(this.flagsFor(card, sub))) {
      throw this.errorCodeFor(this.reasonsFor(card, sub));
    }
    apply(sub, card);
    return {};
  }

  override suspend(id: string, reason: string): Observable<OpResult> {
    return this.reply(() =>
      this.mutateSub(id, (flags) => flags.canSuspend, (sub, card) => {
        const previous = sub.status;
        sub.status = 'suspended';
        this.log('suspendSubscription', card, sub, previous, 'suspended', reason);
      }),
    );
  }

  override resume(id: string, reason: string): Observable<OpResult> {
    return this.reply(() =>
      this.mutateSub(id, (flags) => flags.canResume, (sub, card) => {
        sub.status = this.endOf(sub) < this.today ? 'expired' : this.startOf(sub) > this.today ? 'notStarted' : 'active';
        this.log('resumeSubscription', card, sub, 'suspended', sub.status, reason || null);
      }),
    );
  }

  override terminate(id: string, reason: string): Observable<OpResult> {
    return this.reply(() =>
      this.mutateSub(id, (flags) => flags.canTerminate, (sub, card) => {
        const previous = sub.status;
        sub.status = 'terminated';
        card.status = 'revoked';
        this.log('terminateSubscription', card, sub, previous, 'terminated', reason);
      }),
    );
  }

  override blockCardOnly(id: string, reason: string): Observable<OpResult> {
    return this.reply(() =>
      this.mutateSub(id, (flags) => flags.canBlockCard, (sub, card) => {
        const previous = card.status;
        card.status = 'blocked';
        this.log('blockCard', card, sub, previous, 'blocked', reason);
      }),
    );
  }

  override blockCardAndSuspend(id: string, reason: string): Observable<OpResult> {
    return this.reply(() =>
      this.mutateSub(id, (flags) => flags.canBlockAndSuspend, (sub, card) => {
        const previous = card.status;
        card.status = 'blocked';
        sub.status = 'suspended';
        this.log('blockAndSuspend', card, sub, previous, 'blocked', reason);
      }),
    );
  }

  override replaceCard(id: string, newCardNumber: string, reason: string): Observable<OpResult> {
    return this.reply(() => {
      const subId = this.db.subs.some((item) => item.id === id) ? id : this.db.cards.find((card) => card.id === id)?.subId ?? id;
      return this.mutateSub(subId, (flags) => flags.canReplaceCard, (sub, oldCard) => {
        const number = newCardNumber.trim().toUpperCase();
        if (!CARD_PATTERN.test(number)) {
          this.fail('INVALID_CARD', 'msg.INVALID_CARD', 422);
        }
        const target = this.db.cards.find((card) => card.number === number && card.merchantId === sub.merchantId);
        if (!target) {
          this.fail('INVALID_CARD', 'msg.REPLACEMENT_NOT_FOUND', 404);
        }
        if (target.status !== 'unassigned') {
          this.fail('CONFLICT', 'msg.REPLACEMENT_NOT_FREE', 409);
        }
        // Current and future rights move over; no extra period is created.
        target.status = sub.status === 'expired' ? 'expired' : 'active';
        target.subId = sub.id;
        target.customerId = sub.customerId;
        target.activationDate = oldCard.activationDate;
        sub.cardId = target.id;
        const previous = oldCard.status;
        oldCard.status = 'replaced';
        this.db.replacements.push({ id: this.nextId('rp'), subId: sub.id, oldNumber: oldCard.number, newNumber: target.number, reason, by: this.actor.name, at: new Date().toISOString() });
        this.log('replaceCard', target, sub, previous, 'replaced', reason);
      });
    });
  }

  override redeem(input: RedeemInput): Observable<RedeemResult> {
    return this.reply(() => {
      const cached = this.idem.get(`redeem:${input.idempotencyKey}`) as RedeemResult | undefined;
      if (cached) {
        return { ...cached, replayed: true };
      }
      this.cashierMustBeActive();
      const key = cardKey(input.code);
      const card = this.db.cards.find((item) => item.number === key || item.qr === key);
      if (!card || this.foreign(card.merchantId)) {
        this.fail('INVALID_CARD', 'msg.INVALID_CARD', 404);
      }
      const sub = card.subId ? this.db.subs.find((item) => item.id === card.subId && item.cardId === card.id) : undefined;
      if (!sub) {
        throw this.errorCodeFor(this.reasonsFor(card, null).length ? this.reasonsFor(card, null) : [{ code: 'INVALID_CARD', message: this.i18n.t('msg.INVALID_CARD') }]);
      }
      this.checkBranch(input.branchId, sub.merchantId);
      if (card.status !== 'active' || sub.status !== 'active') {
        throw this.errorCodeFor(this.reasonsFor(card, sub));
      }
      const { red, benefit } = this.registerUse(sub, card, input.branchId, input.periodBenefitId);
      const result: RedeemResult = {
        message: this.i18n.t('msg.BENEFIT_REDEEMED', { benefit: this.i18n.loc(benefit.name), name: this.cust(sub.customerId).name }),
        redemption: this.redView(red),
        benefit,
        benefits: this.benefitsOf(sub),
        replayed: false,
      };
      this.idem.set(`redeem:${input.idempotencyKey}`, result);
      return result;
    });
  }

  // ───────────────────────────── renew / activate ─────────────────────────────

  override renewalQuote(subscriptionId: string): Observable<RenewalQuote> {
    return this.reply(() => {
      const sub = this.subRec(subscriptionId);
      const card = this.cardOfSub(sub);
      const plan = this.planRec(sub.planId);
      const flags = this.flagsFor(card, sub);
      const newStart = this.endOf(sub) >= this.today ? addDays(this.endOf(sub), 1) : this.today;
      return {
        subscription: this.subRow(sub),
        plan: this.planView(plan),
        price: plan.price,
        durationDays: plan.durationDays,
        newStart,
        newEnd: addDays(newStart, plan.durationDays - 1),
        reasons: flags.canRenew ? [] : this.reasonsFor(card, sub),
        canRenew: flags.canRenew,
      };
    });
  }

  override renew(subscriptionId: string, branchId: string, idempotencyKey: string): Observable<RenewalResult> {
    return this.reply(() => {
      const cached = this.idem.get(`renew:${idempotencyKey}`) as RenewalResult | undefined;
      if (cached) {
        return { ...cached, replayed: true };
      }
      this.cashierMustBeActive();
      const sub = this.subRec(subscriptionId);
      const card = this.cardOfSub(sub);
      const plan = this.planRec(sub.planId);
      const branch = this.db.branches.find((item) => item.id === branchId);
      if (!branch || branch.merchantId !== sub.merchantId || !this.allowedBranch(branchId)) {
        this.fail('FORBIDDEN', 'msg.BRANCH_NOT_ALLOWED', 403);
      }
      if (!branch.active) {
        this.fail('INACTIVE_BRANCH', 'msg.INACTIVE_BRANCH', 409);
      }
      if (!this.flagsFor(card, sub).canRenew) {
        throw this.errorCodeFor(this.reasonsFor(card, sub));
      }
      const start = this.endOf(sub) >= this.today ? addDays(this.endOf(sub), 1) : this.today;
      sub.periods.push(newPeriod(this.db, plan, start, addDays(start, plan.durationDays - 1)));
      const previous = sub.status;
      if (sub.status === 'expired') {
        sub.status = start > this.today ? 'notStarted' : 'active';
        card.status = 'active';
      }
      const pay: PayRec = {
        id: this.nextId('pay'),
        ref: `PAY-${String(this.db.seq).padStart(6, '0')}`,
        subId: sub.id,
        branchId,
        amount: plan.price,
        op: 'renewal',
        channel: 'cash',
        status: 'confirmed',
        byId: this.actor.id,
        at: new Date().toISOString(),
      };
      this.db.payments.unshift(pay);
      this.log('renewSubscription', card, sub, previous, sub.status, null, branchId);
      const result: RenewalResult = { message: this.i18n.t('msg.RENEWED'), subscription: this.subRow(sub), payment: this.payView(pay), replayed: false };
      this.idem.set(`renew:${idempotencyKey}`, result);
      return result;
    });
  }

  override activationQuote(cardNumber: string): Observable<ActivationQuote> {
    return this.reply(() => this.quoteFor(cardNumber));
  }

  private quoteFor(cardNumber: string): ActivationQuote {
    const number = cardKey(cardNumber);
    const card = this.db.cards.find((item) => item.number === number || item.qr === number);
    if (!card || this.foreign(card.merchantId)) {
      this.fail('INVALID_CARD', 'msg.INVALID_CARD', 404);
    }
    const plan = this.planRec(card.planId);
    if (card.status === 'blocked') {
      this.fail('CARD_BLOCKED', 'msg.CARD_BLOCKED', 409);
    }
    if (card.status === 'replaced') {
      this.fail('CARD_REPLACED', 'msg.CARD_REPLACED', 409);
    }
    if (card.status === 'disabled') {
      this.fail('CONFLICT', 'msg.CARD_DISABLED', 409);
    }
    if (card.status !== 'unassigned') {
      this.fail('CONFLICT', 'msg.CARD_ALREADY_ACTIVATED', 409);
    }
    if (!plan.active) {
      this.fail('INACTIVE_PLAN', 'msg.INACTIVE_PLAN', 409);
    }
    return {
      card: this.cardView(card),
      plan: this.planView(plan),
      price: plan.price,
      durationDays: plan.durationDays,
      startDate: this.today,
      endDate: addDays(this.today, plan.durationDays - 1),
    };
  }

  override activate(input: ActivationInput): Observable<ActivationResult> {
    return this.reply(() => {
      const cached = this.idem.get(`act:${input.idempotencyKey}`) as ActivationResult | undefined;
      if (cached) {
        return cached;
      }
      this.cashierMustBeActive();
      const quote = this.quoteFor(input.cardNumber);
      const branch = this.db.branches.find((item) => item.id === input.branchId);
      if (!branch || branch.merchantId !== quote.card.merchantId || !this.allowedBranch(input.branchId)) {
        this.fail('FORBIDDEN', 'msg.BRANCH_NOT_ALLOWED', 403);
      }
      if (!branch.active) {
        this.fail('INACTIVE_BRANCH', 'msg.INACTIVE_BRANCH', 409);
      }
      const phone = digits(input.phone);
      if (!PHONE_PATTERN.test(phone)) {
        this.fail('INVALID_PHONE', 'msg.INVALID_PHONE', 422);
      }
      if (this.db.issues.some((issue) => issue.kind === 'conflicting' && digits(issue.phone) === phone)) {
        this.fail('CONFLICTING_PHONE', 'msg.CONFLICTING_PHONE', 409);
      }
      let customer = this.db.customers.find((item) => digits(item.phone) === phone);
      let temp: string | undefined;
      const isNew = !customer;
      if (!customer) {
        const name = (input.customerName ?? '').trim();
        if (name.length < 2) {
          this.fail('VALIDATION', 'msg.NAME_REQUIRED', 422);
        }
        const email = (input.email ?? '').trim();
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          this.fail('INVALID_EMAIL', 'msg.INVALID_EMAIL', 422);
        }
        customer = { id: this.nextId('cu'), name, phone, email: email || null, createdAt: new Date().toISOString() };
        this.db.customers.push(customer);
        temp = `Ly-${Math.random().toString(36).slice(2, 8)}${Math.floor(10 + Math.random() * 89)}`;
      }
      const card = this.cardRec(quote.card.id);
      const sub: SubRec = {
        id: this.nextId('sub'),
        customerId: customer.id,
        merchantId: card.merchantId,
        planId: card.planId,
        cardId: card.id,
        status: 'active',
        periods: [newPeriod(this.db, this.planRec(card.planId), quote.startDate, quote.endDate)],
      };
      this.db.subs.push(sub);
      card.status = 'active';
      card.subId = sub.id;
      card.customerId = customer.id;
      card.activationDate = this.today;
      const pay: PayRec = {
        id: this.nextId('pay'),
        ref: `PAY-${String(this.db.seq).padStart(6, '0')}`,
        subId: sub.id,
        branchId: input.branchId,
        amount: quote.price,
        op: 'activation',
        channel: 'cash',
        status: 'confirmed',
        byId: this.actor.id,
        at: new Date().toISOString(),
      };
      this.db.payments.unshift(pay);
      this.log('activateCard', card, sub, 'unassigned', 'active', null, input.branchId);
      const result: ActivationResult = {
        message: this.i18n.t('msg.ACTIVATED'),
        subscription: this.subRow(sub),
        payment: this.payView(pay),
        newCustomer: isNew,
        tempPassword: temp,
      };
      this.idem.set(`act:${input.idempotencyKey}`, result);
      return result;
    });
  }

  // ───────────────────────────── customers & scan ─────────────────────────────

  override customers(query: ListQuery): Observable<Page<Customer>> {
    return this.reply(() => {
      this.adminOnly();
      const merchantId = this.visibleMerchant(text(query, 'merchantId'));
      const needle = digits(query.search ?? '').toLowerCase();
      const nameNeedle = (query.search ?? '').trim().toLowerCase();
      const rows = this.db.customers
        .filter((customer) => !merchantId || this.db.subs.some((sub) => sub.customerId === customer.id && sub.merchantId === merchantId))
        .filter((customer) => !nameNeedle || customer.name.toLowerCase().includes(nameNeedle) || (needle && digits(customer.phone).includes(needle)))
        .map((customer) => this.customerView(customer));
      return page(rows, query);
    });
  }

  override customer(id: string): Observable<CustomerDetail> {
    return this.reply(() => {
      this.adminOnly();
      const customer = this.db.customers.find((item) => item.id === id);
      if (!customer) {
        this.fail('NOT_FOUND', 'msg.NOT_FOUND', 404);
      }
      const subs = this.db.subs.filter((sub) => sub.customerId === id && !this.foreign(sub.merchantId));
      if (this.ownMerchant && !subs.length) {
        this.fail('NOT_FOUND', 'msg.NOT_FOUND', 404);
      }
      const ids = new Set(subs.map((sub) => sub.id));
      return {
        ...this.customerView(customer),
        subscriptions: subs.map((sub) => this.subRow(sub)),
        cards: this.db.cards
          .filter((card) => !this.foreign(card.merchantId) && (card.customerId === id || (card.subId && ids.has(card.subId))))
          .map((card) => this.cardView(card)),
        payments: this.db.payments.filter((pay) => ids.has(pay.subId)).map((pay) => this.payView(pay)),
        redemptions: this.db.redemptions.filter((red) => ids.has(red.subId)).map((red) => this.redView(red)),
      };
    });
  }

  override lookupCustomer(phoneInput: string): Observable<CustomerLookup> {
    return this.reply(() => {
      const phone = digits(phoneInput);
      if (!PHONE_PATTERN.test(phone)) {
        this.fail('INVALID_PHONE', 'msg.INVALID_PHONE', 422);
      }
      if (this.db.issues.some((issue) => issue.kind === 'conflicting' && digits(issue.phone) === phone)) {
        return { found: false, customer: null, conflict: true, message: this.i18n.t('msg.CONFLICTING_PHONE') };
      }
      const customer = this.db.customers.find((item) => digits(item.phone) === phone);
      return { found: !!customer, customer: customer ? this.customerView(customer) : null, conflict: false, message: null };
    });
  }

  /**
   * The cashier scan: registers the benefit by itself when the period has a single usable benefit,
   * asks for a selection (reason 13) when several benefits exist, and never registers anything otherwise.
   */
  override scan(code: string, branchId: string): Observable<ScanResult[]> {
    return this.reply(() => {
      this.cashierMustBeActive();
      const key = cardKey(code);
      if (!key) {
        this.fail('VALIDATION', 'msg.SCAN_EMPTY', 422);
      }
      const card = this.db.cards.find((item) => item.number === key || item.qr === key) ?? null;
      const result = this.scanOf(card, card ? card.number : key);
      if (!card || !result.subscription) {
        return [result];
      }
      const sub = this.subRec(result.subscription.id);
      if (card.status !== 'active' || sub.status !== 'active') {
        const first = result.messages[0];
        return [{ ...result, outcome: 'notAllowed', reasonName: first?.code ?? '', message: first?.message ?? '' }];
      }
      this.checkBranch(branchId, sub.merchantId);
      const usable = result.benefits.filter((item) => item.canUse);
      if (!usable.length) {
        const only = result.benefits.length === 1 ? result.benefits[0] : null;
        return [{ ...result, outcome: 'notAllowed', reasonName: 'NoBenefitAvailable', message: only?.message || this.i18n.t('msg.NO_BENEFIT_AVAILABLE') }];
      }
      if (result.benefits.length === 1) {
        const { red, benefit } = this.registerUse(sub, card, branchId, usable[0].periodBenefitId);
        return [
          {
            ...this.scanOf(card, card.number),
            outcome: 'redeemed',
            reasonName: 'Redeemed',
            message: this.i18n.t('msg.BENEFIT_REDEEMED', { benefit: this.i18n.loc(benefit.name), name: this.cust(sub.customerId).name }),
            redemption: this.redView(red),
            redeemedBenefit: benefit,
          },
        ];
      }
      return [{ ...result, outcome: 'selectionRequired', reason: 13, reasonName: 'SelectionRequired', message: this.i18n.t('msg.SELECTION_REQUIRED') }];
    });
  }

  /** Read-only lookup by card number, QR or phone. Never registers a redemption. */
  override inspect(queryInput: string): Observable<ScanResult[]> {
    return this.reply(() => {
      this.staffOnly();
      const query = digits(queryInput).toUpperCase();
      if (!query) {
        this.fail('VALIDATION', 'msg.SCAN_EMPTY', 422);
      }
      if (/^(\+?\d{7,15})$/.test(query)) {
        if (!PHONE_PATTERN.test(query)) {
          this.fail('INVALID_PHONE', 'msg.INVALID_PHONE', 422);
        }
        if (this.db.issues.some((issue) => issue.kind === 'conflicting' && digits(issue.phone) === query)) {
          this.fail('CONFLICTING_PHONE', 'msg.CONFLICTING_PHONE', 409);
        }
        const customer = this.db.customers.find((item) => digits(item.phone) === query);
        if (!customer) {
          this.fail('NOT_FOUND', 'msg.CUSTOMER_NOT_FOUND', 404);
        }
        const cards = this.db.cards.filter((card) => card.customerId === customer.id && card.status !== 'replaced' && !this.foreign(card.merchantId));
        if (!cards.length) {
          this.fail('NOT_FOUND', 'msg.CUSTOMER_NOT_FOUND', 404);
        }
        return cards.map((card) => this.scanOf(card, query));
      }
      const key = cardKey(queryInput);
      const card = this.db.cards.find((item) => item.number === key || item.qr === key) ?? null;
      return [this.scanOf(card, card ? card.number : key)];
    });
  }

  // ───────────────────────────── payments & redemptions ─────────────────────────────

  private payments_(query: ListQuery, pendingOnly: boolean): Page<Payment> {
    const merchantId = this.visibleMerchant(text(query, 'merchantId'));
    const branchId = text(query, 'branchId');
    const operation = text(query, 'operation');
    const status = text(query, 'status');
    const channel = text(query, 'channel');
    const staffId = text(query, 'staffId');
    const needle = (query.search ?? '').toLowerCase();
    const rows = this.db.payments
      .filter((pay) => {
        const sub = this.db.subs.find((item) => item.id === pay.subId) as SubRec;
        return (
          (!merchantId || sub.merchantId === merchantId) &&
          (!branchId || pay.branchId === branchId) &&
          (!operation || pay.op === operation) &&
          (!status || pay.status === status) &&
          (!channel || pay.channel === channel) &&
          (!staffId || pay.byId === staffId) &&
          (!pendingOnly || pay.status === 'pending') &&
          (!this.isCashier || this.allowedBranch(pay.branchId)) &&
          between(pendingOnly ? this.today : dayOf(pay.at), pendingOnly ? undefined : query.from, pendingOnly ? undefined : query.to)
        );
      })
      .map((pay) => this.payView(pay))
      .filter((pay) => !needle || pay.reference.toLowerCase().includes(needle) || pay.customerName.toLowerCase().includes(needle) || pay.cardNumber.toLowerCase().includes(needle));
    return page(rows, query);
  }

  override payments(query: ListQuery): Observable<Page<Payment>> {
    return this.reply(() => {
      this.adminOnly();
      // Like the real register, only recorded payments; waiting ones come from pendingPayments().
      return this.payments_({ ...query, status: 'confirmed' }, false);
    });
  }

  override merchantSubscriptions(_status: number): Observable<SubscriptionRow[]> {
    return of([]);
  }

  override pendingPayments(query: ListQuery): Observable<Page<Payment>> {
    return this.reply(() => this.payments_(query, true));
  }

  override confirmPayment(id: string): Observable<OpResult> {
    return this.reply(() => {
      this.cashierMustBeActive();
      const pay = this.db.payments.find((item) => item.id === id);
      const sub = pay ? this.subRec(pay.subId) : null;
      if (!pay || !sub) {
        this.fail('NOT_FOUND', 'msg.NOT_FOUND', 404);
      }
      if (pay.status !== 'pending') {
        this.fail('CONFLICT', 'msg.PAYMENT_NOT_PENDING', 409);
      }
      pay.status = 'confirmed';
      pay.byId = this.actor.id;
      const card = this.cardOfSub(sub);
      if (sub.status === 'notStarted') {
        const plan = this.planRec(sub.planId);
        sub.periods = [{ ...sub.periods[0], start: this.today, end: addDays(this.today, plan.durationDays - 1) }];
        sub.status = 'active';
        card.activationDate = this.today;
      }
      this.log('confirmPayment', card, sub, 'pending', 'confirmed', null, pay.branchId);
      return {};
    });
  }

  override redemptions(query: ListQuery): Observable<Page<Redemption>> {
    return this.reply(() => {
      this.adminOnly();
      const merchantId = this.visibleMerchant(text(query, 'merchantId'));
      const branchId = text(query, 'branchId');
      const status = text(query, 'status');
      const staffId = text(query, 'staffId');
      const needle = (query.search ?? '').toLowerCase();
      const rows = this.db.redemptions
        .filter((red) => {
          const sub = this.db.subs.find((item) => item.id === red.subId) as SubRec;
          return (
            (!merchantId || sub.merchantId === merchantId) &&
            (!branchId || red.branchId === branchId) &&
            (!status || red.status === status) &&
            (!staffId || red.byId === staffId) &&
            between(dayOf(red.at), query.from, query.to)
          );
        })
        .map((red) => this.redView(red))
        .filter((red) => !needle || red.customerName.toLowerCase().includes(needle) || red.cardNumber.toLowerCase().includes(needle));
      return page(rows, query);
    });
  }

  override cancelRedemption(id: string, reason: string): Observable<OpResult> {
    return this.reply(() => {
      this.adminOnly();
      const red = this.db.redemptions.find((item) => item.id === id);
      if (!red) {
        this.fail('NOT_FOUND', 'msg.NOT_FOUND', 404);
      }
      if (red.status === 'cancelled') {
        this.fail('CONFLICT', 'msg.ALREADY_CANCELLED', 409);
      }
      if (dayOf(red.at) !== this.today) {
        this.fail('CONFLICT', 'msg.CANCEL_SAME_DAY', 409);
      }
      red.status = 'cancelled';
      red.cancelReason = reason;
      const sub = this.subRec(red.subId);
      this.log('cancelRedemption', this.cardOfSub(sub), sub, 'completed', 'cancelled', reason, red.branchId);
      return {};
    });
  }

  // ───────────────────────────── cashiers ─────────────────────────────

  override cashiers(query: ListQuery): Observable<Page<CashierAccount>> {
    return this.reply(() => {
      this.adminOnly();
      const merchantId = this.visibleMerchant(text(query, 'merchantId'));
      const status = text(query, 'status');
      const needle = (query.search ?? '').toLowerCase();
      const rows = this.db.cashiers
        .filter((row) => (!merchantId || row.merchantId === merchantId) && (!status || (status === 'enabled') === row.enabled))
        .filter((row) => !needle || row.name.toLowerCase().includes(needle) || row.login.toLowerCase().includes(needle))
        .map((row) => this.cashierView(row));
      return page(rows, query);
    });
  }

  private checkBranches(merchantId: string, branchIds: string[]): void {
    for (const id of branchIds) {
      const branch = this.db.branches.find((item) => item.id === id && item.merchantId === merchantId);
      if (!branch) {
        this.fail('VALIDATION', 'msg.BRANCH_MERCHANT_MISMATCH', 422);
      }
      if (!branch.active) {
        this.fail('INACTIVE_BRANCH', 'msg.INACTIVE_BRANCH', 409);
      }
    }
  }

  override saveCashier(id: string | null, input: CashierInput): Observable<OpResult & TempPassword> {
    return this.reply(() => {
      this.adminOnly();
      if (input.name.trim().length < 2 || input.login.trim().length < 3) {
        this.fail('VALIDATION', 'msg.CASHIER_INVALID', 422);
      }
      if (!this.db.merchants.some((item) => item.id === input.merchantId)) {
        this.fail('VALIDATION', 'msg.MERCHANT_REQUIRED', 422);
      }
      if (this.foreign(input.merchantId)) {
        this.fail('FORBIDDEN', 'msg.FORBIDDEN', 403);
      }
      this.checkBranches(input.merchantId, input.branchIds);
      const login = input.login.trim().toLowerCase();
      if (this.db.cashiers.some((row) => row.login === login && row.id !== id)) {
        this.fail('CONFLICT', 'msg.LOGIN_TAKEN', 409);
      }
      if (id) {
        const row = this.db.cashiers.find((item) => item.id === id);
        if (!row) {
          this.fail('NOT_FOUND', 'msg.NOT_FOUND', 404);
        }
        Object.assign(row, { name: input.name.trim(), login, branchIds: input.branchIds });
        this.log('updateCashier', null, null, null, null, null);
        this.db.audit[0].customerName = row.name;
        this.db.audit[0].merchant = this.merchantName(row.merchantId);
        return {};
      }
      const created: CashierRec = { id: this.nextId('c'), name: input.name.trim(), login, merchantId: input.merchantId, branchIds: input.branchIds, enabled: true, createdAt: new Date().toISOString() };
      this.db.cashiers.push(created);
      this.log('createCashier', null, null, null, 'enabled', null);
      this.db.audit[0].customerName = created.name;
      this.db.audit[0].merchant = this.merchantName(created.merchantId);
      return { tempPassword: input.password?.trim() || `Ly-${Math.random().toString(36).slice(2, 8)}${Math.floor(10 + Math.random() * 89)}` };
    });
  }

  override assignBranches(id: string, branchIds: string[], _merchantId?: string): Observable<OpResult> {
    return this.reply(() => {
      this.adminOnly();
      const row = this.db.cashiers.find((item) => item.id === id);
      if (!row || this.foreign(row.merchantId)) {
        this.fail('NOT_FOUND', 'msg.NOT_FOUND', 404);
      }
      this.checkBranches(row.merchantId, branchIds);
      row.branchIds = branchIds;
      this.log('assignBranches', null, null, null, `${branchIds.length}`, null);
      this.db.audit[0].customerName = row.name;
      this.db.audit[0].merchant = this.merchantName(row.merchantId);
      return {};
    });
  }

  override setCashierEnabled(id: string, enabled: boolean, reason: string): Observable<OpResult> {
    return this.reply(() => {
      this.adminOnly();
      const row = this.db.cashiers.find((item) => item.id === id);
      if (!row || this.foreign(row.merchantId)) {
        this.fail('NOT_FOUND', 'msg.NOT_FOUND', 404);
      }
      if (row.enabled === enabled) {
        this.fail('CONFLICT', 'msg.CASHIER_SAME_STATE', 409);
      }
      row.enabled = enabled;
      this.log(enabled ? 'enableCashier' : 'disableCashier', null, null, enabled ? 'disabled' : 'enabled', enabled ? 'enabled' : 'disabled', reason);
      this.db.audit[0].customerName = row.name;
      this.db.audit[0].merchant = this.merchantName(row.merchantId);
      return {};
    });
  }

  override resetCashierPassword(id: string): Observable<OpResult & TempPassword> {
    return this.reply(() => {
      this.adminOnly();
      const row = this.db.cashiers.find((item) => item.id === id);
      if (!row || this.foreign(row.merchantId)) {
        this.fail('NOT_FOUND', 'msg.NOT_FOUND', 404);
      }
      this.log('resetPassword', null, null, null, null, null);
      this.db.audit[0].customerName = row.name;
      this.db.audit[0].merchant = this.merchantName(row.merchantId);
      return { tempPassword: `Ly-${Math.random().toString(36).slice(2, 8)}${Math.floor(10 + Math.random() * 89)}` };
    });
  }

  // ───────────────────────────── reports, audit, phones, transactions ─────────────────────────────

  override audit(query: ListQuery): Observable<Page<AuditEntry>> {
    return this.reply(() => {
      this.adminOnly();
      const merchant = this.db.merchants.find((item) => item.id === this.visibleMerchant(text(query, 'merchantId')));
      const branch = this.db.branches.find((item) => item.id === text(query, 'branchId'));
      const operation = text(query, 'operation');
      const family = text(query, 'family');
      const familyOps = family ? AUDIT_FAMILY_OPS[family] : undefined;
      const needle = (query.search ?? '').toLowerCase();
      const rows = this.db.audit
        .filter((entry) => !merchant || entry.merchant?.en === merchant.name.en)
        .filter((entry) => !branch || entry.branch?.en === branch.name.en)
        .filter((entry) => !operation || entry.operation === operation)
        .filter((entry) => !familyOps || familyOps.includes(entry.operation))
        .filter((entry) => between(dayOf(entry.at), query.from, query.to))
        .filter((entry) => !needle || `${entry.customerName ?? ''} ${entry.cardNumber ?? ''} ${entry.subscriptionRef ?? ''} ${entry.performedBy}`.toLowerCase().includes(needle));
      return page(rows, query);
    });
  }

  override phoneIssues(query: ListQuery): Observable<Page<PhoneIssue>> {
    return this.reply(() => {
      this.superOnly();
      const kind = text(query, 'kind');
      const needle = digits(query.search ?? '');
      const rows = this.db.issues.filter((issue) => (!kind || issue.kind === kind) && (!needle || digits(issue.phone).includes(needle) || issue.accounts.some((account) => account.name.includes(query.search ?? ''))));
      return page(rows, query);
    });
  }

  override myTransactions(query: ListQuery): Observable<Page<CashierTransaction>> {
    return this.reply(() => {
      this.staffOnly();
      return this.transactionsOf(this.me.id, query);
    });
  }

  override cashierOperations(id: string, query: ListQuery): Observable<Page<CashierTransaction>> {
    return this.reply(() => {
      this.adminOnly();
      const row = this.db.cashiers.find((item) => item.id === id);
      if (!row || this.foreign(row.merchantId)) {
        this.fail('NOT_FOUND', 'msg.NOT_FOUND', 404);
      }
      return this.transactionsOf(id, query);
    });
  }

  private transactionsOf(staffId: string, query: ListQuery): Page<CashierTransaction> {
    const branchId = text(query, 'branchId');
    const type = text(query, 'type');
    const rows: (CashierTransaction & { branchId: string })[] = [];
    this.db.payments
      .filter((pay) => pay.byId === staffId)
      .forEach((pay) => {
        const sub = this.db.subs.find((item) => item.id === pay.subId) as SubRec;
        rows.push({
          id: pay.id,
          branchId: pay.branchId,
          type: pay.channel === 'digital' && pay.status === 'confirmed' ? 'paymentConfirmation' : pay.op,
          branch: this.branchName(pay.branchId),
          customerName: this.cust(sub.customerId).name,
          cardNumber: this.cardOfSub(sub).number,
          benefit: null,
          amount: pay.amount,
          at: pay.at,
          status: 'completed',
          reference: pay.ref,
        });
      });
    this.db.redemptions
      .filter((red) => red.byId === staffId)
      .forEach((red) => {
        const sub = this.db.subs.find((item) => item.id === red.subId) as SubRec;
        rows.push({
          id: red.id,
          branchId: red.branchId,
          type: 'redemption',
          branch: this.branchName(red.branchId),
          customerName: this.cust(sub.customerId).name,
          cardNumber: this.cardOfSub(sub).number,
          benefit: this.benefitNameOf(red),
          amount: null,
          at: red.at,
          status: red.status === 'cancelled' ? 'cancelled' : 'completed',
          reference: red.id.toUpperCase(),
        });
      });
    const filtered = rows
      .filter((row) => !type || row.type === type)
      .filter((row) => !branchId || row.branchId === branchId)
      .filter((row) => between(dayOf(row.at), query.from, query.to))
      .sort((a, b) => b.at.localeCompare(a.at))
      .map(({ branchId: _branch, ...row }) => row);
    return page(filtered, query);
  }

  // ───────────────────────────── branches ─────────────────────────────

  override branches(query: ListQuery): Observable<Page<BranchRecord>> {
    return this.reply(() => {
      this.adminOnly();
      const merchantId = this.visibleMerchant(text(query, 'merchantId'));
      const status = text(query, 'status');
      const needle = (query.search ?? '').trim().toLowerCase();
      const rows = this.db.branches
        .filter((row) => (!merchantId || row.merchantId === merchantId) && (!status || (status === 'active') === row.active))
        .filter((row) => !needle || `${row.name.ar} ${row.name.en} ${row.address.ar} ${row.address.en} ${row.phone}`.toLowerCase().includes(needle))
        .map((row) => ({ ...row, merchant: this.merchantName(row.merchantId) }));
      return page(rows, query);
    });
  }

  override saveBranch(id: string | null, input: BranchInput): Observable<OpResult> {
    return this.reply(() => {
      this.adminOnly();
      const merchantId = this.ownMerchant ?? input.merchantId;
      if (!merchantId || !this.db.merchants.some((item) => item.id === merchantId)) {
        this.fail('VALIDATION', 'msg.MERCHANT_REQUIRED', 422);
      }
      if (!input.name.ar.trim() || !input.name.en.trim()) {
        this.fail('VALIDATION', 'msg.BRANCH_INVALID', 422);
      }
      const fields = { name: { ...input.name }, address: { ...input.address }, phone: input.phone.trim(), active: input.active };
      if (id) {
        const row = this.db.branches.find((item) => item.id === id);
        if (!row || this.foreign(row.merchantId)) {
          this.fail('NOT_FOUND', 'msg.NOT_FOUND', 404);
        }
        Object.assign(row, fields);
        this.log('updateBranch', null, null, null, row.active ? 'active' : 'inactive', null, row.id);
        this.db.audit[0].merchant = this.merchantName(row.merchantId);
        return {};
      }
      const created = { id: this.nextId('b'), merchantId, ...fields };
      this.db.branches.push(created);
      this.log('createBranch', null, null, null, created.active ? 'active' : 'inactive', null, created.id);
      this.db.audit[0].merchant = this.merchantName(merchantId);
      return {};
    });
  }

  // ───────────────────────────── customer app ─────────────────────────────

  private memberCard(card: CardRec, sub: SubRec | null): MemberCard {
    const merchant = this.db.merchants.find((item) => item.id === card.merchantId);
    const end = sub ? this.endOf(sub) : null;
    return {
      id: card.id,
      subscriptionId: sub?.id ?? null,
      cardNumber: card.number,
      // The preview has no QR renderer; the real Backend may return an image.
      qrImage: null,
      merchant: merchant?.name ?? { ar: '—', en: '—' },
      merchantLogo: null,
      plan: this.planRec(card.planId).name,
      cardStatus: card.status,
      subscriptionStatus: sub?.status ?? null,
      startDate: sub ? this.startOf(sub) : null,
      endDate: end,
      remainingDays: end ? Math.max(0, diffDays(this.today, end) + (end >= this.today ? 1 : 0)) : null,
      benefitsCount: sub ? this.periodNow(sub).benefits.length : 0,
    };
  }

  override myCards(): Observable<MemberCard[]> {
    return this.reply(() => {
      if (!this.isCustomer) {
        this.fail('FORBIDDEN', 'msg.FORBIDDEN', 403);
      }
      return this.db.subs
        .filter((sub) => sub.customerId === this.db.meCustomer)
        .map((sub) => this.memberCard(this.cardOfSub(sub), sub));
    });
  }

  override myRequests(): Observable<MemberCard[]> {
    return this.myCards();
  }

  override account(): Observable<AccountProfile> {
    return this.reply(() => {
      const me = this.cust(this.db.meCustomer);
      return { name: me?.name ?? '', email: '', phone: me?.phone ?? '' };
    });
  }

  override catalogMerchants(): Observable<CatalogMerchant[]> {
    return this.reply(() =>
      this.db.merchants
        .filter((item) => item.active)
        .map((item) => ({ id: item.id, name: item.name, category: 'عضويات', city: 'القاهرة', logoUrl: null })),
    );
  }

  override catalogMerchant(merchantId: string): Observable<CatalogMerchant> {
    return this.reply(() => {
      const merchant = this.db.merchants.find((item) => item.id === merchantId);
      if (!merchant) {
        this.fail('NOT_FOUND', 'msg.NOT_FOUND', 404);
      }
      return {
        id: merchant.id,
        name: merchant.name,
        category: 'عضويات',
        city: 'القاهرة',
        logoUrl: null,
        branches: this.db.branches.filter((item) => item.merchantId === merchantId).map((item) => ({ id: item.id, name: item.name })),
      };
    });
  }

  override catalogPlans(merchantId: string): Observable<CatalogPlan[]> {
    return this.reply(() => this.db.plans.filter((item) => item.merchantId === merchantId && item.active).map((item) => ({ ...this.planView(item), offers: [] })));
  }

  override catalogPlan(planId: string): Observable<CatalogPlan> {
    return this.reply(() => ({ ...this.planView(this.planRec(planId)), offers: [] }));
  }
  override myRedemptions(query: CustomerHistoryQuery): Observable<Page<CustomerRedemptionHistory>> {
    return this.reply(() => {
      const mine = this.db.subs.filter((sub) => sub.customerId === this.db.meCustomer);
      const rows = this.db.redemptions
        .filter((red) => mine.some((sub) => sub.id === red.subId))
        .sort((a, b) => b.at.localeCompare(a.at))
        .map((red): CustomerRedemptionHistory => {
          const sub = mine.find((item) => item.id === red.subId) as SubRec;
          const card = this.cardOfSub(sub);
          return {
            redemptionId: red.id,
            subscriptionId: sub.id,
            merchant: this.merchantName(sub.merchantId),
            branch: this.branchName(red.branchId),
            plan: this.planRec(sub.planId).name,
            benefit: this.benefitNameOf(red) ?? { ar: '—', en: '—' },
            sourceType: 'Guaranteed',
            offerId: null,
            offerVersionId: null,
            cardId: card?.id ?? null,
            cardNumber: card?.number ?? null,
            originalPrice: null,
            specialPrice: null,
            quantity: 1,
            redeemedAt: red.at,
            isCancelled: red.status === 'cancelled',
            cancelledAt: null,
          };
        });
      const start = (query.page - 1) * query.pageSize;
      return { items: rows.slice(start, start + query.pageSize), total: rows.length };
    });
  }
  override mySubscription(id: string): Observable<MemberSubscription> {
    return this.reply(() => {
      if (!this.isCustomer) {
        this.fail('FORBIDDEN', 'msg.FORBIDDEN', 403);
      }
      const sub = this.db.subs.find((item) => item.id === id && item.customerId === this.db.meCustomer);
      if (!sub) {
        this.fail('NOT_FOUND', 'msg.NOT_FOUND', 404);
      }
      const plan = this.planRec(sub.planId);
      return {
        ...this.memberCard(this.cardOfSub(sub), sub),
        totalDays: sub.periods.reduce((total, period) => total + diffDays(period.start, period.end) + 1, 0) || plan.durationDays,
        benefits: this.benefitsOf(sub),
        periods: this.statusOnTime(sub),
        history: this.db.redemptions
          .filter((red) => red.subId === sub.id)
          .map((red) => ({ id: red.id, at: red.at, benefit: this.benefitNameOf(red) ?? { ar: '—', en: '—' }, branch: this.branchName(red.branchId), status: red.status })),
        payments: null,
      };
    });
  }

  override report(type: ReportType, query: ListQuery): Observable<ReportResult> {
    return this.reply(() => {
      this.adminOnly();
      return this.buildReport(type, query);
    });
  }

  private buildReport(type: ReportType, query: ListQuery): ReportResult {
    const merchantId = this.visibleMerchant(text(query, 'merchantId'));
    const branchId = text(query, 'branchId');
    const subOf = (id: string) => this.db.subs.find((item) => item.id === id) as SubRec;
    const pays = this.db.payments.filter(
      (pay) => pay.status === 'confirmed' && (!merchantId || subOf(pay.subId).merchantId === merchantId) && (!branchId || pay.branchId === branchId) && between(dayOf(pay.at), query.from, query.to),
    );
    const reds = this.db.redemptions.filter(
      (red) => (!merchantId || subOf(red.subId).merchantId === merchantId) && (!branchId || red.branchId === branchId) && between(dayOf(red.at), query.from, query.to),
    );
    const sum = (rows: PayRec[]) => rows.reduce((total, pay) => total + pay.amount, 0);
    const col = (key: string, ar: string, en: string, kind: ReportColumn['kind']): ReportColumn => ({ key, label: { ar, en }, kind });
    const merchants = this.db.merchants.filter((item) => !merchantId || item.id === merchantId);
    const branches = this.db.branches.filter((item) => (!merchantId || item.merchantId === merchantId) && (!branchId || item.id === branchId));

    if (type === 'sales') {
      const days = [...new Set(pays.filter((pay) => pay.op === 'activation').map((pay) => dayOf(pay.at)))].sort().reverse();
      const rows = days.map((day) => {
        const set = pays.filter((pay) => pay.op === 'activation' && dayOf(pay.at) === day);
        return { date: day, count: set.length, amount: sum(set) };
      });
      return {
        columns: [col('date', 'التاريخ', 'Date', 'date'), col('count', 'اشتراكات جديدة', 'New subscriptions', 'number'), col('amount', 'المبيعات', 'Sales', 'money')],
        rows,
        summary: [
          { label: { ar: 'اشتراكات جديدة', en: 'New subscriptions' }, value: rows.reduce((t, r) => t + r.count, 0), kind: 'number' },
          { label: { ar: 'إجمالي المبيعات', en: 'Total sales' }, value: rows.reduce((t, r) => t + r.amount, 0), kind: 'money' },
        ],
      };
    }
    if (type === 'revenue') {
      const rows = merchants.map((merchant) => {
        const set = pays.filter((pay) => subOf(pay.subId).merchantId === merchant.id);
        return { merchant: merchant.name, activations: sum(set.filter((pay) => pay.op === 'activation')), renewals: sum(set.filter((pay) => pay.op === 'renewal')), total: sum(set) };
      });
      return {
        columns: [col('merchant', 'التاجر', 'Merchant', 'loc'), col('activations', 'تفعيلات', 'Activations', 'money'), col('renewals', 'تجديدات', 'Renewals', 'money'), col('total', 'الإجمالي', 'Total', 'money')],
        rows,
        summary: [{ label: { ar: 'إجمالي الإيرادات', en: 'Total revenue' }, value: sum(pays), kind: 'money' }],
      };
    }
    if (type === 'renewals') {
      const plans = this.db.plans.filter((plan) => !merchantId || plan.merchantId === merchantId);
      const rows = plans.map((plan) => {
        const set = pays.filter((pay) => pay.op === 'renewal' && subOf(pay.subId).planId === plan.id);
        return { plan: plan.name, merchant: this.merchantName(plan.merchantId), count: set.length, amount: sum(set) };
      });
      return {
        columns: [col('plan', 'الخطة', 'Plan', 'loc'), col('merchant', 'التاجر', 'Merchant', 'loc'), col('count', 'التجديدات', 'Renewals', 'number'), col('amount', 'القيمة', 'Amount', 'money')],
        rows,
        summary: [
          { label: { ar: 'إجمالي التجديدات', en: 'Total renewals' }, value: rows.reduce((t, r) => t + r.count, 0), kind: 'number' },
          { label: { ar: 'قيمة التجديدات', en: 'Renewal value' }, value: rows.reduce((t, r) => t + r.amount, 0), kind: 'money' },
        ],
      };
    }
    if (type === 'redemptions') {
      const rows = branches.map((branch) => ({
        branch: branch.name,
        merchant: this.merchantName(branch.merchantId),
        completed: reds.filter((red) => red.branchId === branch.id && red.status === 'completed').length,
        cancelled: reds.filter((red) => red.branchId === branch.id && red.status === 'cancelled').length,
      }));
      return {
        columns: [col('branch', 'الفرع', 'Branch', 'loc'), col('merchant', 'التاجر', 'Merchant', 'loc'), col('completed', 'استلامات', 'Redemptions', 'number'), col('cancelled', 'ملغاة', 'Cancelled', 'number')],
        rows,
        summary: [{ label: { ar: 'إجمالي الاستلامات', en: 'Total redemptions' }, value: rows.reduce((t, r) => t + r.completed, 0), kind: 'number' }],
      };
    }
    if (type === 'benefitUsage') {
      const groups = new Map<string, { benefit: Loc; plan: Loc; merchant: Loc; kind: string; completed: number; cancelled: number }>();
      reds.forEach((red) => {
        const sub = subOf(red.subId);
        const def = this.findPeriodBenefit(sub, red.periodBenefitId)?.item.def;
        const key = `${sub.planId}:${def?.id ?? '?'}`;
        const row = groups.get(key) ?? {
          benefit: def?.name ?? { ar: '—', en: '—' },
          plan: this.planRec(sub.planId).name,
          merchant: this.merchantName(sub.merchantId),
          kind: def ? this.i18n.t(`benefit.type.${def.type}`) : '—',
          completed: 0,
          cancelled: 0,
        };
        if (red.status === 'completed') {
          row.completed += 1;
        } else {
          row.cancelled += 1;
        }
        groups.set(key, row);
      });
      const rows = [...groups.values()].sort((a, b) => b.completed - a.completed);
      return {
        columns: [
          col('benefit', 'الميزة', 'Benefit', 'loc'),
          col('kind', 'النوع', 'Type', 'text'),
          col('plan', 'الباقة', 'Plan', 'loc'),
          col('merchant', 'التاجر', 'Merchant', 'loc'),
          col('completed', 'استفادات', 'Uses', 'number'),
          col('cancelled', 'ملغاة', 'Cancelled', 'number'),
        ],
        rows,
        summary: [{ label: { ar: 'إجمالي الاستفادات', en: 'Total uses' }, value: rows.reduce((t, r) => t + r.completed, 0), kind: 'number' }],
      };
    }
    if (type === 'merchantPerformance') {
      const rows = merchants.map((merchant) => {
        const set = pays.filter((pay) => subOf(pay.subId).merchantId === merchant.id);
        return {
          merchant: merchant.name,
          active: this.db.subs.filter((sub) => sub.merchantId === merchant.id && sub.status === 'active').length,
          fresh: set.filter((pay) => pay.op === 'activation').length,
          renewals: set.filter((pay) => pay.op === 'renewal').length,
          redemptions: reds.filter((red) => subOf(red.subId).merchantId === merchant.id && red.status === 'completed').length,
          revenue: sum(set),
        };
      });
      return {
        columns: [col('merchant', 'التاجر', 'Merchant', 'loc'), col('active', 'اشتراكات نشطة', 'Active', 'number'), col('fresh', 'جديد', 'New', 'number'), col('renewals', 'تجديدات', 'Renewals', 'number'), col('redemptions', 'استلامات', 'Redemptions', 'number'), col('revenue', 'الإيراد', 'Revenue', 'money')],
        rows,
        summary: [{ label: { ar: 'إجمالي الإيراد', en: 'Total revenue' }, value: sum(pays), kind: 'money' }],
      };
    }
    if (type === 'branchPerformance') {
      const rows = branches.map((branch) => {
        const set = pays.filter((pay) => pay.branchId === branch.id);
        return {
          branch: branch.name,
          merchant: this.merchantName(branch.merchantId),
          fresh: set.filter((pay) => pay.op === 'activation').length,
          renewals: set.filter((pay) => pay.op === 'renewal').length,
          redemptions: reds.filter((red) => red.branchId === branch.id && red.status === 'completed').length,
          revenue: sum(set),
        };
      });
      return {
        columns: [col('branch', 'الفرع', 'Branch', 'loc'), col('merchant', 'التاجر', 'Merchant', 'loc'), col('fresh', 'جديد', 'New', 'number'), col('renewals', 'تجديدات', 'Renewals', 'number'), col('redemptions', 'استلامات', 'Redemptions', 'number'), col('revenue', 'الإيراد', 'Revenue', 'money')],
        rows,
        summary: [{ label: { ar: 'إجمالي الإيراد', en: 'Total revenue' }, value: sum(pays), kind: 'money' }],
      };
    }
    if (type === 'cashierPerformance') {
      const rows = this.db.cashiers
        .filter((row) => !merchantId || row.merchantId === merchantId)
        .map((row) => {
          const set = pays.filter((pay) => pay.byId === row.id);
          return {
            cashier: row.name,
            merchant: this.merchantName(row.merchantId),
            fresh: set.filter((pay) => pay.op === 'activation').length,
            renewals: set.filter((pay) => pay.op === 'renewal').length,
            redemptions: reds.filter((red) => red.byId === row.id && red.status === 'completed').length,
            revenue: sum(set),
          };
        });
      return {
        columns: [col('cashier', 'الكاشير', 'Cashier', 'text'), col('merchant', 'التاجر', 'Merchant', 'loc'), col('fresh', 'تفعيلات', 'Activations', 'number'), col('renewals', 'تجديدات', 'Renewals', 'number'), col('redemptions', 'استلامات', 'Redemptions', 'number'), col('revenue', 'الإيراد', 'Revenue', 'money')],
        rows,
        summary: [{ label: { ar: 'إجمالي الإيراد', en: 'Total revenue' }, value: sum(pays), kind: 'money' }],
      };
    }
    if (type === 'cardInventory') {
      const rows = this.db.plans
        .filter((plan) => !merchantId || plan.merchantId === merchantId)
        .map((plan) => {
          const set = this.db.cards.filter((card) => card.planId === plan.id);
          return {
            plan: plan.name,
            merchant: this.merchantName(plan.merchantId),
            total: set.length,
            available: set.filter((card) => card.status === 'unassigned').length,
            active: set.filter((card) => card.status === 'active').length,
            other: set.filter((card) => !['unassigned', 'active'].includes(card.status)).length,
          };
        });
      return {
        columns: [col('plan', 'الخطة', 'Plan', 'loc'), col('merchant', 'التاجر', 'Merchant', 'loc'), col('total', 'الإجمالي', 'Total', 'number'), col('available', 'متاحة', 'Available', 'number'), col('active', 'نشطة', 'Active', 'number'), col('other', 'أخرى', 'Other', 'number')],
        rows,
        summary: [
          { label: { ar: 'إجمالي الكروت', en: 'Total cards' }, value: rows.reduce((t, r) => t + r.total, 0), kind: 'number' },
          { label: { ar: 'كروت متاحة', en: 'Available cards' }, value: rows.reduce((t, r) => t + r.available, 0), kind: 'number' },
        ],
      };
    }
    const soon = this.db.subs
      .filter((sub) => (!merchantId || sub.merchantId === merchantId) && sub.status === 'active' && this.endOf(sub) >= this.today && diffDays(this.today, this.endOf(sub)) <= 14)
      .map((sub) => this.subRow(sub))
      .sort((a, b) => a.endDate.localeCompare(b.endDate));
    return {
      columns: [col('customer', 'العميل', 'Customer', 'text'), col('phone', 'الموبايل', 'Phone', 'text'), col('merchant', 'التاجر', 'Merchant', 'loc'), col('plan', 'الخطة', 'Plan', 'loc'), col('card', 'الكارت', 'Card', 'text'), col('end', 'ينتهي في', 'Ends on', 'date'), col('days', 'أيام متبقية', 'Days left', 'number')],
      rows: soon.map((row) => ({ customer: row.customerName, phone: row.phone, merchant: row.merchant, plan: row.plan, card: row.cardNumber, end: row.endDate, days: row.remainingDays ?? '' })),
      summary: [{ label: { ar: 'تنتهي خلال ١٤ يوم', en: 'Ending within 14 days' }, value: soon.length, kind: 'number' }],
    };
  }
}

// `at` is re-exported for tests that need to craft Cairo instants.
export { at as mockAt };

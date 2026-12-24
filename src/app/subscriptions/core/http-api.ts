import { HttpClient, HttpErrorResponse, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, forkJoin, from, of, throwError } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { TOKEN_KEY, decodeJwt, extractToken, roleFromAuth } from '../../core/api/loya';
import { AuthService } from '../../core/services/auth.service';
import { ApiError, ApiErrorCode, ScopeQuery, SubscriptionsApi } from './api';
import { cairoDate } from './dates';
import { ListResponse, headerInt, toPage } from './list-page';
import {
  ActivationInput,
  ActivationQuote,
  ActivationResult,
  AdminOverview,
  AssignmentMode,
  AuditEntry,
  BENEFIT_TYPES,
  BatchExport,
  BenefitStatus,
  BenefitType,
  BranchInput,
  BranchRecord,
  AccountProfile,
  CardBatch,
  CatalogMerchant,
  CatalogOffer,
  CatalogPlan,
  CardStatus,
  CashierAccount,
  CashierInput,
  CashierOverview,
  CashierTransaction,
  Customer,
  CustomerDetail,
  CustomerHistoryQuery,
  CustomerLookup,
  CustomerPaymentHistory,
  CustomerPeriodHistory,
  CustomerRedemptionHistory,
  Eligibility,
  InventoryCard,
  InventoryPlan,
  ListQuery,
  Loc,
  Lookups,
  MemberCard,
  MemberSubscription,
  MemberUsage,
  MerchantCreateInput,
  MerchantProfile,
  MerchantProfileInput,
  Offer,
  OfferInput,
  OfferStatusName,
  OfferVersionView,
  OpResult,
  Page,
  PaidPeriod,
  Payment,
  PeriodBenefit,
  PhoneIssue,
  PhysicalCard,
  Plan,
  PlanBenefit,
  PlanBenefitInput,
  PlanInput,
  RecentOperation,
  RedeemInput,
  RedeemResult,
  Redemption,
  RenewalQuote,
  RenewalResult,
  ReportResult,
  ReportSection,
  ReportType,
  ScanResult,
  ScanState,
  SessionProfile,
  SharedUsage,
  SharedUsageRule,
  SubscriptionCategory,
  SubscriptionCategoryInput,
  UsageGroup,
  UsageGroupInput,
  SubRole,
  SubscriptionDetail,
  SubscriptionRow,
  TempPassword,
  TransactionType,
  USAGE_LIMIT_TYPES,
  UsageLimitType,
} from './models';
import { SubScopeService } from './scope.service';

type Rec = Record<string, unknown>;

/** Missing capability flags stay closed. The card payload is the authority for activate, renew, redeem, unblock, and replace. */
const CLOSED_FLAGS: Eligibility = {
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

/**
 * Numeric enum values sent to the Backend, in the order the specification lists them (the API's other
 * enums start at 1). Responses are read by name first (`benefitTypeName`, strings), numbers last.
 * Kept in one place so a different numbering only changes these two tables.
 */
const BENEFIT_TYPE_CODE: Record<BenefitType, number> = { percentageDiscount: 1, fixedDiscount: 2, freeQuantity: 3, specialPrice: 4 };
const BENEFIT_TYPE_NAME: Record<BenefitType, string> = {
  percentageDiscount: 'PercentageDiscount',
  fixedDiscount: 'FixedDiscount',
  freeQuantity: 'FreeQuantity',
  specialPrice: 'SpecialPrice',
};
const USAGE_LIMIT_CODE: Record<UsageLimitType, number> = { unlimited: 1, daily: 2, weekly: 3, monthly: 4, perSubscription: 5 };
const ASSIGNMENT_MODE_CODE = { both: 1, digitalOnly: 2, physicalOnly: 3 } as const;
const AUDIENCE_NAME = { currentAndFuture: 'CurrentAndFuture', futurePeriodsOnly: 'FuturePeriodsOnly' } as const;
const CARD_STATUS_NUMBER: Record<string, number> = {
  unassigned: 1,
  active: 2,
  expired: 3,
  disabled: 4,
  blocked: 5,
  replaced: 6,
  revoked: 7,
};

const USAGE_LIMIT_NAME: Record<UsageLimitType, string> = {
  unlimited: 'Unlimited',
  daily: 'Daily',
  weekly: 'Weekly',
  monthly: 'Monthly',
  perSubscription: 'PerSubscription',
};
const SUBSCRIPTION_STATUS_CODE: Record<number, string> = { 1: 'pendingPayment', 2: 'active', 3: 'expired', 4: 'cancelled', 5: 'terminated' };
const REPORT_SORTS: Partial<Record<ReportType, string[]>> = {
  subscriptions: ['id', 'startsAt', 'endsAt'],
  payments: ['paidat', 'amount', 'id'],
  redemptions: ['redeemedat', 'redeemedon', 'id', 'offerid', 'offerversionid'],
  benefitUsage: ['total', 'active', 'periodbenefitid'],
  cardAllocation: ['id', 'createdAt', 'status', 'cardNumber'],
  offerVersionUsage: ['offerid', 'successful', 'cancelled', 'quantity'],
};

/** Query keys each report route accepts. Unknown keys return 400. */
const REPORT_FILTERS: Partial<Record<ReportType, {
  branch?: boolean;
  dates?: boolean;
  paging?: boolean;
  plan?: boolean;
  cashier?: boolean;
  status?: boolean;
  customer?: boolean;
  benefitType?: boolean;
  usageLimitType?: boolean;
  cancelled?: boolean;
  sourceType?: boolean;
  offer?: boolean;
  offerVersion?: boolean;
  sourcePlanBenefit?: boolean;
  periodBenefit?: boolean;
  category?: boolean;
  batch?: boolean;
  cardStatus?: boolean;
  expiring?: boolean;
}>> = {
  subscriptions: { branch: true, dates: true, paging: true, plan: true, cashier: true, status: true, customer: true, expiring: true },
  payments: { branch: true, dates: true, paging: true, plan: true, customer: true },
  redemptions: { branch: true, dates: true, paging: true, plan: true, customer: true, cancelled: true, sourceType: true, offer: true, offerVersion: true, sourcePlanBenefit: true, periodBenefit: true, category: true },
  benefitUsage: { branch: true, dates: true, paging: true, plan: true, customer: true, status: true, benefitType: true, usageLimitType: true, sourcePlanBenefit: true, periodBenefit: true, category: true },
  sharedUsage: { branch: true, dates: true, paging: true, plan: true, customer: true, status: true, benefitType: true, usageLimitType: true, sourcePlanBenefit: true, periodBenefit: true, category: true },
  offerVersionUsage: { branch: true, dates: true, paging: true, plan: true, customer: true, cancelled: true, offer: true, offerVersion: true, category: true },
  cardAllocation: { dates: true, paging: true, plan: true, batch: true, cardStatus: true },
  operations: { branch: true, dates: true, paging: true, cashier: true },
  branchPerformance: { branch: true, dates: true, paging: true, cashier: true },
  cashierPerformance: { branch: true, dates: true, paging: true, cashier: true },
  integrations: { dates: true, plan: true },
};
const CARD_STATUS_CODE: Record<number, string> = { 1: 'unassigned', 2: 'active', 3: 'expired', 4: 'disabled', 5: 'blocked', 6: 'replaced', 7: 'revoked' };

/** Backend reason code for "several benefits are usable, the cashier must choose one". */
const SELECTION_REQUIRED = 13;

const PHONE_QUERY = /^\+?\d{7,15}$/;

/**
 * Live gateway. Paths and bodies follow the current backend controllers, DTOs, and docs/FRONTEND_API_CONTRACTS.md.
 * OpenAPI alone is partial. A missing endpoint is not invented.
 */
@Injectable()
export class SubscriptionsHttpApi extends SubscriptionsApi {
  constructor(
    private readonly http: HttpClient,
    private readonly auth: AuthService,
    private readonly scope: SubScopeService,
  ) {
    super();
  }

  private get isManager(): boolean {
    return this.auth.isAdmin || this.auth.isMerchant;
  }

  profile(role: SubRole): Observable<SessionProfile> {
    return this.get<unknown>('/Auth/me').pipe(
      map((body) => {
        const outer = one(body);
        const row: Rec = { ...outer, ...(obj(outer['user']) ?? {}), ...(obj(outer['profile']) ?? {}), ...(obj(outer['cashier']) ?? {}) };
        const merchantRow = obj(row['merchant']) ?? obj(row['merchantProfile']) ?? {};
        const jwt = decodeJwt(localStorage.getItem(TOKEN_KEY) ?? '');
        return {
          id: id(row, 'id', 'userId'),
          name: text(row, 'fullName', 'name', 'userName') || this.auth.user?.name || '',
          role,
          merchant: role === 'customer' ? null : merchantName(row, merchantRow),
          merchantId:
            role === 'customer'
              ? null
              : id(row, 'merchantId', 'merchantProfileId') ||
                id(merchantRow, 'id', 'merchantId') ||
                text(jwt, 'merchantId', 'MerchantId', 'merchantProfileId') ||
                (role === 'cashier' ? null : this.auth.merchantId || null),
          branches: role === 'cashier' ? assignedBranches(row, jwt) : [],
        };
      }),
      switchMap((profile) => {
        if (role === 'cashier') return this.completeCashier(profile);
        if (role === 'merchant') return this.completeMerchant(profile);
        return of(profile);
      }),
    );
  }

  /** `GET /Branches` does not exist (POST only): branches are listed per merchant and tagged with it. */
  private branchesOfMerchants(merchantIds: string[]): Observable<Rec[]> {
    const ids = [...new Set(merchantIds.filter(Boolean))];
    if (!ids.length) return of([]);
    return forkJoin(
      ids.map((merchantId) =>
        this.get<unknown>(`/Branches/merchant/${merchantId}`).pipe(
          map((body) => list(body).map((row) => ({ ...row, merchantId }))),
        ),
      ),
    ).pipe(map((perMerchant) => perMerchant.flat()));
  }

  /**
   * `GET /api/Auth/me` has no merchant profile. The merchant id and business name come from `GET /api/Merchants/me`.
   * Merchant branches are not cashier assignments, so they stay off the session profile.
   */
  private completeMerchant(profile: SessionProfile): Observable<SessionProfile> {
    return this.get<unknown>('/Merchants/me').pipe(
      map((body) => {
        const row = one(body);
        const name = loc(row, 'businessName');
        return {
          ...profile,
          merchantId: id(row, 'id', 'merchantId') || profile.merchantId,
          merchant: hasLoc(name) ? name : profile.merchant,
          branches: [],
        };
      }),
    );
  }

  /**
   * Assigned branches come from `GET /cashier/summary` (`assignedBranches`, with Arabic and English names).
   * An empty list stays empty. There is no fallback to every merchant branch.
   */
  private completeCashier(profile: SessionProfile): Observable<SessionProfile> {
    const summary$ = this.get<unknown>('/cashier/summary');
    const plans$ = this.get<unknown>('/cashier/plans').pipe(catchError(() => of([])));
    return forkJoin({ summary: summary$, plans: plans$ }).pipe(
      map(({ summary, plans }) => {
        const row = summary ? one(summary) : {};
        const planRows = list(plans);
        const merchantIds = new Set(planRows.map((item) => id(item, 'merchantId', 'merchantProfileId')).filter(Boolean));
        const merchantId = profile.merchantId || (merchantIds.size === 1 ? [...merchantIds][0] : null);
        const owned = planRows.find((item) => !merchantId || id(item, 'merchantId', 'merchantProfileId') === merchantId);
        const branches = namedBranches(row);
        return {
          ...profile,
          merchantId,
          merchant: hasLoc(profile.merchant) ? profile.merchant : owned ? merchantName(owned, {}) : profile.merchant,
          branches,
        };
      }),
    );
  }

  lookups(): Observable<Lookups> {
    const admin = this.auth.isAdmin;
    const merchants$: Observable<unknown> = admin ? this.get<unknown>('/Merchants') : of([]);
    return merchants$.pipe(
      switchMap((merchants) =>
        forkJoin({
          merchants: of(merchants),
          branches: admin
            ? this.branchesOfMerchants(list(merchants).map((row) => id(row)))
            : this.auth.isMerchant
              ? this.get<unknown>('/Branches/me')
              : of([]),
          plans: this.get<unknown>(this.planListPath()).pipe(catchError(() => of([]))),
          cashiers: this.isManager ? this.get<unknown>('/cashiers').pipe(catchError(() => of([]))) : of([]),
        }),
      ),
    ).pipe(
      map(({ merchants, branches, plans, cashiers }) => ({
        merchants: list(merchants).map((row) => ({
          id: id(row),
          name: loc(row, 'businessName', 'name'),
          initials: (text(row, 'nameEn', 'businessNameEn', 'name') || 'M').slice(0, 2).toUpperCase(),
          active: bool(row, 'isActive', 'active', true),
        })),
        branches: list(branches).map((row) => ({
          id: id(row),
          merchantId: id(row, 'merchantId', 'merchantProfileId') || this.auth.merchantId || '',
          name: loc(row, 'branchName', 'name'),
          active: bool(row, 'isActive', 'active', true),
        })),
        plans: list(plans).map((row) => ({
          id: id(row),
          merchantId: id(row, 'merchantId', 'merchantProfileId'),
          name: loc(row, 'name'),
          active: bool(row, 'isActive', 'active', true),
        })),
        staff: list(cashiers).map((row) => ({
          id: id(row),
          name: text(row, 'fullName', 'name'),
          merchantId: id(row, 'merchantId'),
        })),
      })),
    );
  }

  // ───────────────────────────── overview ─────────────────────────────

  adminOverview(scope: ScopeQuery): Observable<AdminOverview> {
    const today = cairoDate();
    const dated = this.reportParams(scope);
    const todayDated = this.reportParams({ ...scope, from: today, to: today });
    const page = dated.set('Page', '1').set('PageSize', '8');
    const usagePage = dated.set('Page', '1').set('PageSize', '100');
    const todayPage = todayDated.set('Page', '1').set('PageSize', '1');
    return forkJoin({
      dashboard: this.get<unknown>('/admin/reports/dashboard', this.dashboardParams(scope)),
      merchants: this.auth.isAdmin ? this.get<unknown>('/Merchants').pipe(catchError(() => of(null))) : of(null),
      payments: this.get<unknown>('/admin/reports/payments', page).pipe(catchError(() => of(null))),
      todayPay: this.get<unknown>('/admin/reports/payments', todayPage).pipe(catchError(() => of(null))),
      operations: this.get<unknown>('/admin/reports/operations', dated).pipe(catchError(() => of(null))),
      redemptions: this.get<unknown>('/admin/reports/redemption-history', page).pipe(catchError(() => of(null))),
      usage: this.get<unknown>('/admin/reports/benefit-usage', usagePage).pipe(catchError(() => of(null))),
      directory: this.dashboardDirectory(scope),
    }).pipe(
      map(({ dashboard, payments, todayPay, operations, redemptions, usage, merchants, directory }) => {
        const dash = one(dashboard);
        const metrics = obj(dash['merchantMetrics']) ?? {};
        const population = obj(dash['cards']) ?? {};
        const ops = operations ? one(operations) : null;
        const recent: RecentOperation[] = [
          ...(payments ? reportItems(payments) : []).map((row) => ({
            id: id(row, 'paymentId', 'id'),
            type: paymentKind(text(row, 'kind', 'kindName')),
            at: text(row, 'paidAt', 'paidOn'),
            customerName: text(row, 'customerName') || '—',
            cardNumber: '',
            benefit: null,
            branch: namedLoc(text(row, 'branchNameAr'), text(row, 'branchNameEn'), directory.branches, id(row, 'branchId')),
            performedBy: namedPerson(text(row, 'recordedByName'), directory.people, text(row, 'recordedByUserId')),
            amount: numberOrNull(row, 'paidAmount'),
          })),
          ...(redemptions ? reportItems(redemptions) : []).map((row) => ({
            id: id(row, 'redemptionId', 'id'),
            type: 'redemption' as TransactionType,
            at: text(row, 'redeemedAt', 'redeemedOn'),
            customerName: text(row, 'customerName') || '—',
            cardNumber: text(row, 'cardNumber'),
            benefit: redemptionBenefit(row),
            branch: namedLoc(text(row, 'branchNameAr'), text(row, 'branchNameEn'), directory.branches, id(row, 'branchId')),
            performedBy: namedPerson(text(row, 'performedByName'), directory.people, text(row, 'performedByUserId')),
            amount: null,
          })),
        ]
          .filter((row) => row.at)
          .sort((a, b) => b.at.localeCompare(a.at))
          .slice(0, 10);
        const cardStatuses = (['unassigned', 'active', 'expired', 'blocked', 'disabled', 'replaced', 'revoked'] as CardStatus[]).map((status) => ({
          status,
          count: numberOrNull(population, `${status}Cards`),
        }));
        return {
          totalRevenue: numberOrNull(metrics, 'totalRecordedPayments'),
          todayRevenue: todayPay ? numberOrNull(one(todayPay), 'totalRecordedAmount') : null,
          activeSubscriptions: numberOrNull(metrics, 'activeSubscriptions'),
          newSubscriptions: ops ? numberOrNull(ops, 'newSubscriptions') : null,
          renewedSubscriptions: ops ? numberOrNull(ops, 'renewals') : null,
          periodRedemptions: ops ? numberOrNull(ops, 'redemptions') : null,
          expiredSubscriptions: numberOrNull(metrics, 'expiredSubscriptions'),
          suspendedSubscriptions: numberOrNull(metrics, 'suspendedSubscriptions'),
          expiringSoon: numberOrNull(dash, 'expiringSoon'),
          totalCards: numberOrNull(population, 'totalCards'),
          availableCards: numberOrNull(population, 'unassignedCards'),
          soldCards: numberOrNull(population, 'activeCards'),
          assignedCards: numberOrNull(population, 'activeCards'),
          todayRedemptions: numberOrNull(dash, 'todayRedemptions'),
          totalRedemptions: numberOrNull(metrics, 'totalBenefitRedemptions'),
          pendingRequests: numberOrNull(metrics, 'pendingPaymentSubscriptions'),
          lowStockPlans: numberOrNull(metrics, 'lowStockPlans'),
          totalMerchants: merchants === null ? null : list(merchants).length,
          series: [],
          merchants: [],
          branches: ops
            ? groupOps(ops, 'byBranch', directory).map((row) => ({
                name: { ar: row.name, en: row.name },
                revenue: null,
                subscriptions: row.activations,
                redemptions: row.redemptions,
              }))
            : [],
          cardStatuses,
          benefitUsage: usage ? usageBars(usage, directory.branches) : [],
          cashiers: ops ? groupOps(ops, 'byCashier', directory) : [],
          recent,
          paymentsOk: payments !== null,
          redemptionsOk: redemptions !== null,
          operationsOk: operations !== null,
          usageOk: usage !== null,
        };
      }),
    );
  }

  cashierOverview(scope: ScopeQuery): Observable<CashierOverview> {
    let params = new HttpParams();
    if (scope.branchId && scope.branchId !== 'all') params = params.set('branchId', scope.branchId);
    if (scope.from) params = params.set('dateFrom', `${scope.from.slice(0, 10)}T00:00:00`);
    if (scope.to) params = params.set('dateTo', `${scope.to.slice(0, 10)}T23:59:59`);
    const summary$ = this.get<unknown>('/cashier/summary', params);
    const recent$ = this.myTransactions({
      page: 1,
      pageSize: 8,
      branchId: scope.branchId,
      from: scope.from,
      to: scope.to,
    }).pipe(
      map((page) => ({ ok: true, items: page.items })),
      catchError(() => of({ ok: false, items: [] as CashierTransaction[] })),
    );
    const plans$ = this.plans({ page: 1, pageSize: 50 }).pipe(
      map((page) => ({ ok: true, items: page.items })),
      catchError(() => of({ ok: false, items: [] as Plan[] })),
    );
    const inventory$ = this.inventory({ page: 1, pageSize: 1 }).pipe(
      map((items) => ({ ok: true, items })),
      catchError(() => of({ ok: false, items: [] as InventoryPlan[] })),
    );
    return forkJoin({ summary: summary$, recent: recent$, plans: plans$, inventory: inventory$ }).pipe(
      map(({ summary, recent, plans, inventory }) => {
        const row = one(summary);
        const dates = obj(row['dates']);
        return {
          activations: numberOrNull(row, 'cardActivations'),
          confirmations: numberOrNull(row, 'digitalSubscriptionConfirmations'),
          newSubscriptions: numberOrNull(row, 'newSubscriptions'),
          renewals: numberOrNull(row, 'renewals'),
          redemptions: numberOrNull(row, 'redemptions'),
          recordedPayments: null,
          merchant: { ar: '', en: '' },
          branches: namedBranches(row),
          dateNote: dates ? text(dates, 'appliesTo') : '',
          plans: plans.items,
          plansOk: plans.ok,
          inventory: inventory.items,
          inventoryOk: inventory.ok,
          recent: recent.items,
          recentOk: recent.ok,
        };
      }),
    );
  }

  // ───────────────────────────── plans & benefits ─────────────────────────────

  private planListPath(): string {
    if (this.auth.isAdmin || this.auth.isMerchant) return '/subscription-plans/manage';
    return '/cashier/plans';
  }

  /** Benefits and offers come inline when the Backend includes them, otherwise from the plan details. */
  private withBenefits(row: Rec): Observable<Plan> {
    const mapped = plan(row);
    if ((hasBenefits(row) && Array.isArray(row['offers'])) || !mapped.id) {
      return of(mapped);
    }
    return this.get<unknown>(`/subscription-plans/${mapped.id}`).pipe(
      map((body) => plan(one(body))),
      catchError(() =>
        this.get<unknown>(`/subscription-plans/${mapped.id}/benefits`).pipe(
          map((body) => ({ ...mapped, benefits: sortBenefits(list(body).map(planBenefit)) })),
          catchError(() => of(mapped)),
        ),
      ),
    );
  }

  plans(query: ListQuery): Observable<Page<Plan>> {
    if (!this.auth.isAdmin && !this.auth.isMerchant) {
      return this.get<unknown>(this.planListPath()).pipe(
        map((body) => clientPage(list(body).map(plan), query, (row) => `${row.name.ar} ${row.name.en}`)),
      );
    }
    let params = this.merchantParams(query.merchantId).set('page', query.page).set('pageSize', Math.min(query.pageSize, 100));
    if (query.search?.trim()) params = params.set('search', query.search.trim());
    if (query['status'] === 'active') params = params.set('isActive', true);
    if (query['status'] === 'inactive') params = params.set('isActive', false);
    return this.getPage('/subscription-plans/manage', params).pipe(
      switchMap((result) => {
        const rows = list(result.body);
        return (rows.length ? forkJoin(rows.map((row) => this.withBenefits(row))) : of([] as Plan[])).pipe(
          map((items) => toPage(result, items, query.page, query.pageSize)),
        );
      }),
    );
  }

  plan(planId: string): Observable<Plan> {
    return this.get<unknown>(`/subscription-plans/${planId}`).pipe(switchMap((body) => this.withBenefits(one(body))));
  }

  /**
   * Saves the plan, then its benefits one by one (new ones are added, edited ones updated). Saved benefits
   * are never deleted from here: they are deactivated, so periods already sold keep their rights.
   */
  savePlan(planId: string | null, input: PlanInput): Observable<OpResult> {
    const merchantId = input.merchantId ? num(input.merchantId) : undefined;
    const fields = {
      nameAr: input.name.ar,
      nameEn: input.name.en,
      descriptionAr: input.description.ar,
      descriptionEn: input.description.en,
      durationDays: input.durationDays,
      price: input.price,
      isActive: input.active,
      assignmentMode: ASSIGNMENT_MODE_CODE[input.assignmentMode],
      lowStockThreshold: input.lowStockThreshold,
      ...(merchantId !== undefined ? { merchantId } : this.merchantBody()),
    };
    const save = planId
      ? this.get<unknown>(`/subscription-plans/${planId}`).pipe(
          switchMap((current) => {
            const row = one(current);
            return this.put(`/subscription-plans/${planId}`, {
              ...fields,
              cardCoverImageUrl: input.cardCoverImageUrl !== undefined ? input.cardCoverImageUrl : text(row, 'cardCoverImageUrl') || null,
              primaryColor: input.primaryColor !== undefined ? input.primaryColor : text(row, 'primaryColor') || null,
            });
          }),
          map(() => planId),
        )
      : this.post('/subscription-plans', {
          ...fields,
          ...(input.cardCoverImageUrl !== undefined ? { cardCoverImageUrl: input.cardCoverImageUrl } : {}),
          ...(input.primaryColor !== undefined ? { primaryColor: input.primaryColor } : {}),
        }).pipe(map((res) => id(one(res))));
    return save.pipe(
      switchMap((savedId) => {
        if (!savedId) {
          return throwError(() => new ApiError('UNKNOWN', 'تم حفظ الباقة لكن الخادم لم يُرجع رقمها، فلم تُحفظ المزايا. افتح الباقة وأضف المزايا من التعديل.', 500));
        }
        const existing = planId
          ? this.get<unknown>(`/subscription-plans/${savedId}/benefits`).pipe(
              map((res) => list(res).map(planBenefit)),
              catchError(() => of([] as PlanBenefit[])),
            )
          : of([] as PlanBenefit[]);
        return existing.pipe(
          switchMap((current) => this.saveBenefits(savedId, input.benefits, current)),
          switchMap(() => this.syncPlanImages(savedId, input)),
          map(() => ({ id: savedId })),
        );
      }),
    );
  }

  private saveBenefits(planId: string, benefits: PlanBenefitInput[], current: PlanBenefit[]): Observable<OpResult> {
    const calls = benefits
      .map((item) => {
        if (!item.id) {
          return { item, call: this.post(`/subscription-plans/${planId}/benefits`, benefitBody(item)) };
        }
        const before = current.find((row) => row.id === item.id);
        let call: Observable<unknown> | null = before && sameBenefit(before, item) ? null : this.put(`/subscription-plans/${planId}/benefits/${item.id}`, benefitBody(item));
        if (before && before.active !== item.active) {
          const toggle = this.post(`/subscription-plans/${planId}/benefits/${item.id}/${item.active ? 'activate' : 'deactivate'}`, {});
          call = call ? call.pipe(switchMap(() => toggle)) : toggle;
        }
        return call ? { item, call } : null;
      })
      .filter((row): row is { item: PlanBenefitInput; call: Observable<unknown> } => !!row);
    const saved = calls.length
      ? forkJoin(
          calls.map(({ item, call }) =>
            call.pipe(
              map(() => null),
              catchError((error: ApiError) => of(`${item.name.ar || item.name.en}: ${error.message}`)),
            ),
          ),
        )
      : of([] as (string | null)[]);
    return saved.pipe(
      switchMap((failures) => {
        const failed = failures.filter((row): row is string => !!row);
        if (failed.length) {
          return throwError(() => new ApiError('CONFLICT', `تم حفظ الباقة، لكن تعذر حفظ ${failed.length} من المزايا:\n${failed.join('\n')}`, 409));
        }
        const order = benefits
          .filter((item) => item.id)
          .map((item) => ({ id: num(item.id ?? ''), sortOrder: item.sortOrder }))
          .filter((item) => item.id !== undefined);
        if (!order.length) return of({});
        return this.put(`/subscription-plans/${planId}/benefits/order`, { benefits: order }).pipe(map(() => ({})));
      }),
    );
  }

  override deletePlan(planId: string): Observable<OpResult> {
    if (!this.auth.isMerchant) {
      return throwError(() => new ApiError('FORBIDDEN', 'حذف الباقة يتم من حساب التاجر نفسه.', 403));
    }
    return this.http.delete(`${environment.apiUrl}/subscription-plans/${planId}`).pipe(
      map(() => ({})),
      catchError((error) => throwError(() => asError(error))),
    );
  }

  setPlanActive(planId: string, active: boolean): Observable<OpResult> {
    return this.get<unknown>(`/subscription-plans/${planId}`).pipe(
      switchMap((body) => {
        const row = one(body);
        const current = plan(row);
        const merchantId = num(current.merchantId);
        return this.put(`/subscription-plans/${planId}`, {
          nameAr: current.name.ar,
          nameEn: current.name.en,
          descriptionAr: current.description.ar,
          descriptionEn: current.description.en,
          durationDays: current.durationDays,
          price: current.price,
          isActive: active,
          assignmentMode: ASSIGNMENT_MODE_CODE[current.assignmentMode],
          lowStockThreshold: current.lowStockThreshold,
          cardCoverImageUrl: text(row, 'cardCoverImageUrl') || null,
          primaryColor: text(row, 'primaryColor') || null,
          ...(merchantId !== undefined ? { merchantId } : this.merchantBody()),
        });
      }),
      map(() => ({})),
    );
  }

  // ───────────────────────────── cards & batches ─────────────────────────────

  cards(query: ListQuery): Observable<Page<PhysicalCard>> {
    let params = this.merchantParams(query.merchantId).set('page', query.page).set('pageSize', Math.min(query.pageSize, 100));
    const planId = query['planId'];
    if (typeof planId === 'string' && planId && planId !== 'all') {
      const parsed = num(planId);
      if (parsed !== undefined) params = params.set('planId', parsed);
    }
    const statusCode = cardStatusCode(query['status']);
    if (statusCode !== undefined) params = params.set('status', statusCode);
    if (query.search?.trim()) params = params.set('search', query.search.trim());
    const customerId = query['customerId'];
    if (typeof customerId === 'string' && customerId.trim()) params = params.set('customerId', customerId.trim());
    return forkJoin({
      cards: this.getPage('/subscription-cards', params),
      merchants: this.merchantNames(),
    }).pipe(
      map(({ cards, merchants }) => toPage(cards, list(cards.body).map((row) => withMerchant(card(row), merchants)), query.page, query.pageSize)),
    );
  }

  override inventory(query: ListQuery): Observable<InventoryPlan[]> {
    let params = this.merchantParams(query.merchantId);
    const planId = query['planId'];
    if (typeof planId === 'string' && planId && planId !== 'all') {
      const parsed = num(planId);
      if (parsed !== undefined) params = params.set('planId', parsed);
    }
    const stock = query['stock'];
    if (typeof stock === 'string' && (stock === 'InStock' || stock === 'LowStock')) {
      params = params.set('stockStatus', stock);
    }
    return this.get<unknown>('/subscription-cards/inventory', params).pipe(map((body) => list(body).map(inventoryPlan)));
  }

  override exportCard(cardId: string, format = 'png'): Observable<BatchExport> {
    return this.exportFile(`/subscription-cards/${cardId}/export`, format, `card-${cardId}`);
  }

  override inventoryCards(query: ListQuery): Observable<Page<InventoryCard>> {
    let params = this.merchantParams(query.merchantId).set('page', query.page).set('pageSize', Math.min(query.pageSize, 100));
    const planId = query['planId'];
    if (typeof planId === 'string' && planId && planId !== 'all') {
      const parsed = num(planId);
      if (parsed !== undefined) params = params.set('planId', parsed);
    }
    const statusCode = cardStatusCode(query['status']);
    if (statusCode !== undefined) params = params.set('status', statusCode);
    const assignment = assignmentTypeCode(query['assignmentType']);
    if (assignment !== undefined) params = params.set('assignmentType', assignment);
    return this.getPage('/subscription-cards/inventory/cards', params).pipe(
      map((result) => toPage(result, list(result.body).map(inventoryCard), query.page, query.pageSize)),
    );
  }

  override exportCards(cardIds: string[], format = 'pdf'): Observable<BatchExport> {
    const ids = cardIds.map(num).filter((value): value is number => value !== undefined);
    if (!ids.length) {
      return throwError(() => new ApiError('VALIDATION', 'اختر كارتًا واحدًا على الأقل.', 400));
    }
    if (ids.length > 200) {
      return throwError(() => new ApiError('VALIDATION', 'الحد الأقصى للتصدير 200 كارت.', 400));
    }
    const safe = ['pdf', 'png', 'zip', 'csv', 'xlsx'].includes(format) ? format : 'csv';
    if (safe === 'png' && ids.length !== 1) {
      return throwError(() => new ApiError('VALIDATION', 'صيغة PNG متاحة لكارت واحد فقط.', 400));
    }
    return this.http
      .post(`${environment.apiUrl}/subscription-cards/export`, { cardIds: ids, format: safe }, { responseType: 'blob', observe: 'response' })
      .pipe(
        map((response) => {
          const blob = response.body ?? new Blob();
          const named = /filename=\"?([^\";]+)\"?/i.exec(response.headers.get('content-disposition') ?? '');
          return { fileName: named?.[1] || `cards.${safe}`, content: '', rows: ids.length, blob };
        }),
        catchError((error: unknown) => {
          if (error instanceof HttpErrorResponse && error.error instanceof Blob) {
            return from((error.error as Blob).text()).pipe(
              switchMap((raw) => {
                let parsed: unknown = raw;
                try {
                  parsed = JSON.parse(raw);
                } catch {
                  parsed = raw;
                }
                return throwError(() => asError(new HttpErrorResponse({ error: parsed, status: error.status, statusText: error.statusText, url: error.url ?? undefined })));
              }),
            );
          }
          return throwError(() => asError(error));
        }),
      );
  }

  override offers(query: ListQuery): Observable<Page<Offer>> {
    let params = this.merchantParams(query.merchantId).set('page', query.page).set('pageSize', query.pageSize);
    const planId = query['planId'];
    if (typeof planId === 'string' && planId && planId !== 'all') {
      const parsed = num(planId);
      if (parsed !== undefined) params = params.set('subscriptionPlanId', parsed);
    }
    const statusName = offerStatusParam(query['status']);
    if (statusName) params = params.set('offerStatus', statusName);
    if (query.search?.trim()) params = params.set('search', query.search.trim());
    const categoryId = query['categoryId'];
    if (typeof categoryId === 'string' && categoryId && categoryId !== 'all') {
      const parsed = num(categoryId);
      if (parsed !== undefined) params = params.set('categoryId', parsed);
    }
    return this.getPage('/subscription-offers', params).pipe(map((result) => toPage(result, list(result.body).map(offer), query.page, query.pageSize)));
  }

  override offerDetails(offerId: string): Observable<Offer> {
    return this.get<unknown>(`/subscription-offers/${offerId}`).pipe(map((body) => offer(one(body))));
  }

  override saveOffer(offerId: string | null, input: OfferInput, status: OfferStatusName | null, options?: { terms?: boolean }): Observable<OpResult> {
    const terms = offerTerms(input);
    const merchantId = num(input.merchantId);
    if (!offerId) {
      return this.post('/subscription-offers', {
        ...terms,
        ...(merchantId !== undefined ? { merchantId } : this.merchantBody()),
        audience: AUDIENCE_NAME[input.audience],
        appliesToAllPlans: input.appliesToAllPlans,
        planIds: input.planIds.map(num).filter((value) => value !== undefined),
      }).pipe(
        switchMap((created) => {
          const offerId = id(one(created));
          return this.syncOfferImage(offerId, input).pipe(map(() => ({ id: offerId })));
        }),
      );
    }
    const writeTerms = options?.terms !== false;
    const termsCall = !writeTerms
      ? input.clearCategory || input.categoryId
        ? this.setOfferCategory(offerId, input.categoryId ?? null, !!input.clearCategory)
        : of({})
      : status === 'draft' || !status
        ? this.put(`/subscription-offers/${offerId}`, terms)
        : this.post(`/subscription-offers/${offerId}/versions`, terms);
    return termsCall.pipe(
      switchMap(() => this.put(`/subscription-offers/${offerId}/audience`, { audience: AUDIENCE_NAME[input.audience] })),
      switchMap(() => this.put(`/subscription-offers/${offerId}/plans`, {
        appliesToAllPlans: input.appliesToAllPlans,
        planIds: input.appliesToAllPlans ? [] : input.planIds.map(num).filter((value) => value !== undefined),
      })),
      switchMap(() => this.syncOfferImage(offerId, input)),
      map(() => ({ id: offerId })),
    );
  }

  override setOfferStatus(offerId: string, action: 'publish' | 'stop' | 'reactivate'): Observable<OpResult> {
    return this.post(`/subscription-offers/${offerId}/${action}`, {}).pipe(map(() => ({})));
  }

  override offerHistory(offerId: string): Observable<OfferVersionView[]> {
    return this.get<unknown>(`/subscription-offers/${offerId}/versions`).pipe(
      map((body) => list(body).map(offerVersionView)),
    );
  }

  override usageGroups(query: ListQuery): Observable<Page<UsageGroup>> {
    let params = this.merchantParams(query.merchantId).set('page', query.page).set('pageSize', query.pageSize);
    const active = query['active'];
    if (active === 'true' || active === 'false') params = params.set('active', active);
    const planId = query['planId'];
    if (typeof planId === 'string' && planId && planId !== 'all') {
      const parsed = num(planId);
      if (parsed !== undefined) params = params.set('planId', parsed);
    }
    const limit = query['usageLimitType'];
    if (typeof limit === 'string' && limit && limit !== 'all' && limit in USAGE_LIMIT_NAME) {
      params = params.set('usageLimitType', USAGE_LIMIT_NAME[limit as UsageLimitType]);
    }
    return this.getPage('/subscription-usage-pools', params).pipe(map((result) => toPage(result, list(result.body).map(usageGroup), query.page, query.pageSize)));
  }

  override usageGroup(groupId: string): Observable<UsageGroup> {
    return this.get<unknown>(`/subscription-usage-pools/${groupId}`).pipe(map((body) => usageGroup(one(body))));
  }

  override saveUsageGroup(groupId: string | null, input: UsageGroupInput): Observable<OpResult> {
    const merchantId = num(input.merchantId);
    const body = {
      ...(merchantId !== undefined ? { merchantId } : this.merchantBody()),
      nameAr: input.name.ar,
      nameEn: input.name.en,
      descriptionAr: input.description.ar || null,
      descriptionEn: input.description.en || null,
      usageLimitType: USAGE_LIMIT_NAME[input.usageLimitType],
      usageLimit: input.usageLimit,
      members: input.members.map((member) => ({
        planBenefitId: member.planBenefitId ? num(member.planBenefitId) : null,
        offerId: member.offerId ? num(member.offerId) : null,
      })),
    };
    if (!groupId) {
      return this.post('/subscription-usage-pools', body).pipe(map(() => ({})));
    }
    return this.put(`/subscription-usage-pools/${groupId}`, body).pipe(
      switchMap(() => this.put(`/subscription-usage-pools/${groupId}/members`, body['members'])),
      map(() => ({})),
    );
  }

  override setUsageGroupActive(groupId: string, active: boolean): Observable<OpResult> {
    return this.post(`/subscription-usage-pools/${groupId}/${active ? 'activate' : 'deactivate'}`, {}).pipe(map(() => ({})));
  }

  override reassignCard(cardId: string, planId: string): Observable<OpResult> {
    return this.post(`/subscription-cards/${cardId}/reassign`, { planId: num(planId), ...this.merchantBody() }).pipe(map(() => ({})));
  }

  card(cardId: string): Observable<PhysicalCard> {
    return this.get<unknown>(`/subscription-cards/code/${encodeURIComponent(cardId)}`).pipe(map((body) => card(one(body))));
  }

  blockCard(cardId: string, reason: string): Observable<OpResult> {
    return this.reason(`/subscription-cards/${cardId}/block`, reason);
  }

  unblockCard(cardId: string, reason: string): Observable<OpResult> {
    return this.reason(`/subscription-cards/${cardId}/unblock`, reason);
  }

  batches(query: ListQuery): Observable<Page<CardBatch>> {
    let params = this.merchantParams(query.merchantId).set('page', query.page).set('pageSize', Math.min(query.pageSize, 100));
    if (query.search?.trim()) params = params.set('search', query.search.trim());
    const planId = query['planId'];
    if (typeof planId === 'string' && planId && planId !== 'all') {
      const parsed = num(planId);
      if (parsed !== undefined) params = params.set('planId', parsed);
    }
    return this.getPage('/subscription-card-batches', params).pipe(map((result) => toPage(result, list(result.body).map(batch), query.page, query.pageSize)));
  }

  generateBatch(input: { merchantId: string; planId: string; quantity: number; idempotencyKey: string }): Observable<CardBatch> {
    const merchantId = num(input.merchantId);
    return this.post('/subscription-card-batches', {
      subscriptionPlanId: num(input.planId),
      quantity: input.quantity,
      ...(merchantId !== undefined ? { merchantId } : {}),
      idempotencyKey: input.idempotencyKey,
    }).pipe(map((body) => batch(one(body))));
  }

  exportBatch(batchId: string, format = 'csv'): Observable<BatchExport> {
    return this.exportFile(`/subscription-card-batches/${batchId}/export`, format, `batch-${batchId}`);
  }

  override batch(batchId: string): Observable<CardBatch> {
    return this.get<unknown>(`/subscription-card-batches/${batchId}`).pipe(map((body) => batch(one(body))));
  }

  override batchCards(batchId: string): Observable<PhysicalCard[]> {
    return forkJoin({
      cards: this.get<unknown>(`/subscription-card-batches/${batchId}/cards`),
      merchants: this.merchantNames(),
    }).pipe(map(({ cards, merchants }) => list(cards).map((row) => withMerchant(card(row), merchants))));
  }

  override merchantById(merchantId: string): Observable<MerchantProfile> {
    return this.get<unknown>(`/Merchants/${merchantId}`).pipe(map((body) => merchantProfile(one(body))));
  }

  override myMerchantProfile(): Observable<MerchantProfile> {
    return this.get<unknown>('/Merchants/me').pipe(map((body) => merchantProfile(one(body))));
  }

  override saveMerchantProfile(input: MerchantProfileInput, create: boolean): Observable<OpResult> {
    if (!this.auth.isMerchant) {
      return throwError(() => new ApiError('FORBIDDEN', 'تعديل ملف التاجر يتم من حساب التاجر نفسه.', 403));
    }
    const body = {
      businessNameAr: input.businessName.ar,
      businessNameEn: input.businessName.en,
      category: input.category,
      logoUrl: input.logoUrl,
      coverImageUrl: input.coverImageUrl,
      descriptionAr: input.description.ar,
      descriptionEn: input.description.en,
      phone: input.phone,
      businessEmail: input.businessEmail,
      website: input.website,
      application: input.application,
      instagram: input.instagram,
      facebook: input.facebook,
      cityId: input.cityId ? num(input.cityId) ?? null : null,
    };
    const call = create ? this.post('/Merchants/profile', body) : this.put('/Merchants/profile', body);
    return call.pipe(
      switchMap(() => this.syncMerchantLogo(null, input.logoFile, !!input.clearLogo)),
      map(() => ({})),
    );
  }

  override createMerchant(input: MerchantCreateInput): Observable<OpResult> {
    if (!this.auth.isAdmin) {
      return throwError(() => new ApiError('FORBIDDEN', 'إضافة التاجر متاحة للأدمن فقط.', 403));
    }
    return this.merchantSignupToken(input).pipe(
        switchMap((token) => {
          if (!token) {
            return throwError(() => new ApiError('UNKNOWN', 'تم إنشاء الحساب لكن الخادم لم يُرجع رمز الدخول، فلم يكتمل ملف التاجر.', 500));
          }
          const headers = new HttpHeaders({ Authorization: `Bearer ${token}` });
          return this.http
            .post<unknown>(
              `${environment.apiUrl}/Merchants/profile`,
              {
                businessNameAr: input.businessName.ar,
                businessNameEn: input.businessName.en,
                category: input.category,
                logoUrl: null,
                coverImageUrl: null,
                descriptionAr: input.description.ar,
                descriptionEn: input.description.en,
                phone: input.phone,
                businessEmail: input.businessEmail,
                website: input.website,
                application: null,
                instagram: input.instagram,
                facebook: input.facebook,
                cityId: input.cityId ? num(input.cityId) ?? null : null,
              },
              { headers },
            )
            .pipe(catchError((error) => throwError(() => asError(error))));
        }),
        switchMap((profile) => {
          const merchantId = id(one(profile));
          if (!input.logoFile) return of({ id: merchantId });
          if (!merchantId) {
            return throwError(() => new ApiError('UNKNOWN', 'تم حفظ ملف التاجر لكن الخادم لم يُرجع رقمه، فلم يُرفع الشعار.', 500));
          }
          return this.syncMerchantLogo(merchantId, input.logoFile, false).pipe(map(() => ({ id: merchantId })));
        }),
      );
  }

  // ───────────────────────────── subscriptions ─────────────────────────────

  subscriptions(query: ListQuery): Observable<Page<SubscriptionRow>> {
    if (!this.isManager) {
      return this.get<unknown>('/user-subscriptions/me').pipe(map((body) => clientPage(list(body).map(subscription), query, (row) => `${row.customerName} ${row.cardNumber} ${row.phone}`)));
    }
    let params = this.adminListParams(query, 200);
    if (query.search?.trim()) params = params.set('search', query.search.trim());
    const planId = query['planId'];
    if (typeof planId === 'string' && planId && planId !== 'all') {
      const parsed = num(planId);
      if (parsed !== undefined) params = params.set('planId', parsed);
    }
    const statusCode = subscriptionStatusCode(query['status']);
    if (statusCode !== undefined) params = params.set('status', statusCode);
    return this.getPage('/admin/subscriptions', params).pipe(map((result) => toPage(result, list(result.body).map(subscription), query.page, query.pageSize)));
  }

  subscription(subId: string): Observable<SubscriptionDetail> {
    const details = this.get<unknown>(`/user-subscriptions/${subId}/details`).pipe(catchError(() => of(null)));
    const admin = this.isManager ? this.get<unknown>(`/admin/subscriptions/${subId}`).pipe(catchError(() => of(null))) : of(null);
    const mine = this.isManager ? of(null) : this.get<unknown>(`/user-subscriptions/me/${subId}`).pipe(catchError(() => of(null)));
    return forkJoin({ details, admin, mine, benefits: this.periodBenefits(subId), merchants: this.merchantNames() }).pipe(
      map(({ details, admin, mine, benefits, merchants }) => {
        const adminRow = admin ? one(admin) : null;
        const adminSub = adminRow ? obj(adminRow['subscription']) ?? adminRow : null;
        const source = details ? one(details) : adminSub ?? (mine ? one(mine) : null);
        if (!source) {
          throw new ApiError('NOT_FOUND', 'الاشتراك غير موجود.', 404);
        }
        const merged: Rec = { ...(adminSub ?? {}), ...source };
        if (adminRow && Array.isArray(adminRow['periods'])) merged['periods'] = adminRow['periods'];
        const guaranteed = list(source['guaranteedBenefits']);
        const offers = list(source['dynamicOffers']);
        if (Array.isArray(source['guaranteedBenefits']) || Array.isArray(source['dynamicOffers'])) {
          merged['benefits'] = [...guaranteed, ...offers];
        } else if (!Array.isArray(merged['benefits']) && (guaranteed.length || offers.length)) {
          merged['benefits'] = [...guaranteed, ...offers];
        }
        const result = detail(merged);
        const merchant = hasLoc(result.merchant) ? result.merchant : merchants.get(result.merchantId) ?? result.merchant;
        return {
          ...result,
          merchant,
          card: { ...result.card, merchant },
          benefits: result.benefits ?? benefits,
        };
      }),
    );
  }

  /** Current period benefits with Backend balances; null when the endpoint is not reachable. */
  private periodBenefits(subId: string): Observable<PeriodBenefit[] | null> {
    return this.get<unknown>(`/user-subscriptions/${subId}/benefits`).pipe(
      map((body) => list(body).map((row) => periodBenefit(row, false))),
      catchError(() => of(null)),
    );
  }

  suspend(subId: string, reason: string): Observable<OpResult> {
    return this.reason(`/user-subscriptions/${subId}/suspend`, reason);
  }

  resume(subId: string, reason: string): Observable<OpResult> {
    return this.post(`/user-subscriptions/${subId}/resume`, { reason, unblockCard: false, ...this.merchantBody() }).pipe(map(() => ({})));
  }

  terminate(subId: string, reason: string): Observable<OpResult> {
    return this.reason(`/user-subscriptions/${subId}/terminate`, reason);
  }

  blockCardOnly(subId: string, reason: string): Observable<OpResult> {
    return this.subscription(subId).pipe(switchMap((row) => this.blockCard(row.card.id, reason)));
  }

  blockCardAndSuspend(subId: string, reason: string): Observable<OpResult> {
    return this.blockCardOnly(subId, reason).pipe(switchMap(() => this.suspend(subId, reason)));
  }

  replaceCard(cardId: string, newCardNumber: string, reason: string): Observable<OpResult> {
    return this.post(`/subscription-cards/${cardId}/replace`, { newCardCode: newCardNumber, reason, ...this.merchantBody() }).pipe(map(() => ({})));
  }

  // ───────────────────────────── scan & redeem ─────────────────────────────

  /**
   * Read-only membership lookup. It never records a redemption. Reason 13, or a list of benefits and
   * offers, means the cashier must choose and then call redeem.
   */
  scan(code: string, branchId: string): Observable<ScanResult[]> {
    const body = { code, branchId: num(branchId) ?? branchId, ...this.merchantBody() };
    return this.http.post(`${environment.apiUrl}/subscription-cards/scan`, body).pipe(
      catchError((error: unknown) => {
        const payload = error instanceof HttpErrorResponse ? obj(error.error) : null;
        if (payload && ('reason' in payload || 'reasonName' in payload || Array.isArray(payload['benefits']))) {
          return of(payload);
        }
        return throwError(() => asError(error));
      }),
      map((res) => [scanResult(one(res), code, false)]),
    );
  }

  /** Read-only lookup (renew, customer search, phone search on the scan page). Never redeems. */
  inspect(query: string): Observable<ScanResult[]> {
    const value = query.trim();
    if (PHONE_QUERY.test(value.replace(/[\s-]/g, ''))) {
      const phone = value.replace(/[\s-]/g, '');
      if (this.isManager) {
        return this.get<unknown>('/admin/subscriptions', this.merchantParams()).pipe(
          map((body) =>
            list(body)
              .filter((row) => digits(text(row, 'phoneNumber', 'phone')).endsWith(digits(phone).slice(-10)))
              .map((row) => scanResult(row, text(row, 'cardNumber', 'code'), true)),
          ),
        );
      }
      return this.get<unknown>('/cashier/customers', new HttpParams().set('phone', phone)).pipe(
        map((body) =>
          list(body).map((person) => {
            const who = customer(person);
            return {
              ...scanResult({}, phone, true),
              query: phone,
              customer: who,
              card: null,
              subscription: null,
              benefits: [],
              guaranteedBenefits: [],
              dynamicOffers: [],
              message: '',
            };
          }),
        ),
      );
    }
    return this.get<unknown>(`/subscription-cards/code/${encodeURIComponent(value)}`).pipe(map((body) => [scanResult(one(body), value, true)]));
  }

  redeem(input: RedeemInput): Observable<RedeemResult> {
    const offerId = positiveId(input.offerId);
    const versionId = positiveId(input.offerVersionId);
    const periodBenefitId = positiveId(input.periodBenefitId);
    const named = (input.sourceType || '').replace(/[\s_-]+/g, '').toLowerCase();
    const offerReady = offerId !== undefined && versionId !== undefined;
    const benefitReady = periodBenefitId !== undefined;
    const body =
      named === 'dynamicoffer' && offerReady
        ? { code: input.code, offerId, expectedOfferVersionId: versionId }
        : named === 'guaranteed' && benefitReady
          ? { code: input.code, periodBenefitId }
          : named === '' && offerReady && !benefitReady
            ? { code: input.code, offerId, expectedOfferVersionId: versionId }
            : named === '' && benefitReady && !offerReady
              ? { code: input.code, periodBenefitId }
              : null;
    if (!body) {
      return throwError(() => new ApiError('UNKNOWN', 'الميزة أو العرض غير مكتملين في رد المسح.', 400));
    }
    return this.post('/subscription-cards/redeem', {
      ...body,
      branchId: num(input.branchId) ?? input.branchId,
      idempotencyKey: input.idempotencyKey,
      ...this.merchantBody(),
    }).pipe(
      map((body) => {
        const row = one(body);
        const red = obj(row['redemption']);
        const after = obj(row['benefit']) ?? obj(row['periodBenefit']);
        return {
          message: text(row, 'message'),
          redemption: red ? redemption(red) : null,
          benefit: after ? periodBenefit(after, false) : null,
          benefits: Array.isArray(row['benefits']) ? list(row['benefits']).map((item) => periodBenefit(item, false)) : null,
          replayed: bool(row, 'replayed', 'alreadyProcessed', false) || bool(row, 'isReplay', 'idempotentReplay', false),
        };
      }),
    );
  }

  // ───────────────────────────── renew / activate ─────────────────────────────

  renewalQuote(subscriptionId: string): Observable<RenewalQuote> {
    return this.subscription(subscriptionId).pipe(
      switchMap((row) =>
        (row.planId ? this.plan(row.planId).pipe(catchError(() => of(null))) : of(null)).pipe(
          map((chosen) => ({
            subscription: row,
            plan: chosen ?? plan({}),
            price: chosen ? chosen.price : null,
            durationDays: chosen ? chosen.durationDays : row.recordedDurationDays ?? null,
            newStart: '',
            newEnd: '',
            reasons: [
              ...row.reasons,
              ...(row.renewalUnavailableReason ? [{ code: 'RENEWAL', message: row.renewalUnavailableReason }] : []),
            ],
            canRenew: row.flags.canRenew,
          })),
        ),
      ),
    );
  }

  renew(subscriptionId: string, branchId: string, idempotencyKey: string): Observable<RenewalResult> {
    return this.post(`/user-subscriptions/${subscriptionId}/renew`, { idempotencyKey, branchId: num(branchId), ...this.merchantBody() }).pipe(
      switchMap((body) =>
        this.subscription(subscriptionId).pipe(
          map((row) => ({
            message: text(one(body), 'message'),
            subscription: row,
            payment: payment(one(body)),
            replayed: bool(one(body), 'replayed', 'alreadyProcessed', false),
          })),
        ),
      ),
    );
  }

  activationQuote(cardNumber: string): Observable<ActivationQuote> {
    return this.get<unknown>(`/subscription-cards/code/${encodeURIComponent(cardNumber)}`).pipe(
      switchMap((body) => {
        const row = one(body);
        const item = card(row);
        const planRow = obj(row['plan']) ?? obj(row['subscriptionPlan']);
        const planId = planRow ? id(planRow) : id(row, 'subscriptionPlanId', 'planId');
        const chosen$ = planId ? this.plan(planId).pipe(catchError(() => of(plan(planRow ?? {})))) : of(plan(planRow ?? {}));
        return chosen$.pipe(
          map((chosen) => ({
            card: item,
            plan: chosen,
            price: numberOrNull(row, 'price', 'recordedPrice') ?? chosen.price,
            durationDays: numberOrNull(row, 'durationDays', 'recordedDurationDays') ?? chosen.durationDays,
            startDate: text(row, 'startDate'),
            endDate: text(row, 'endDate'),
          })),
        );
      }),
    );
  }

  activate(input: ActivationInput): Observable<ActivationResult> {
    const digital = input.assignment === 'Digital';
    return this.post('/subscription-cards/activate', {
      code: digital ? '' : input.cardNumber,
      assignment: digital ? 'Digital' : 'Physical',
      ...(input.subscriptionPlanId ? { subscriptionPlanId: num(input.subscriptionPlanId) } : {}),
      fullName: input.customerName?.trim() ?? '',
      phoneNumber: input.phone,
      ...(input.email ? { email: input.email } : {}),
      branchId: num(input.branchId),
      idempotencyKey: input.idempotencyKey,
      ...this.merchantBody(),
    }).pipe(
      map((body) => {
        const row = one(body);
        return {
          message: text(row, 'message'),
          tempPassword: text(row, 'tempPassword', 'temporaryPassword', 'password') || undefined,
          newCustomer: bool(row, 'newCustomer', 'isNew', false) || bool(row, 'isNewCustomer', 'accountCreated', false),
          subscription: subscription(obj(row['subscription']) ?? row),
          payment: payment(obj(row['payment']) ?? row),
        };
      }),
    );
  }

  // ───────────────────────────── customers ─────────────────────────────

  customers(query: ListQuery): Observable<Page<Customer>> {
    if (!this.isManager) {
      const phone = query.search?.trim();
      if (!phone) {
        return of({ items: [], total: 0 });
      }
      return this.get<unknown>('/cashier/customers', new HttpParams().set('phone', phone)).pipe(
        map((body) => clientPage(list(body).map(customer), query, (row) => `${row.name} ${row.phone}`)),
      );
    }
    let params = this.adminListParams(query, 200);
    if (query.search?.trim()) params = params.set('search', query.search.trim());
    return this.getPage('/admin/subscriptions/customers', params).pipe(
      map((result) => toPage(result, list(result.body).map(customer), query.page, query.pageSize)),
    );
  }

  customer(customerId: string): Observable<CustomerDetail> {
    return this.customers({ page: 1, pageSize: 12, customerId }).pipe(
      map((page) => {
        const person = page.items.find((row) => row.id === customerId);
        if (!person) {
          throw new ApiError('NOT_FOUND', 'العميل غير موجود.', 404);
        }
        return { ...person, subscriptions: [], cards: [], payments: [], redemptions: [] };
      }),
    );
  }

  override cancelPending(subscriptionId: string, reason: string): Observable<OpResult> {
    return this.post(`/user-subscriptions/${subscriptionId}/cancel`, { reason: reason.trim(), ...this.merchantBody() }).pipe(map(() => ({})));
  }

  lookupCustomer(phone: string): Observable<CustomerLookup> {
    return this.get<unknown>('/cashier/customers', new HttpParams().set('phone', phone)).pipe(
      map((body) => {
        const row = one(body);
        const person = customer(row);
        return { found: !!person.id || !!person.phone, customer: person.id || person.phone ? person : null, conflict: false, message: null };
      }),
      catchError((error: unknown) => {
        const parsed = asError(error);
        if (parsed.status === 404) {
          return of({ found: false, customer: null, conflict: false, message: parsed.message });
        }
        if (parsed.status === 400 && /أكثر|ambiguous|conflict/i.test(parsed.message)) {
          return of({ found: false, customer: null, conflict: true, message: parsed.message });
        }
        return throwError(() => parsed);
      }),
    );
  }

  // ───────────────────────────── payments & redemptions ─────────────────────────────

  payments(query: ListQuery): Observable<Page<Payment>> {
    let params = this.adminListParams(query, 200);
    if (query.branchId && query.branchId !== 'all') {
      const branchId = num(query.branchId);
      if (branchId !== undefined) params = params.set('branchId', branchId);
    }
    if (query.from) params = params.set('dateFrom', `${query.from.slice(0, 10)}T00:00:00`);
    if (query.to) params = params.set('dateTo', `${query.to.slice(0, 10)}T23:59:59`);
    const planId = query['planId'];
    if (typeof planId === 'string' && planId && planId !== 'all') {
      const parsed = num(planId);
      if (parsed !== undefined) params = params.set('planId', parsed);
    }
    const subscriptionId = query['subscriptionId'];
    if (typeof subscriptionId === 'string' && subscriptionId.trim()) {
      const parsed = num(subscriptionId);
      if (parsed !== undefined) params = params.set('subscriptionId', parsed);
    }
    const sort = typeof query['sort'] === 'string' ? query['sort'] : '';
    if (sort === 'paidat' || sort === 'amount' || sort === 'id') {
      params = params.set('sort', sort);
      if (query['sortDirection'] === 'asc' || query['sortDirection'] === 'desc') params = params.set('sortDirection', String(query['sortDirection']));
    }
    return this.getPage('/admin/subscriptions/payments', params).pipe(map((result) => toPage(result, list(result.body).map(payment), query.page, query.pageSize)));
  }

  pendingPayments(query: ListQuery): Observable<Page<Payment>> {
    let params = this.merchantParams(query.merchantId);
    if (query.search?.trim()) params = params.set('phone', query.search.trim());
    const planId = query['planId'];
    if (typeof planId === 'string' && planId && planId !== 'all') {
      const parsed = num(planId);
      if (parsed !== undefined) params = params.set('planId', parsed);
    }
    if (query.from) params = params.set('requestedFrom', `${query.from.slice(0, 10)}T00:00:00`);
    if (query.to) params = params.set('requestedTo', `${query.to.slice(0, 10)}T23:59:59`);
    const status = subscriptionStatusCode(query['status']);
    if (status !== undefined) params = params.set('status', String(status));
    params = params.set('page', query.page || 1).set('pageSize', Math.min(query.pageSize || 12, 100));
    return this.getPage('/user-subscriptions/merchant/pending', params).pipe(
      map((result) => toPage(result, list(result.body).map(pendingSubscription), query.page, query.pageSize)),
    );
  }

  /** One status of this merchant's subscriptions. 1 pending, 2 active, 3 expired. Always paged. */
  merchantSubscriptions(status: number): Observable<SubscriptionRow[]> {
    return this.operatorSubscriptions({ page: 1, pageSize: 12, status: status === 2 ? 'active' : status === 3 ? 'expired' : 'pendingPayment' }).pipe(
      map((page) => page.items),
    );
  }

  override operatorSubscriptions(query: ListQuery): Observable<Page<SubscriptionRow>> {
    let params = this.merchantParams(query.merchantId);
    if (query.search?.trim()) params = params.set('phone', query.search.trim());
    const planId = query['planId'];
    if (typeof planId === 'string' && planId && planId !== 'all') {
      const parsed = num(planId);
      if (parsed !== undefined) params = params.set('planId', parsed);
    }
    const status = subscriptionStatusCode(query['status']) ?? 1;
    params = params.set('status', String(status));
    if (query.from) params = params.set('requestedFrom', `${query.from.slice(0, 10)}T00:00:00`);
    if (query.to) params = params.set('requestedTo', `${query.to.slice(0, 10)}T23:59:59`);
    params = params.set('page', query.page || 1).set('pageSize', Math.min(query.pageSize || 12, 100));
    return this.getPage('/user-subscriptions/merchant/pending', params).pipe(
      map((result) => toPage(result, list(result.body).map(subscription), query.page, query.pageSize)),
    );
  }

  confirmPayment(paymentId: string, input?: { idempotencyKey?: string; assignment?: string; cardCode?: string; branchId?: string }): Observable<OpResult> {
    if (input?.assignment !== 'Physical' && input?.assignment !== 'Digital') {
      return throwError(() => new ApiError('VALIDATION', 'اختار تحدد الكارت بنفسك أو تسيب السيستم يختاره.', 400));
    }
    const assignment = input.assignment;
    return this.post(`/user-subscriptions/${paymentId}/confirm`, {
      branchId: num(input?.branchId || this.scope.branchId),
      assignment,
      ...(assignment === 'Physical' && input?.cardCode ? { cardCode: input.cardCode } : {}),
      idempotencyKey: input?.idempotencyKey,
      ...this.merchantBody(),
    }).pipe(map((body) => ({ message: text(one(body), 'message', 'actionMessage') })));
  }

  redemptions(query: ListQuery): Observable<Page<Redemption>> {
    let params = this.adminListParams(query, 200);
    if (query.branchId && query.branchId !== 'all') {
      const branchId = num(query.branchId);
      if (branchId !== undefined) params = params.set('branchId', branchId);
    }
    if (query.from) params = params.set('dateFrom', `${query.from.slice(0, 10)}T00:00:00`);
    if (query.to) params = params.set('dateTo', `${query.to.slice(0, 10)}T23:59:59`);
    const planId = query['planId'];
    if (typeof planId === 'string' && planId && planId !== 'all') {
      const parsed = num(planId);
      if (parsed !== undefined) params = params.set('planId', parsed);
    }
    const subscriptionId = query['subscriptionId'];
    if (typeof subscriptionId === 'string' && subscriptionId.trim()) {
      const parsed = num(subscriptionId);
      if (parsed !== undefined) params = params.set('subscriptionId', parsed);
    }
    const sort = typeof query['sort'] === 'string' ? query['sort'] : '';
    if (sort === 'redeemedat' || sort === 'id') {
      params = params.set('sort', sort);
      if (query['sortDirection'] === 'asc' || query['sortDirection'] === 'desc') params = params.set('sortDirection', String(query['sortDirection']));
    }
    // The register can be narrowed to completed or cancelled. The backend flag is sent along; rows are also checked here so the list is right even if it is ignored.
    const wanted = query['status'] === 'completed' || query['status'] === 'cancelled' ? (query['status'] as 'completed' | 'cancelled') : null;
    if (wanted) params = params.set('isCancelled', wanted === 'cancelled');
    return this.getPage('/admin/subscriptions/redemptions', params).pipe(
      map((result) => {
        const rows = list(result.body).map(redemption).filter((row) => !wanted || row.status === wanted);
        return toPage(result, rows, query.page, query.pageSize);
      }),
    );
  }

  cancelRedemption(redemptionId: string, reason: string): Observable<OpResult> {
    return this.reason(`/user-subscriptions/redemptions/${redemptionId}/cancel`, reason);
  }

  // ───────────────────────────── cashiers ─────────────────────────────

  cashiers(query: ListQuery): Observable<Page<CashierAccount>> {
    return this.get<unknown>('/cashiers', this.merchantParams(query.merchantId)).pipe(
      switchMap((body) => this.withCashierMerchants(list(body).map(cashier), query.merchantId)),
      map((mapped) => {
        let rows = mapped;
        const wanted = query['status'];
        if (wanted === 'enabled' || wanted === 'disabled') rows = rows.filter((row) => row.accountStatus === wanted);
        return clientPage(rows, query, (row) => `${row.name} ${row.login}`);
      }),
    );
  }

  saveCashier(cashierId: string | null, input: CashierInput): Observable<OpResult & TempPassword> {
    const merchant = this.cashierMerchant(input.merchantId);
    if (merchant.error) return throwError(() => merchant.error!);
    const branchIds = input.branchIds.map(num).filter((value) => value !== undefined);
    if (!cashierId && !branchIds.length) {
      return throwError(() => new ApiError('VALIDATION', 'يجب تعيين الكاشير على فرع واحد على الأقل.', 400));
    }
    const call = cashierId
      ? this.put(`/cashiers/${cashierId}`, { fullName: input.name, phoneNumber: input.login, ...merchant.body })
      : this.post('/cashiers', {
          fullName: input.name,
          phoneNumber: input.login,
          password: input.password,
          branchIds,
          ...merchant.body,
        });
    return call.pipe(map((body) => ({ tempPassword: text(one(body), 'tempPassword', 'temporaryPassword', 'password') || undefined })));
  }

  assignBranches(cashierId: string, branchIds: string[], merchantId?: string): Observable<OpResult> {
    const ids = branchIds.map(num).filter((value) => value !== undefined);
    if (!ids.length) {
      return throwError(() => new ApiError('VALIDATION', 'يجب تعيين الكاشير على فرع واحد على الأقل.', 400));
    }
    const merchant = this.cashierMerchant(merchantId);
    if (merchant.error) return throwError(() => merchant.error!);
    return this.put(`/cashiers/${cashierId}/branches`, {
      branchIds: ids,
      ...merchant.body,
    }).pipe(map(() => ({})));
  }

  setCashierEnabled(cashierId: string, enabled: boolean, reason: string): Observable<OpResult> {
    return this.post(`/cashiers/${cashierId}/${enabled ? 'enable' : 'disable'}`, { reason, ...this.merchantBody() }).pipe(map(() => ({})));
  }

  resetCashierPassword(cashierId: string): Observable<OpResult & TempPassword> {
    return this.post(`/cashiers/${cashierId}/reset-password`, this.merchantBody()).pipe(
      map((body) => ({ tempPassword: text(one(body), 'tempPassword', 'temporaryPassword', 'password') || undefined })),
    );
  }

  cashierOperations(cashierId: string, query: ListQuery): Observable<Page<CashierTransaction>> {
    return this.operationPage(`/cashiers/${cashierId}/operations`, query, false);
  }

  // ───────────────────────────── branches ─────────────────────────────

  branches(query: ListQuery): Observable<Page<BranchRecord>> {
    const merchantId = this.auth.isAdmin && query.merchantId && query.merchantId !== 'all' ? query.merchantId : null;
    const rows$: Observable<unknown> = this.auth.isMerchant
      ? this.get<unknown>('/Branches/me')
      : merchantId
        ? this.branchesOfMerchants([merchantId])
        : this.get<unknown>('/Merchants').pipe(switchMap((merchants) => this.branchesOfMerchants(list(merchants).map((row) => id(row)))));
    return rows$.pipe(
      map((body) => {
        let rows = list(body).map((row) => branchRecord(row, this.auth.merchantId ?? ''));
        const wanted = query['status'];
        if (wanted === 'active' || wanted === 'inactive') rows = rows.filter((row) => row.active === (wanted === 'active'));
        return clientPage(rows, query, (row) => `${row.name.ar} ${row.name.en} ${row.address.ar} ${row.address.en} ${row.phone}`);
      }),
    );
  }

  saveBranch(branchId: string | null, input: BranchInput): Observable<OpResult> {
    const fields = {
      branchNameAr: input.name.ar,
      branchNameEn: input.name.en,
      addressAr: input.address.ar,
      addressEn: input.address.en,
      phone: input.phone,
      isActive: input.active,
    };
    if (!this.auth.isMerchant) {
      // UpsertBranchRequest has no merchant field: create and update belong to the merchant account.
      return throwError(() => new ApiError('FORBIDDEN', 'إضافة الفرع وتعديله يتمّان من حساب التاجر نفسه.', 403));
    }
    if (!branchId) {
      return this.post('/Branches', {
        ...fields,
        countryAr: '',
        countryEn: '',
        governorateAr: '',
        governorateEn: '',
        cityId: null,
        latitude: 0,
        longitude: 0,
      }).pipe(map(() => ({})));
    }
    // Fields this screen does not edit (country, governorate, city, location) are sent back unchanged.
    return this.get<unknown>(`/Branches/${branchId}`).pipe(
      switchMap((body) => {
        const row = one(body);
        const keep: Rec = {};
        for (const key of ['countryEn', 'countryAr', 'governorateEn', 'governorateAr', 'cityId', 'latitude', 'longitude']) {
          if (row[key] !== undefined) keep[key] = row[key];
        }
        return this.put(`/Branches/${branchId}`, { ...keep, ...fields });
      }),
      map(() => ({})),
    );
  }

  override deleteBranch(branchId: string): Observable<OpResult> {
    if (!this.auth.isMerchant) {
      return throwError(() => new ApiError('FORBIDDEN', 'حذف الفرع يتم من حساب التاجر نفسه.', 403));
    }
    return this.http.delete(`${environment.apiUrl}/Branches/${branchId}`).pipe(
      map(() => ({})),
      catchError((error) => throwError(() => asError(error))),
    );
  }

  // ───────────────────────────── customer app ─────────────────────────────

  myCards(): Observable<MemberCard[]> {
    return forkJoin({
      cards: this.get<unknown>('/subscription-cards/me'),
      subs: this.get<unknown>('/user-subscriptions/me'),
    }).pipe(
      map(({ cards, subs }) => {
        const subRows = list(subs);
        return list(cards).map((row) => {
          const subId = id(row, 'userSubscriptionId', 'subscriptionId');
          const sub = subRows.find((item) => subId && id(item) === subId) ?? null;
          return { ...memberCard(row, sub), cardLinked: true };
        });
      }),
    );
  }

  mySubscription(subId: string): Observable<MemberSubscription> {
    return forkJoin({
      details: this.get<unknown>(`/user-subscriptions/me/${subId}/details`),
      mine: this.get<unknown>(`/user-subscriptions/me/${subId}`),
      cards: this.get<unknown>('/subscription-cards/me').pipe(catchError(() => of(undefined))),
    }).pipe(
      switchMap(({ details, mine, cards }) => {
        const owned = one(mine);
        const merchantId = id(owned, 'merchantId');
        const brand = merchantId
          ? this.get<unknown>(`/Merchants/${merchantId}`).pipe(catchError(() => of(null)))
          : of(null);
        return brand.pipe(map((merchant) => ({ details, mine: owned, cards, merchant })));
      }),
      map(({ details, mine, cards, merchant }) => {
        const row = one(details);
        const merchantRow = merchant ? one(merchant) : {};
        const cardId = id(row, 'cardId') || id(mine, 'subscriptionCardId');
        const ownedCards = cards === undefined ? null : list(cards);
        const linked = ownedCards?.find((item) => (cardId && id(item) === cardId) || id(item, 'userSubscriptionId', 'subscriptionId') === subId) ?? null;
        const base = memberCard(linked ?? {}, mine);
        const stated = explicitCardStatus(mine) ?? explicitCardStatus(row);
        const benefitRows = [
          ...(Array.isArray(row['guaranteedBenefits']) ? list(row['guaranteedBenefits']) : []),
          ...(Array.isArray(row['dynamicOffers']) ? list(row['dynamicOffers']) : []),
          ...(Array.isArray(row['benefits']) ? list(row['benefits']) : []),
        ];
        const seen = new Set<string>();
        const benefits = benefitRows
          .map((item) => periodBenefit(item, false))
          .filter((item) => {
            const key = item.offerId ? `offer:${item.offerId}` : item.periodBenefitId ? `benefit:${item.periodBenefitId}` : `${item.name.ar}|${item.name.en}`;
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
          });
        const historyRaw = row['redemptions'] ?? mine['redemptions'] ?? row['usageHistory'] ?? row['history'];
        const paymentRows = row['payments'] ?? mine['payments'];
        const logo = text(merchantRow, 'logoUrl') || base.merchantLogo;
        const accent = text(mine, 'primaryColor');
        return {
          ...base,
          id: base.id || subId,
          subscriptionId: subId,
          planId: id(row, 'planId') || id(mine, 'subscriptionPlanId') || base.planId,
          merchant: hasLoc(base.merchant) ? base.merchant : loc(merchantRow, 'businessName', 'name'),
          merchantLogo: logo || null,
          plan: hasLoc(base.plan) ? base.plan : loc(row, 'planName', 'name'),
          cardNumber: linked ? text(linked, 'cardNumber') : cardId ? text(row, 'cardNumber') || text(mine, 'cardNumber') : '',
          qrCode: linked ? customerQr(linked) : null,
          qrImage: linked && customerQrVisible(linked) ? imageUrl(text(linked, 'qrImageUrl', 'qrImage', 'qrCodeImage', 'qrCodeUrl')) : null,
          cardStatus: (linked ? explicitCardStatus(linked) ?? base.cardStatus : stated ?? base.cardStatus) ?? 'unassigned',
          cardLinked: !!linked || !!cardId || stated !== null,
          cardsUnavailable: cards === undefined,
          subscriptionStatus: subscriptionStatusOf(mine),
          startDate: text(row, 'startDate') || text(mine, 'startsAt') || null,
          endDate: text(row, 'endDate') || text(mine, 'endsAt') || null,
          remainingDays: numberOrNull(row, 'remainingDays') ?? numberOrNull(mine, 'remainingDays'),
          canRenew: flagAt([mine, row], ['canRenew']),
          recordedPrice: numberOrNull(row, 'recordedPrice') ?? numberOrNull(mine, 'recordedPrice'),
          recordedDurationDays: numberOrNull(mine, 'recordedDurationDays'),
          agreementStatus: text(row, 'agreementStatusName') || text(mine, 'agreementStatusName') || null,
          renewedFromSubscriptionId: id(row, 'renewedFromSubscriptionId') || id(mine, 'renewedFromSubscriptionId') || null,
          nextSubscriptionId: id(row, 'nextSubscriptionId') || id(mine, 'nextSubscriptionId') || null,
          renewalUnavailableReason: text(row, 'renewalUnavailableReason') || text(mine, 'renewalUnavailableReason') || null,
          coverUrl: imageUrl(text(mine, 'cardCoverImageUrl')) ,
          accent: /^#[0-9a-f]{3,8}$/i.test(accent) ? accent : null,
          totalDays: numberOrNull(mine, 'recordedDurationDays') ?? numberOrNull(row, 'durationDays', 'totalDays'),
          benefits,
          periods: customerPeriods(row),
          history: Array.isArray(historyRaw) ? list(historyRaw).map(memberUsage) : null,
          payments: Array.isArray(paymentRows)
            ? list(paymentRows).map((item) => ({
                at: text(item, 'paidAt', 'paidOn', 'createdAt'),
                amount: numberOrNull(item, 'paidAmount', 'amount'),
                kind: text(item, 'kindName', 'kind'),
              }))
            : null,
        };
      }),
    );
  }

  override mySubscriptions(): Observable<MemberCard[]> {
    return this.get<unknown>('/user-subscriptions/me').pipe(map((body) => list(body).map((row) => memberCard({}, row))));
  }

  override mySubscriptionDetails(subId: string): Observable<MemberSubscription> {
    return this.mySubscription(subId);
  }

  override myRedemptions(query: CustomerHistoryQuery): Observable<Page<CustomerRedemptionHistory>> {
    return this.getPage('/user-subscriptions/me/redemptions', this.historyParams(query, true)).pipe(
      map((result) => toPage(result, list(result.body).map(customerRedemptionHistory), query.page, query.pageSize)),
    );
  }

  override myPayments(query: CustomerHistoryQuery): Observable<Page<CustomerPaymentHistory>> {
    return this.getPage('/user-subscriptions/me/payments', this.historyParams(query, false)).pipe(
      map((result) => toPage(result, list(result.body).map(customerPaymentHistory), query.page, query.pageSize)),
    );
  }

  override myPeriods(query: CustomerHistoryQuery): Observable<Page<CustomerPeriodHistory>> {
    return this.getPage('/user-subscriptions/me/periods', this.historyParams(query, false)).pipe(
      map((result) => toPage(result, list(result.body).map(customerPeriodHistory), query.page, query.pageSize)),
    );
  }

  override categories(query: ListQuery): Observable<Page<SubscriptionCategory>> {
    let params = this.merchantParams(query.merchantId).set('page', query.page).set('pageSize', Math.min(Math.max(query.pageSize, 1), 100));
    if (query.search?.trim()) params = params.set('search', query.search.trim());
    if (query['isActive'] === 'true' || query['isActive'] === 'false') params = params.set('isActive', query['isActive']);
    if (typeof query['sortBy'] === 'string' && query['sortBy']) params = params.set('sortBy', query['sortBy']);
    if (typeof query['sortDir'] === 'string' && query['sortDir']) params = params.set('sortDir', query['sortDir']);
    return this.getPage('/subscription-categories', params).pipe(
      map((result) => toPage(result, list(result.body).map(category), query.page, query.pageSize)),
    );
  }

  override category(categoryId: string): Observable<SubscriptionCategory> {
    return this.get<unknown>(`/subscription-categories/${categoryId}`).pipe(map((body) => category(one(body))));
  }

  override saveCategory(categoryId: string | null, input: SubscriptionCategoryInput): Observable<OpResult> {
    const merchantId = num(input.merchantId);
    const body = {
      ...(merchantId !== undefined ? { merchantId } : this.merchantBody()),
      nameAr: input.name.ar,
      nameEn: input.name.en,
      descriptionAr: input.description.ar || null,
      descriptionEn: input.description.en || null,
      sortOrder: input.sortOrder,
      isActive: input.isActive,
      ...(input.clearImageUrl ? { clearImageUrl: true } : input.imageUrl !== undefined ? { imageUrl: input.imageUrl } : {}),
    };
    const call = categoryId ? this.put(`/subscription-categories/${categoryId}`, body) : this.post('/subscription-categories', body);
    return call.pipe(
      switchMap((saved) => {
        const savedId = categoryId || id(one(saved));
        return this.syncCategoryImage(savedId, input).pipe(map(() => ({ id: savedId })));
      }),
    );
  }

  override setCategoryActive(categoryId: string, active: boolean): Observable<OpResult> {
    return this.post(`/subscription-categories/${categoryId}/${active ? 'activate' : 'deactivate'}`, {}).pipe(map(() => ({})));
  }

  override setOfferCategory(offerId: string, categoryId: string | null, clearCategory: boolean): Observable<OpResult> {
    return this.put(`/subscription-offers/${offerId}/category`, {
      categoryId: categoryId ? num(categoryId) ?? null : null,
      clearCategory,
    }).pipe(map(() => ({})));
  }

  private historyParams(query: CustomerHistoryQuery, redemptions: boolean): HttpParams {
    let params = new HttpParams().set('page', query.page).set('pageSize', Math.min(query.pageSize, 100));
    if (query.merchantId) {
      const merchantId = num(query.merchantId);
      if (merchantId !== undefined) params = params.set('merchantId', merchantId);
    }
    if (query.cardId) {
      const cardId = num(query.cardId);
      if (cardId !== undefined) params = params.set('cardId', cardId);
    }
    if (query.subscriptionId) {
      const subscriptionId = num(query.subscriptionId);
      if (subscriptionId !== undefined) params = params.set('subscriptionId', subscriptionId);
    }
    if (query.dateFrom) params = params.set('dateFrom', query.dateFrom);
    if (query.dateTo) params = params.set('dateTo', query.dateTo);
    if (redemptions && query.sourceType) params = params.set('sourceType', query.sourceType);
    if (redemptions && typeof query.isCancelled === 'boolean') params = params.set('isCancelled', query.isCancelled);
    return params;
  }

  override myRequests(): Observable<MemberCard[]> {
    return this.get<unknown>('/user-subscriptions/me').pipe(
      map((body) =>
        list(body).map((row) => {
          const stated = explicitCardStatus(row);
          const card = memberCard({}, row);
          const pending = card.subscriptionStatus === 'pendingPayment';
          return {
            ...card,
            id: id(row),
            subscriptionId: id(row),
            planId: id(row, 'subscriptionPlanId', 'planId'),
            cardLinked: stated !== null,
            cardStatus: stated ?? card.cardStatus,
            cardNumber: pending || !stated ? '' : card.cardNumber,
            qrCode: null,
            qrImage: null,
          };
        }),
      ),
    );
  }

  override catalogMerchants(): Observable<CatalogMerchant[]> {
    return this.get<unknown>('/Merchants').pipe(
      map((body) =>
        list(body).map((row) => ({
          id: id(row),
          name: loc(row, 'businessName', 'name'),
          category: text(row, 'categoryNameAr', 'categoryName', 'category'),
          city: text(row, 'cityNameAr', 'cityName'),
          logoUrl: text(row, 'logoUrl') || null,
        })),
      ),
    );
  }

  override planAssignmentMode(planId: string): Observable<AssignmentMode | null> {
    return this.get<unknown>(`/subscription-plans/${planId}`).pipe(map((body) => statedAssignmentMode(one(body))));
  }

  override catalogMerchant(merchantId: string): Observable<CatalogMerchant> {
    return this.get<unknown>(`/Merchants/${merchantId}`).pipe(
      map((body) => {
        const row = one(body);
        return {
          id: id(row) || merchantId,
          name: loc(row, 'businessName', 'name'),
          category: text(row, 'categoryNameAr', 'categoryName', 'category'),
          city: text(row, 'cityNameAr', 'cityName'),
          logoUrl: text(row, 'logoUrl') || null,
          coverUrl: imageUrl(text(row, 'coverImageUrl')),
          description: loc(row, 'description'),
          phone: text(row, 'phone'),
          branches: list(row['branches']).map((branch) => ({ id: id(branch, 'id', 'branchId'), name: loc(branch, 'branchName', 'name') })),
        };
      }),
    );
  }

  override catalogPlan(planId: string): Observable<CatalogPlan> {
    return this.get<unknown>(`/subscription-plans/${planId}`).pipe(switchMap((body) => this.publicPlan(one(body))));
  }

  override merchantBranches(merchantId: string): Observable<{ id: string; name: { ar: string; en: string } }[]> {
    return this.get<unknown>(`/Branches/merchant/${merchantId}`).pipe(
      map((body) => list(body).map((row) => ({ id: id(row, 'id', 'branchId'), name: loc(row, 'branchName', 'name') }))),
    );
  }

  override catalogPlans(merchantId: string): Observable<CatalogPlan[]> {
    return this.get<unknown>(`/subscription-plans/merchant/${merchantId}`).pipe(
      switchMap((body) => {
        const rows = list(body).filter((row) => bool(row, 'isActive', 'active', true));
        if (!rows.length) return of([]);
        return forkJoin(rows.map((row) => this.publicPlan(row)));
      }),
    );
  }

  override subscribe(planId: string): Observable<OpResult> {
    return this.post(`/user-subscriptions/subscribe/${planId}`, {}).pipe(map(() => ({})));
  }

  override cancelMyRequest(subscriptionId: string): Observable<OpResult> {
    return this.post(`/user-subscriptions/me/${subscriptionId}/cancel`, {}).pipe(map(() => ({})));
  }

  override account(): Observable<AccountProfile> {
    return this.get<unknown>('/Auth/me').pipe(
      map((body) => {
        const row = one(body);
        return {
          name: text(row, 'fullName', 'name'),
          email: text(row, 'email'),
          phone: text(row, 'phoneNumber', 'phone'),
        };
      }),
    );
  }

  override changePassword(currentPassword: string, newPassword: string): Observable<OpResult> {
    return this.post('/Auth/change-password', { currentPassword, newPassword }).pipe(map(() => ({})));
  }

  private publicPlan(row: Rec): Observable<CatalogPlan> {
    const mapped = asCatalogPlan(plan(row));
    if (hasBenefits(row) && Array.isArray(row['offers'])) return of(mapped);
    const planId = id(row);
    if (!planId) return of(mapped);
    return this.get<unknown>(`/subscription-plans/${planId}`).pipe(
      map((body) => {
        const detail = asCatalogPlan(plan(one(body)));
        return { ...detail, offers: detail.offers.length ? detail.offers : mapped.offers };
      }),
      catchError(() => of(mapped)),
    );
  }

  // ───────────────────────────── reports & logs ─────────────────────────────

  /** Reads the published report routes. Types with no route stay unavailable. */
  report(type: ReportType, query: ListQuery): Observable<ReportResult> {
    const kind: ReportType = type === 'sales' || type === 'revenue' ? 'payments' : type === 'renewals' || type === 'branchPerformance' || type === 'cashierPerformance' ? 'operations' : type;
    if (kind === 'cardInventory') {
      return this.inventory(query).pipe(map((rows) => inventoryReport(rows)));
    }
    const params = this.reportQuery(query, kind);
    if (kind === 'subscriptions') {
      return this.get<unknown>('/admin/reports/subscriptions', params).pipe(map((body) => subscriptionsReport(one(body))));
    }
    if (kind === 'payments') {
      return this.get<unknown>('/admin/reports/payments', params).pipe(map((body) => recordedPaymentsReport(one(body))));
    }
    if (kind === 'redemptions') {
      return this.get<unknown>('/admin/reports/redemption-history', params).pipe(map((body) => redemptionHistoryReport(one(body))));
    }
    if (kind === 'benefitUsage') {
      return this.get<unknown>('/admin/reports/benefit-usage', params).pipe(map((body) => benefitUsageReport(one(body))));
    }
    if (kind === 'sharedUsage') {
      return this.get<unknown>('/admin/reports/benefit-usage', params).pipe(map((body) => sharedUsageReport(one(body))));
    }
    if (kind === 'offerVersionUsage') {
      return this.get<unknown>('/admin/reports/offer-version-usage', params).pipe(map((body) => offerVersionUsageReport(one(body))));
    }
    if (kind === 'cardAllocation') {
      return this.get<unknown>('/admin/reports/cards', params).pipe(map((body) => cardAllocationReport(one(body))));
    }
    if (kind === 'operations') {
      return this.get<unknown>('/admin/reports/operations', params).pipe(map((body) => operationsReport(one(body))));
    }
    if (kind === 'integrations') {
      return this.get<unknown>('/admin/reports/integrations', params).pipe(map((body) => integrationsReport(one(body))));
    }
    return throwError(() => new ApiError('UNKNOWN', 'التقرير ده لسه مش موجود في عقد الـ API.', 404));
  }

  audit(query: ListQuery): Observable<Page<AuditEntry>> {
    let params = this.reportParams({
      merchantId: query.merchantId,
      branchId: query.branchId,
      from: query.from,
      to: query.to,
    }).set('Page', query.page).set('PageSize', query.pageSize);
    const customerId = query['customerId'];
    if (typeof customerId === 'string' && customerId.trim() && customerId !== 'all') {
      params = params.set('CustomerId', customerId.trim());
    }
    return forkJoin({
      body: this.get<unknown>('/admin/reports/audits', params),
      directory: this.dashboardDirectory({ merchantId: query.merchantId }),
      merchants: this.merchantNames(),
    }).pipe(
      map(({ body, directory, merchants }) => page(obj(one(body)['rows']) ?? one(body), (row) => audit(row, directory, merchants))),
    );
  }

  phoneIssues(query: ListQuery): Observable<Page<PhoneIssue>> {
    return this.get<unknown>('/Auth/phone-review').pipe(map((body) => clientPage(list(body).map(phoneIssue), query, (row) => `${row.phone} ${row.note.ar}`)));
  }

  myTransactions(query: ListQuery): Observable<Page<CashierTransaction>> {
    return this.operationPage('/cashier/operations', query, true);
  }

  // ───────────────────────────── plumbing ─────────────────────────────

  private reason(path: string, reasonText: string): Observable<OpResult> {
    return this.post(path, { reason: reasonText, ...this.merchantBody() }).pipe(map(() => ({})));
  }

  /** Only the Super Admin names a merchant; merchant and cashier accounts are scoped by their token. */
  private merchantBody(): { merchantId?: number } {
    if (!this.auth.isAdmin) return {};
    const merchantId = this.merchant();
    return merchantId === undefined ? {} : { merchantId };
  }

  /**
   * Cashier create and branch relink take the merchant from the form or the cashier record.
   * Admin must send that id. A merchant may send it, and it has to be the signed-in merchant.
   */
  private cashierMerchant(explicit?: string): { body: { merchantId?: number }; error?: ApiError } {
    const chosen = explicit ? num(explicit) : undefined;
    if (this.auth.isAdmin) {
      const merchantId = chosen ?? this.merchant();
      if (merchantId === undefined) {
        return { body: {}, error: new ApiError('VALIDATION', 'التاجر مطلوب.', 400) };
      }
      return { body: { merchantId } };
    }
    const own = this.auth.merchantId ? num(this.auth.merchantId) : undefined;
    if (chosen !== undefined && own !== undefined && chosen !== own) {
      return { body: {}, error: new ApiError('FORBIDDEN', 'التاجر لا يطابق السجل.', 403) };
    }
    const merchantId = chosen ?? own;
    return { body: merchantId === undefined ? {} : { merchantId } };
  }

  /** CashierDto has no merchant id. Fill it from the request scope, the merchant session, or the cashier branches. */
  private withCashierMerchants(rows: CashierAccount[], queryMerchant?: string): Observable<CashierAccount[]> {
    const hinted =
      (queryMerchant && queryMerchant !== 'all' ? queryMerchant : '') ||
      (!this.auth.isAdmin ? this.auth.merchantId || '' : this.scope.merchantId !== 'all' ? this.scope.merchantId : '');
    if (hinted) {
      return of(rows.map((row) => (row.merchantId ? row : { ...row, merchantId: hinted })));
    }
    if (!rows.some((row) => !row.merchantId && row.branches.length)) {
      return of(rows);
    }
    return this.get<unknown>('/Merchants').pipe(
      switchMap((merchants) =>
        this.branchesOfMerchants(list(merchants).map((row) => id(row))).pipe(
          map((branches) => {
            const names = new Map(list(merchants).map((row) => [id(row), loc(row, 'businessName', 'name')]));
            return rows.map((row) => {
              if (row.merchantId) return row;
              const hit = branches.find((branch) => row.branches.some((item) => item.id === id(branch)));
              const merchantId = hit ? id(hit, 'merchantId', 'merchantProfileId') : '';
              const merchant = names.get(merchantId);
              return merchantId ? { ...row, merchantId, merchant: merchant ?? row.merchant } : row;
            });
          }),
        ),
      ),
      catchError(() => of(rows)),
    );
  }

  /** Both cashier operation lists accept operationTypes, including both redemption kinds. */
  private operationPage(path: string, query: ListQuery, _serverFiltersType: boolean): Observable<Page<CashierTransaction>> {
    let params = this.operationParams({ ...query, type: undefined });
    const types = operationTypesParam(query['type']);
    if (types) params = params.set('operationTypes', types);
    return this.getPage(path, params).pipe(
      map((result) => toPage(result, list(result.body).map(transaction), query.page, query.pageSize)),
      switchMap((page) => this.completeTransactions(page)),
    );
  }

  /** Cashier operations name the subscription, not the plan. Fill the plan, and a missing redemption benefit, from the subscription details. */
  private completeTransactions(page: Page<CashierTransaction>): Observable<Page<CashierTransaction>> {
    const ids = [...new Set(page.items.map((row) => row.subscriptionId).filter((value): value is string => !!value))];
    if (!ids.length) return of(page);
    return forkJoin(
      ids.map((subscriptionId) =>
        this.get<unknown>(`/user-subscriptions/${subscriptionId}/details`, this.merchantParams()).pipe(
          map((body) => ({ subscriptionId, row: one(body) })),
          catchError(() => of({ subscriptionId, row: null as Rec | null })),
        ),
      ),
    ).pipe(
      map((rows) => {
        const details = new Map(rows.filter((item) => item.row).map((item) => [item.subscriptionId, item.row!]));
        return {
          ...page,
          items: page.items.map((item) => {
            const row = item.subscriptionId ? details.get(item.subscriptionId) : undefined;
            if (!row) return item;
            const plan = loc(row, 'planName', 'plan');
            const redemption = item.redemptionId
              ? list(row['redemptions']).find((entry) => id(entry) === item.redemptionId)
              : undefined;
            const benefit = redemption ? loc(redemption, 'benefitName', 'benefit') : null;
            return {
              ...item,
              plan: item.plan ?? (hasLoc(plan) ? plan : null),
              benefit: item.benefit ?? (benefit && hasLoc(benefit) ? benefit : null),
              cardNumber: item.cardNumber || text(row, 'cardNumber'),
              customerName: item.customerName || text(row, 'customerName', 'userFullName', 'fullName'),
            };
          }),
        };
      }),
    );
  }

  private merchantNames(): Observable<Map<string, Loc>> {
    const source = this.auth.isAdmin
      ? this.get<unknown>('/Merchants').pipe(catchError(() => of([])))
      : this.auth.isMerchant
        ? this.get<unknown>('/Merchants/me').pipe(catchError(() => of(null)))
        : of([]);
    return source.pipe(
      map((body) => {
        const names = new Map<string, Loc>();
        const rows = body === null ? [] : Array.isArray(body) ? list(body) : [one(body as unknown)];
        rows.forEach((row) => {
          const key = id(row, 'id', 'merchantId');
          const name = loc(row, 'businessName', 'name');
          if (key && hasLoc(name)) names.set(key, name);
        });
        return names;
      }),
    );
  }

  private merchant(): number | undefined {
    const fromScope = this.scope.merchantId !== 'all' ? this.scope.merchantId : this.auth.merchantId;
    return fromScope ? num(fromScope) : undefined;
  }

  /**
   * Names for operations grouped only by id. Cashiers come from the cashier list, branches from the
   * merchant's own branches. A missing name stays unresolved; the id is not shown in its place.
   */
  private dashboardDirectory(scope: ScopeQuery): Observable<{ people: Map<string, string>; branches: Map<string, string> }> {
    const cashiers$ = this.isManager ? this.get<unknown>('/cashiers').pipe(catchError(() => of([]))) : of([]);
    const merchants$ = this.auth.isAdmin ? this.get<unknown>('/Merchants').pipe(catchError(() => of([]))) : of([]);
    return forkJoin({ cashiers: cashiers$, merchants: merchants$ }).pipe(
      switchMap(({ cashiers, merchants }) => {
        const merchantIds = this.auth.isAdmin
          ? scope.merchantId && scope.merchantId !== 'all'
            ? [scope.merchantId]
            : list(merchants).map((row) => id(row))
          : [];
        const branches$ = this.auth.isMerchant
          ? this.get<unknown>('/Branches/me').pipe(catchError(() => of([])))
          : this.branchesOfMerchants(merchantIds).pipe(catchError(() => of([])));
        return branches$.pipe(
          map((branches) => ({
            people: cashierNames(list(cashiers)),
            branches: branchNames(list(branches)),
          })),
        );
      }),
    );
  }

  /** Dashboard accepts only merchantId and expiringWithinDays. Dates and branch are rejected. */
  private dashboardParams(scope: ScopeQuery): HttpParams {
    let params = new HttpParams();
    if (this.auth.isAdmin && scope.merchantId && scope.merchantId !== 'all') {
      const merchantId = num(scope.merchantId);
      if (merchantId !== undefined) params = params.set('merchantId', merchantId);
    }
    return params;
  }

  /** Report filters use the names published on `GET /api/admin/reports/*`. Unsupported keys are omitted. */
  private reportQuery(query: ListQuery, type: ReportType): HttpParams {
    const allow = REPORT_FILTERS[type] ?? {};
    let params = new HttpParams();
    if (this.auth.isAdmin && query.merchantId && query.merchantId !== 'all') {
      const merchantId = num(query.merchantId);
      if (merchantId !== undefined) params = params.set('MerchantId', merchantId);
    }
    if (allow.branch && query.branchId && query.branchId !== 'all') {
      const branchId = num(query.branchId);
      if (branchId !== undefined) params = params.set('BranchId', branchId);
    }
    if (allow.dates) {
      if (query.from) params = params.set('DateFrom', `${query.from}T00:00:00`);
      if (query.to) params = params.set('DateTo', `${query.to}T23:59:59`);
    }
    if (allow.paging) {
      params = params.set('Page', query.page).set('PageSize', query.pageSize);
    }
    if (allow.plan) params = setPositive(params, 'SubscriptionPlanId', query['planId']);
    if (allow.cashier) params = setPositive(params, 'CashierId', query['cashierId']);
    if (allow.batch) params = setPositive(params, 'BatchId', query['batchId']);
    if (allow.cardStatus) params = setPositive(params, 'CardStatus', query['cardStatus']);
    if (allow.status) params = setPositive(params, 'SubscriptionStatus', query['subscriptionStatus']);
    if (allow.benefitType) params = setPositive(params, 'BenefitType', query['benefitType']);
    if (allow.usageLimitType) params = setPositive(params, 'UsageLimitType', query['usageLimitType']);
    if (allow.offer) params = setPositive(params, 'OfferId', query['offerId']);
    if (allow.offerVersion) params = setPositive(params, 'OfferVersionId', query['offerVersionId']);
    if (allow.sourcePlanBenefit) params = setPositive(params, 'SourcePlanBenefitId', query['sourcePlanBenefitId']);
    if (allow.periodBenefit) params = setPositive(params, 'PeriodBenefitId', query['periodBenefitId']);
    if (allow.category) params = setPositive(params, 'CategoryId', query['categoryId']);
    if (allow.expiring) params = setPositive(params, 'ExpiringWithinDays', query['expiringWithinDays']);
    if (allow.cancelled && (query['cancelled'] === 'true' || query['cancelled'] === 'false')) {
      params = params.set('IsCancelled', String(query['cancelled']));
    }
    if (allow.sourceType && typeof query['sourceType'] === 'string' && query['sourceType'] && query['sourceType'] !== 'all') {
      params = params.set('SourceType', query['sourceType']);
    }
    const customerId = query['customerId'];
    if (allow.customer && typeof customerId === 'string' && customerId.trim()) {
      params = params.set('CustomerId', customerId.trim());
    }
    const sort = typeof query['sort'] === 'string' ? query['sort'] : '';
    const allowed = REPORT_SORTS[type];
    if (allow.paging && sort && allowed?.includes(sort)) {
      params = params.set('Sort', sort);
      if (query['sortDirection'] === 'asc' || query['sortDirection'] === 'desc') {
        params = params.set('SortDirection', query['sortDirection']);
      }
    }
    return params;
  }

  private reportParams(scope: ScopeQuery): HttpParams {
    let params = new HttpParams();
    if (this.auth.isAdmin && scope.merchantId && scope.merchantId !== 'all') {
      const merchantId = num(scope.merchantId);
      if (merchantId !== undefined) params = params.set('MerchantId', merchantId);
    }
    if (scope.branchId && scope.branchId !== 'all') {
      const branchId = num(scope.branchId);
      if (branchId !== undefined) params = params.set('BranchId', branchId);
    }
    if (scope.from) params = params.set('DateFrom', `${scope.from}T00:00:00`);
    if (scope.to) params = params.set('DateTo', `${scope.to}T23:59:59`);
    return params;
  }

  private adminListParams(query: ListQuery, maxPageSize: number): HttpParams {
    let params = this.merchantParams(query.merchantId);
    params = params.set('page', query.page).set('pageSize', Math.min(query.pageSize, maxPageSize));
    const customerId = query['customerId'];
    if (typeof customerId === 'string' && customerId.trim()) params = params.set('customerId', customerId.trim());
    return params;
  }

  private merchantParams(explicit?: string): HttpParams {
    if (!this.auth.isAdmin) return new HttpParams();
    const merchantId = explicit && explicit !== 'all' ? num(explicit) : this.merchant();
    return merchantId === undefined ? new HttpParams() : new HttpParams().set('merchantId', merchantId);
  }

  /**
   * The operations list compares `CreatedAt` with a clock time. A date alone is midnight, so the
   * selected end day was dropped. The end of that day is included, matching the merchant report.
   */
  private operationParams(query: Partial<ListQuery>): HttpParams {
    let params = this.pageParams(query);
    if (query.from) params = params.set('from', `${query.from}T00:00:00`);
    if (query.to) params = params.set('to', `${query.to}T23:59:59`);
    return params;
  }

  private pageParams(query: Partial<ListQuery>): HttpParams {
    let params = this.merchantParams(query.merchantId);
    if (query.page) params = params.set('page', query.page);
    if (query.pageSize) params = params.set('pageSize', query.pageSize);
    if (query.from) params = params.set('from', query.from);
    if (query.to) params = params.set('to', query.to);
    if (query.branchId && query.branchId !== 'all') params = params.set('branchId', query.branchId);
    return params;
  }

  private getPage(path: string, params?: HttpParams): Observable<ListResponse> {
    return this.http.get(`${environment.apiUrl}${path}`, { params, observe: 'response' }).pipe(
      map((response) => ({
        body: response.body,
        total: headerInt(response.headers, 'X-Total-Count'),
        page: headerInt(response.headers, 'X-Page'),
        pageSize: headerInt(response.headers, 'X-Page-Size'),
      })),
      catchError((error) => throwError(() => asError(error))),
    );
  }

  private collectAll<T>(path: string, params: HttpParams, mapRow: (row: Rec) => T, pageSize: number): Observable<T[]> {
    const load = (pageNo: number, carried: T[]): Observable<T[]> =>
      this.getPage(path, params.set('page', pageNo).set('pageSize', pageSize)).pipe(
        switchMap((result) => {
          const page = toPage(result, list(result.body).map(mapRow), pageNo, pageSize);
          const next = carried.concat(page.items);
          if (!page.items.length || next.length >= page.total) return of(next);
          return load(pageNo + 1, next);
        }),
      );
    return load(1, []);
  }

  private exportFile(path: string, format: string, fallbackName: string): Observable<BatchExport> {
    const safe = ['pdf', 'png', 'zip', 'csv', 'xlsx'].includes(format) ? format : 'csv';
    return this.http.get(`${environment.apiUrl}${path}`, { params: { format: safe }, responseType: 'blob', observe: 'response' }).pipe(
      map((response) => {
        const blob = response.body ?? new Blob();
        const named = /filename=\"?([^\";]+)\"?/i.exec(response.headers.get('content-disposition') ?? '');
        return { fileName: named?.[1] || `${fallbackName}.${safe}`, content: '', rows: 0, blob };
      }),
      catchError((error: unknown) => {
        if (error instanceof HttpErrorResponse && error.error instanceof Blob) {
          return from((error.error as Blob).text()).pipe(
            switchMap((raw) => {
              let parsed: unknown = raw;
              try {
                parsed = JSON.parse(raw);
              } catch {
                parsed = raw;
              }
              return throwError(() => asError(new HttpErrorResponse({ error: parsed, status: error.status, statusText: error.statusText, url: error.url ?? undefined })));
            }),
          );
        }
        return throwError(() => asError(error));
      }),
    );
  }

  private get<T>(path: string, params?: HttpParams): Observable<T> {
    return this.http.get<T>(`${environment.apiUrl}${path}`, { params }).pipe(catchError((error) => throwError(() => asError(error))));
  }

  private post(path: string, body: unknown): Observable<unknown> {
    return this.http.post(`${environment.apiUrl}${path}`, body, { headers: idempotencyHeaders(body) }).pipe(catchError((error) => throwError(() => asError(error))));
  }

  private put(path: string, body: unknown): Observable<unknown> {
    return this.http.put(`${environment.apiUrl}${path}`, body, { headers: idempotencyHeaders(body) }).pipe(catchError((error) => throwError(() => asError(error))));
  }

  /** Register a merchant, or resume an unfinished merchant account that already owns this email. */
  private merchantSignupToken(input: MerchantCreateInput): Observable<string> {
    return this.http
      .post<unknown>(`${environment.apiUrl}/Auth/register`, {
        fullName: input.fullName,
        email: input.email,
        password: input.password,
        phoneNumber: input.phoneNumber,
        role: 'Merchant',
      })
      .pipe(
        catchError((error) => {
          const err = asError(error);
          if (!/already registered/i.test(err.message)) return throwError(() => err);
          return this.resumeMerchantSignup(input);
        }),
        switchMap((payload) => {
          const token = typeof payload === 'string' ? payload : extractToken(payload);
          if (token) return of(token);
          return this.loginMerchant(input.email, input.password);
        }),
      );
  }

  private resumeMerchantSignup(input: MerchantCreateInput): Observable<string> {
    return this.loginMerchant(input.email, input.password).pipe(
      catchError(() => throwError(() => new ApiError('CONFLICT', 'هذا البريد مسجّل بالفعل. استخدم بريدًا آخر، أو أعد المحاولة بنفس كلمة مرور الحساب إن كان إنشاء التاجر لم يكتمل.', 409))),
      switchMap((token) => {
        if (roleFromAuth({}, decodeJwt(token)) !== 'merchant') {
          return throwError(() => new ApiError('CONFLICT', 'هذا البريد مسجّل لحساب آخر. استخدم بريدًا غير مستخدم.', 409));
        }
        const headers = new HttpHeaders({ Authorization: `Bearer ${token}` });
        return this.http.get<unknown>(`${environment.apiUrl}/Merchants/me`, { headers }).pipe(
          switchMap(() => throwError(() => new ApiError('CONFLICT', 'هذا البريد مرتبط بتاجر مكتمل بالفعل.', 409))),
          catchError((error) => {
            const err = asError(error);
            if (err.code === 'NOT_FOUND' || /complete your business profile/i.test(err.message)) return of(token);
            return throwError(() => err);
          }),
        );
      }),
    );
  }

  private loginMerchant(email: string, password: string): Observable<string> {
    return this.http.post<unknown>(`${environment.apiUrl}/Auth/login`, { emailOrPhone: email, password }).pipe(
      catchError((error) => throwError(() => asError(error))),
      map((login) => extractToken(login) || ''),
    );
  }

  private upload(path: string, file: File): Observable<unknown> {
    const body = new FormData();
    body.append('file', file);
    return this.http.post(`${environment.apiUrl}${path}`, body).pipe(catchError((error) => throwError(() => asError(error))));
  }

  private remove(path: string): Observable<unknown> {
    return this.http.delete(`${environment.apiUrl}${path}`).pipe(catchError((error) => throwError(() => asError(error))));
  }

  private syncPlanImages(planId: string, input: PlanInput): Observable<unknown> {
    const cover = input.coverFile
      ? this.upload(`/subscription-plans/${planId}/cover-image`, input.coverFile)
      : input.clearCover
        ? this.remove(`/subscription-plans/${planId}/cover-image`)
        : of(null);
    return cover.pipe(
      switchMap(() => this.get<unknown>(`/subscription-plans/${planId}/benefits`)),
      switchMap((body) => {
        const saved = list(body).map(planBenefit);
        const calls = input.benefits
          .map((item) => {
            const row = item.id
              ? saved.find((benefit) => benefit.id === item.id)
              : saved.find((benefit) => benefit.sortOrder === item.sortOrder && benefit.name.ar === item.name.ar && benefit.name.en === item.name.en);
            if (!row) return null;
            if (item.imageFile) return this.upload(`/subscription-plans/${planId}/benefits/${row.id}/image`, item.imageFile);
            if (item.clearImageUrl) return this.remove(`/subscription-plans/${planId}/benefits/${row.id}/image`);
            return null;
          })
          .filter((call): call is Observable<unknown> => !!call);
        return calls.length ? forkJoin(calls) : of(null);
      }),
    );
  }

  private syncOfferImage(offerId: string, input: OfferInput): Observable<unknown> {
    if (!offerId) return of(null);
    if (input.imageFile) return this.upload(`/subscription-offers/${offerId}/image`, input.imageFile);
    if (input.clearImageUrl) return this.remove(`/subscription-offers/${offerId}/image`);
    return of(null);
  }

  private syncCategoryImage(categoryId: string, input: SubscriptionCategoryInput): Observable<unknown> {
    if (!categoryId) return of(null);
    if (input.imageFile) return this.upload(`/subscription-categories/${categoryId}/image`, input.imageFile);
    if (input.clearImageUrl) return this.remove(`/subscription-categories/${categoryId}/image`);
    return of(null);
  }

  private syncMerchantLogo(merchantId: string | null, file: File | null | undefined, clear: boolean): Observable<unknown> {
    const path = merchantId ? `/merchants/${merchantId}/logo` : '/merchants/logo';
    if (file) return this.upload(path, file);
    if (clear) return this.remove(path);
    return of(null);
  }
}

// ───────────────────────────── tolerant readers ─────────────────────────────

function idempotencyHeaders(body: unknown): HttpHeaders {
  const key = body && typeof body === 'object' ? (body as Rec)['idempotencyKey'] : undefined;
  return typeof key === 'string' && key.trim() ? new HttpHeaders({ 'Idempotency-Key': key.trim() }) : new HttpHeaders();
}

function statusMessage(status: number): string {
  if (status === 401) return 'انتهت الجلسة. سجّل الدخول مرة أخرى.';
  if (status === 403) return 'ليس لديك صلاحية لهذا الإجراء.';
  if (status === 404) return 'المسار غير موجود.';
  if (status === 409) return 'تعارض في البيانات. حدّث الصفحة وحاول مرة أخرى.';
  if (status === 400 || status === 422) return 'البيانات غير مقبولة.';
  if (status === 0 || status === 502 || status === 503 || status === 504) return 'الخادم غير متاح حاليًا. حاول مرة أخرى بعد قليل.';
  return 'تعذر إكمال الطلب.';
}

function problemMessage(body: Rec): string {
  const errors = body['errors'] ?? body['Errors'];
  if (Array.isArray(errors)) {
    const lines = errors.filter((item): item is string => typeof item === 'string' && !!item.trim()).map((item) => item.trim());
    if (lines.length) return lines.join(' ');
  }
  if (errors && typeof errors === 'object' && !Array.isArray(errors)) {
    const lines: string[] = [];
    for (const value of Object.values(errors as Record<string, unknown>)) {
      const items = Array.isArray(value) ? value : [value];
      for (const item of items) {
        if (typeof item === 'string' && item.trim()) lines.push(item.trim());
      }
    }
    if (lines.length) return lines.join(' ');
  }
  return text(body, 'message', 'detail', 'title');
}

function localizeBackend(message: string): string {
  const textValue = message.trim();
  if (textValue === 'Complete your business profile first.') return 'أكمل ملف النشاط أولًا.';
  if (textValue === 'Maximum 20 branches allowed.') return 'الحد الأقصى 20 فرعًا للتاجر.';
  return message;
}

function asError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (!(error instanceof HttpErrorResponse)) return new ApiError('NETWORK', 'تعذر الاتصال بالخادم.', 0);
  const body = error.error;
  const rawMessage =
    (body && typeof body === 'object' && (problemMessage(body as Rec) || '')) ||
    (typeof body === 'string' && !body.trim().startsWith('<') ? body : '') ||
    '';
  const message = localizeBackend(rawMessage || statusMessage(error.status));
  const reasonName = body && typeof body === 'object' ? text(body as Rec, 'reasonName', 'code', 'errorCode').toLowerCase() : '';
  const named: ApiErrorCode | null = reasonName.includes('limit')
    ? 'LIMIT_REACHED'
    : reasonName.includes('benefit')
      ? 'BENEFIT_UNAVAILABLE'
      : reasonName.includes('branch')
        ? 'BRANCH_REQUIRED'
        : null;
  const code: ApiErrorCode =
    named ??
    (error.status === 401
      ? 'UNAUTHORIZED'
      : error.status === 403
        ? 'FORBIDDEN'
        : error.status === 404
          ? 'NOT_FOUND'
          : error.status === 409
            ? 'CONFLICT'
            : error.status === 400 || error.status === 422
              ? 'VALIDATION'
              : error.status === 0 || error.status === 502 || error.status === 503 || error.status === 504
                ? 'NETWORK'
                : 'UNKNOWN');
  return new ApiError(code, message, error.status);
}

function one(body: unknown): Rec {
  if (Array.isArray(body)) return obj(body[0]) ?? {};
  const row = obj(body);
  if (!row) return {};
  for (const key of ['data', 'result', 'value', 'item']) {
    const inner = obj(row[key]);
    if (inner) return inner;
  }
  return row;
}

function reportItems(body: unknown): Rec[] {
  const row = obj(body);
  if (!row) return [];
  const nested = obj(row['rows']) ?? obj(row['Rows']);
  if (nested) return list(nested);
  return [];
}

function reportPage(body: unknown, key = 'rows'): { items: Rec[]; total: number | null; page: number; pageSize: number | null } {
  const row = obj(body);
  const nested = row ? obj(row[key]) : null;
  if (!nested) return { items: [], total: null, page: 1, pageSize: null };
  const items = list(nested);
  return {
    items,
    total: numberOrNull(nested, 'total', 'totalCount'),
    page: numberOrNull(nested, 'page') ?? 1,
    pageSize: numberOrNull(nested, 'pageSize'),
  };
}

function groupOps(body: Rec, key: string, directory: NameDirectory): { name: string; activations: number | null; renewals: number | null; redemptions: number | null }[] {
  const rows = Array.isArray(body[key]) ? (body[key] as unknown[]) : [];
  return rows.map((item) => {
    const row = obj(item) ?? {};
    const branchName = text(row, 'branchNameAr') || text(row, 'branchNameEn') || directory.branches.get(id(row, 'branchId')) || '';
    const label = key === 'byCashier'
      ? namedPerson(text(row, 'cashierName', 'fullName'), directory.people, text(row, 'cashierUserId'))
      : row['unspecifiedBranch'] === true ? '—' : branchName || '—';
    return {
      name: label,
      activations: numberOrNull(row, 'cardActivations'),
      renewals: numberOrNull(row, 'renewals'),
      redemptions: numberOrNull(row, 'redemptions'),
    };
  });
}

interface NameDirectory {
  people: Map<string, string>;
  branches: Map<string, string>;
}

function cashierNames(rows: Rec[]): Map<string, string> {
  const names = new Map<string, string>();
  rows.forEach((row) => {
    const name = text(row, 'fullName', 'name');
    if (!name) return;
    const userId = text(row, 'userId');
    const profileId = id(row, 'id', 'cashierId');
    if (userId) names.set(userId, name);
    if (profileId) names.set(profileId, name);
  });
  return names;
}

function branchNames(rows: Rec[]): Map<string, string> {
  const names = new Map<string, string>();
  rows.forEach((row) => {
    const name = text(row, 'branchNameAr', 'nameAr', 'branchName') || text(row, 'branchNameEn', 'nameEn');
    const key = id(row, 'id', 'branchId');
    if (key && name) names.set(key, name);
  });
  return names;
}

function namedPerson(explicit: string, people: Map<string, string>, userId: string): string {
  if (explicit && !/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(explicit)) return explicit;
  return (userId && people.get(userId)) || '—';
}

function namedLoc(ar: string, en: string, branches: Map<string, string>, branchId: string): Loc {
  if (ar || en) return { ar: ar || en, en: en || ar };
  const name = branchId ? branches.get(branchId) ?? '' : '';
  return name ? { ar: name, en: name } : { ar: '', en: '' };
}

/** One bar per period-benefit or offer id. Rows that share a name stay separate. */
function usageBars(body: unknown, branches: Map<string, string>): { name: Loc; type: null; count: number | null }[] {
  const benefits = reportPage(body, 'rows').items;
  const offers = reportPage(body, 'offerRows').items;
  const benefitNames = benefits.map((row) => text(row, 'nameAr') || text(row, 'nameEn'));
  const repeated = new Set(benefitNames.filter((name, index) => name && benefitNames.indexOf(name) !== index));
  const benefitBars = benefits.map((row) => {
    const name = loc(row, 'name');
    const key = text(row, 'nameAr') || text(row, 'nameEn');
    const mark = [id(row, 'periodBenefitId') ? `#${id(row, 'periodBenefitId')}` : '', branches.get(id(row, 'branchId')) ?? ''].filter(Boolean).join(' · ');
    const label = repeated.has(key) && mark ? { ar: `${name.ar || name.en} · ${mark}`, en: `${name.en || name.ar} · ${mark}` } : name;
    return { name: label, type: null, count: numberOrNull(row, 'activeRedemptions') };
  });
  const offerBars = offers.map((row) => {
    const name = loc(row, 'name');
    const mark = id(row, 'offerId') ? `#${id(row, 'offerId')}` : '';
    const label = mark ? { ar: `${name.ar || name.en} · ${mark}`, en: `${name.en || name.ar} · ${mark}` } : name;
    return { name: label, type: null, count: numberOrNull(row, 'activeRedemptions') };
  });
  return [...benefitBars, ...offerBars];
}

function redemptionBenefit(row: Rec): Loc | null {
  const benefitId = id(row, 'periodBenefitId');
  const offerId = id(row, 'offerId');
  const benefit = loc(row, 'benefitName');
  const offer = loc(row, 'offerName');
  if (offerId && offerId !== '0' && hasLoc(offer)) return offer;
  if (benefitId && benefitId !== '0' && hasLoc(benefit)) return benefit;
  if (hasLoc(benefit)) return benefit;
  if (hasLoc(offer)) return offer;
  return null;
}

function paymentKind(value: string): TransactionType {
  const name = value.toLowerCase();
  if (name.includes('renew')) return 'renewal';
  if (name.includes('confirm')) return 'paymentConfirmation';
  return 'activation';
}

function idList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => (typeof item === 'number' || typeof item === 'string' ? String(item).trim() : id(obj(item) ?? {}, 'id', 'branchId')))
    .filter((item) => item && item !== '0');
}

function list(body: unknown): Rec[] {
  if (Array.isArray(body)) return body.map((row) => obj(row) ?? {});
  const row = obj(body);
  if (!row) return [];
  for (const key of ['items', 'data', 'results', 'value', 'records']) {
    if (Array.isArray(row[key])) return (row[key] as unknown[]).map((item) => obj(item) ?? {});
    const inner = obj(row[key]);
    if (inner) {
      for (const nested of ['items', 'results', 'records']) {
        if (Array.isArray(inner[nested])) return (inner[nested] as unknown[]).map((item) => obj(item) ?? {});
      }
    }
  }
  return Object.keys(row).length ? [row] : [];
}

function page<T>(body: unknown, mapRow: (row: Rec) => T): Page<T> {
  const row = obj(body);
  const items = list(body).map(mapRow);
  const total = row ? numberOrNull(row, 'totalCount', 'total', 'count') : null;
  return { items, total: total ?? items.length };
}

function matchesScope(row: Rec, query: ListQuery, dateKeys: string[]): boolean {
  if (query.branchId && query.branchId !== 'all' && id(row, 'branchId') !== query.branchId) return false;
  if (!query.from && !query.to) return true;
  const day = text(row, ...dateKeys).slice(0, 10);
  if (!day) return false;
  if (query.from && day < query.from.slice(0, 10)) return false;
  if (query.to && day > query.to.slice(0, 10)) return false;
  return true;
}

function clientPage<T>(items: T[], query: ListQuery, textOf: (item: T) => string): Page<T> {
  const term = (query.search ?? '').trim().toLowerCase();
  const filtered = term ? items.filter((item) => textOf(item).toLowerCase().includes(term)) : items;
  const start = Math.max(0, (query.page - 1) * query.pageSize);
  return { items: filtered.slice(start, start + query.pageSize), total: filtered.length };
}

function obj(value: unknown): Rec | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Rec) : null;
}

function text(row: Rec, ...keys: string[]): string {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === 'string' && value.trim()) return value;
    if (typeof value === 'number') return String(value);
  }
  return '';
}

function number(row: Rec, ...keys: string[]): number {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === 'number') return value;
    if (typeof value === 'string' && value.trim() && !Number.isNaN(Number(value))) return Number(value);
  }
  return 0;
}

/** Null when none of the keys holds a number (never turns "missing" into zero). */
function numberOrNull(row: Rec, ...keys: string[]): number | null {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === 'number') return value;
    if (typeof value === 'string' && value.trim() && !Number.isNaN(Number(value))) return Number(value);
  }
  return null;
}

function bool(row: Rec, key: string, alt: string, fallback: boolean): boolean {
  const value = row[key] ?? row[alt];
  return typeof value === 'boolean' ? value : fallback;
}

function id(row: Rec, ...keys: string[]): string {
  return text(row, ...(keys.length ? keys : ['id']));
}

function num(value: string): number | undefined {
  if (value === '' || value === null || value === undefined) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function digits(value: string): string {
  return value.replace(/\D/g, '');
}

function loc(row: Rec, ...keys: string[]): Loc {
  const names = keys.length ? keys : ['name'];
  const value = names.map((name) => row[name]).find((item) => item !== undefined && item !== null);
  const nested = obj(value);
  if (nested) return { ar: text(nested, 'ar', 'nameAr') || text(nested, 'en', 'nameEn'), en: text(nested, 'en', 'nameEn') || text(nested, 'ar', 'nameAr') };
  const ar = text(row, ...names.flatMap((name) => [`${name}Ar`, name])) || (typeof value === 'string' ? value : '');
  const en = text(row, ...names.map((name) => `${name}En`)) || ar;
  return { ar, en };
}

function hasLoc(value: Loc | null | undefined): boolean {
  return !!(value && (value.ar.trim() || value.en.trim()));
}

function merchantName(row: Rec, merchantRow: Rec): Loc {
  const flat = loc(row, 'merchantName', 'merchantBusinessName', 'businessName');
  return hasLoc(flat) ? flat : loc(merchantRow, 'businessName', 'merchantName', 'name');
}

/** The cashier's assigned branches: a list of branch rows (or join rows holding `branch`), or bare ids. */
function assignedBranches(row: Rec, jwt: Rec): { id: string; name: Loc }[] {
  const rows = list(row['branches'] ?? row['assignedBranches'] ?? row['cashierBranches'] ?? []);
  if (rows.length) {
    return rows
      .map((item) => {
        const inner = obj(item['branch']) ?? item;
        const name = loc(inner, 'branchName', 'name');
        return { id: id(item, 'branchId') || id(inner, 'id', 'branchId'), name: hasLoc(name) ? name : loc(item, 'branchName') };
      })
      .filter((branch) => !!branch.id);
  }
  const ids = [row['branchIds'], row['branchId'], jwt['branchIds'], jwt['branchId'], jwt['BranchId']]
    .flatMap((value) => (Array.isArray(value) ? value : value === undefined || value === null || value === '' ? [] : String(value).split(',')))
    .map((value) => String(value).trim())
    .filter((value) => value && value !== '0');
  const unique = [...new Set(ids)];
  const single = unique.length === 1 ? loc(row, 'branchName') : { ar: '', en: '' };
  return unique.map((branchId) => ({ id: branchId, name: single }));
}

function offerVersionFrom(identifier: string): string | null {
  const match = /^offer:\d+:v(\d+)$/i.exec(identifier.trim());
  return match ? match[1] : null;
}

function codedName(row: Rec, codes: Record<number, string>, nameKeys: string[], numberKeys: string[], fallback: string): string {
  for (const key of nameKeys) {
    const raw = row[key];
    if (typeof raw === 'string' && raw.trim() && Number.isNaN(Number(raw))) {
      const clean = raw.replace(/[\s_-]+/g, '');
      return clean.charAt(0).toLowerCase() + clean.slice(1);
    }
  }
  for (const key of numberKeys) {
    const raw = row[key];
    const code = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() ? Number(raw) : NaN;
    if (Number.isInteger(code) && codes[code]) return codes[code];
  }
  return status(row, fallback, ...nameKeys, ...numberKeys);
}

function subscriptionStatusName(row: Rec): string {
  return codedName(row, SUBSCRIPTION_STATUS_CODE, ['subscriptionStatusName', 'statusName'], ['subscriptionStatus', 'status'], '');
}

function subscriptionStatusOf(row: Rec): SubscriptionRow['status'] {
  const name = subscriptionStatusName(row) || 'active';
  const agreement = text(row, 'agreementStatusName').replace(/[\s_-]+/g, '').toLowerCase();
  const agreementCode = numberOrNull(row, 'agreementStatus');
  if (name === 'active' && (agreement === 'suspended' || agreementCode === 2)) return 'suspended';
  return name as SubscriptionRow['status'];
}

function cardStatusName(row: Rec): string {
  return codedName(row, CARD_STATUS_CODE, ['cardStatusName', 'statusName'], ['cardStatus', 'status'], 'unassigned');
}

/** Card status only when the payload actually carries one. A missing card is not Unassigned. */
function explicitCardStatus(row: Rec): CardStatus | null {
  const name = text(row, 'cardStatusName');
  if (name) {
    const normalized = name.replace(/[\s_-]+/g, '');
    const label = normalized.charAt(0).toLowerCase() + normalized.slice(1);
    return (Object.values(CARD_STATUS_CODE) as string[]).includes(label) ? (label as CardStatus) : null;
  }
  const code = numberOrNull(row, 'cardStatus');
  return code !== null && CARD_STATUS_CODE[code] ? (CARD_STATUS_CODE[code] as CardStatus) : null;
}

function customerPeriods(row: Rec): PaidPeriod[] {
  const current = obj(row['currentPeriod']);
  const future = list(row['futurePaidPeriods']);
  return [...(current ? [current] : []), ...future].map((item) => ({
    id: id(item, 'subscriptionId', 'id'),
    kind: current && item === current ? 'current' : 'future',
    startDate: text(item, 'startDate'),
    endDate: text(item, 'endDate'),
    amount: numberOrNull(item, 'paidPrice', 'recordedPrice', 'amount'),
  }));
}

function status(row: Rec, fallback: string, ...keys: string[]): string {
  const raw = text(row, ...(keys.length ? keys : ['statusName', 'status', 'state'])) || fallback;
  const clean = raw.replace(/[\s_-]+/g, '');
  return clean.length && Number.isNaN(Number(clean)) ? clean.charAt(0).toLowerCase() + clean.slice(1) : fallback;
}

/** Reads an enum by name (`xName`, string) first, then by number (1-based, 0 accepted as the first value). */
function enumValue<T extends string>(row: Rec, keys: string[], values: readonly T[], codes: Record<T, number>, fallback: T): T {
  for (const key of keys.flatMap((name) => [`${name}Name`, name])) {
    const raw = row[key];
    if (typeof raw === 'string' && raw.trim() && Number.isNaN(Number(raw))) {
      const wanted = raw.replace(/[\s_-]+/g, '').toLowerCase();
      const found = values.find((value) => value.toLowerCase() === wanted || wanted.startsWith(value.toLowerCase().replace(/discount|quantity/, '')));
      if (found) return found;
    }
    const code = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() ? Number(raw) : NaN;
    if (Number.isInteger(code)) {
      const found = values.find((value) => codes[value] === code) ?? (code === 0 ? values[0] : undefined);
      if (found) return found;
    }
  }
  return fallback;
}

function benefitType(row: Rec): BenefitType {
  return enumValue(row, ['benefitType', 'type'], BENEFIT_TYPES, BENEFIT_TYPE_CODE, 'freeQuantity');
}

function limitType(row: Rec): UsageLimitType {
  return enumValue(row, ['usageLimitType', 'limitType'], USAGE_LIMIT_TYPES, USAGE_LIMIT_CODE, 'unlimited');
}

/** A missing limit type stays unknown. Unlimited is used only when the payload says so. */
function knownLimitType(row: Rec): UsageLimitType | null {
  if (row['isUnlimited'] === true) return 'unlimited';
  const present = ['usageLimitTypeName', 'usageLimitType', 'limitTypeName', 'limitType'].some((key) => {
    const value = row[key];
    return value !== undefined && value !== null && value !== '';
  });
  return present ? limitType(row) : null;
}

function hasBenefits(row: Rec): boolean {
  return Array.isArray(row['benefits']) || Array.isArray(row['planBenefits']) || Array.isArray(row['subscriptionPlanBenefits']);
}

function sortBenefits<T extends { sortOrder: number }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => a.sortOrder - b.sortOrder);
}

function reportColumn(key: string, ar: string, en: string, kind: ReportResult['columns'][number]['kind']) {
  return { key, label: { ar, en }, kind };
}

function setPositive(params: HttpParams, key: string, value: unknown): HttpParams {
  if (typeof value !== 'string' || !value || value === 'all') return params;
  const parsed = num(value);
  return parsed === undefined ? params : params.set(key, parsed);
}

function shown(value: number | null): number | string {
  return value === null ? '—' : value;
}

function pairLoc(ar: string, en: string): Loc | string {
  if (!ar && !en) return '';
  return { ar: ar || en, en: en || ar };
}

function sourceLoc(value: string): Loc {
  const labels: Record<string, Loc> = {
    Guaranteed: { ar: 'ميزة مضمونة', en: 'Guaranteed benefit' },
    DynamicOffer: { ar: 'عرض ديناميكي', en: 'Dynamic offer' },
    Legacy: { ar: 'سجل قديم غير منسوب', en: 'Legacy unassigned record' },
  };
  if (!value) return { ar: '—', en: '—' };
  return labels[value] ?? { ar: value, en: value };
}

function yesNo(value: unknown): Loc {
  if (value === true) return { ar: 'نعم', en: 'Yes' };
  if (value === false) return { ar: 'لا', en: 'No' };
  return { ar: '—', en: '—' };
}

function pageMeta(paged: { page: number; pageSize: number | null; total: number | null }): Pick<ReportResult, 'page' | 'pageSize' | 'total'> {
  return {
    page: paged.page,
    pageSize: paged.pageSize ?? undefined,
    total: paged.total,
  };
}

function recordedPaymentsReport(row: Rec): ReportResult {
  const paged = reportPage(row);
  return {
    noteKey: 'reports.note.payments',
    note: text(row, 'amountSource') || undefined,
    columns: [
      reportColumn('paymentId', 'رقم الدفعة', 'Payment id', 'text'),
      reportColumn('at', 'تاريخ الدفع', 'Payment date', 'date'),
      reportColumn('operation', 'نوع العملية', 'Operation type', 'text'),
      reportColumn('kind', 'نوع الدفعة', 'Payment kind', 'loc'),
      reportColumn('customer', 'العميل', 'Customer', 'text'),
      reportColumn('merchant', 'التاجر', 'Merchant', 'loc'),
      reportColumn('plan', 'اسم الباقة التاريخي', 'Historical plan name', 'loc'),
      reportColumn('currentPlan', 'اسم الباقة الحالي', 'Current plan name', 'loc'),
      reportColumn('branch', 'الفرع', 'Branch', 'loc'),
      reportColumn('by', 'سجّلها', 'Recorded by', 'text'),
      reportColumn('card', 'مرجع الكارت التاريخي', 'Historical card reference', 'text'),
      reportColumn('amount', 'المبلغ المسجل', 'Recorded amount', 'money'),
      reportColumn('status', 'حالة الدفع', 'Payment status', 'text'),
    ],
    rows: paged.items.map((item) => ({
      paymentId: id(item, 'paymentId'),
      at: text(item, 'paidAt', 'paidOn'),
      operation: text(item, 'operationType'),
      kind: paymentKindLabel(text(item, 'kind')),
      customer: text(item, 'customerName') || text(item, 'customerId'),
      merchant: pairLoc(text(item, 'merchantNameAr'), text(item, 'merchantNameEn')),
      merchantId: id(item, 'merchantId'),
      plan: pairLoc(text(item, 'planNameAr'), text(item, 'planNameEn')),
      currentPlan: pairLoc(text(item, 'currentPlanNameAr'), text(item, 'currentPlanNameEn')),
      planId: id(item, 'planId'),
      branch: pairLoc(text(item, 'branchNameAr'), text(item, 'branchNameEn')),
      branchId: id(item, 'branchId'),
      by: text(item, 'recordedByName'),
      card: text(item, 'cardNumber'),
      amount: numberOrNull(item, 'paidAmount'),
      status: text(item, 'paymentStatus'),
    })),
    summary: [
      { label: { ar: 'المبلغ المسجل', en: 'Recorded amount' }, value: shown(numberOrNull(row, 'totalRecordedAmount')), kind: 'money' },
      { label: { ar: 'عدد الدفعات المسجلة', en: 'Recorded payments' }, value: shown(numberOrNull(row, 'paymentCount')), kind: 'number' },
    ],
    ...pageMeta(paged),
  };
}

function subscriptionsReport(row: Rec): ReportResult {
  const current = obj(row['current']) ?? {};
  const activity = obj(row['activity']) ?? {};
  const renewal = obj(row['renewalRate']) ?? {};
  const expiring = obj(row['expiringSoon']) ?? {};
  const paged = reportPage(row);
  const expiringRows = reportPage(expiring, 'rows');
  const rate = numberOrNull(renewal, 'rate');
  const summary: ReportResult['summary'] = [
    { label: { ar: 'فترات نشطة', en: 'Active periods' }, value: shown(numberOrNull(current, 'activePeriods')), kind: 'number' },
    { label: { ar: 'طلبات بانتظار الدفع', en: 'Pending payment requests' }, value: shown(numberOrNull(current, 'pendingPeriods')), kind: 'number' },
    { label: { ar: 'فترات منتهية', en: 'Expired periods' }, value: shown(numberOrNull(current, 'expiredPeriods')), kind: 'number' },
    { label: { ar: 'فترات ملغاة', en: 'Cancelled periods' }, value: shown(numberOrNull(current, 'cancelledPeriods')), kind: 'number' },
    { label: { ar: 'اتفاقات موقوفة', en: 'Suspended agreements' }, value: shown(numberOrNull(current, 'suspendedAgreements')), kind: 'number' },
    { label: { ar: 'اتفاقات منتهية', en: 'Terminated agreements' }, value: shown(numberOrNull(current, 'terminatedAgreements')), kind: 'number' },
    { label: { ar: 'مشتركون فريدون', en: 'Unique subscribers' }, value: shown(numberOrNull(current, 'totalUniqueSubscribers')), kind: 'number' },
    { label: { ar: 'اشتراكات جديدة في الفترة', en: 'New subscriptions in period' }, value: shown(numberOrNull(activity, 'newSubscriptions')), kind: 'number' },
    { label: { ar: 'تجديدات في الفترة', en: 'Renewals in period' }, value: shown(numberOrNull(activity, 'renewals')), kind: 'number' },
  ];
  if (rate !== null) {
    summary.push({ label: { ar: 'معدل التجديد', en: 'Renewal rate' }, value: rate, kind: 'number' });
  }
  summary.push(
    { label: { ar: 'فترات مؤهلة للتجديد', en: 'Eligible periods' }, value: shown(numberOrNull(renewal, 'totalEligiblePeriods')), kind: 'number' },
    { label: { ar: 'فترات جددت', en: 'Renewed eligible periods' }, value: shown(numberOrNull(renewal, 'renewedEligiblePeriods')), kind: 'number' },
    { label: { ar: 'فترات تنتهي قريبًا', en: 'Periods ending soon' }, value: shown(numberOrNull(expiring, 'periods')), kind: 'number' },
    { label: { ar: 'عملاء تنتهي فتراتهم', en: 'Customers ending soon' }, value: shown(numberOrNull(expiring, 'customers')), kind: 'number' },
  );
  const notes = [text(obj(row['dates']) ?? {}, 'appliesTo'), text(renewal, 'policy')].filter((item) => item);
  return {
    noteKey: 'reports.note.subscriptions',
    note: notes.join(' ') || undefined,
    columns: [
      reportColumn('id', 'الفترة', 'Period', 'text'),
      reportColumn('merchantId', 'التاجر', 'Merchant', 'text'),
      reportColumn('customer', 'العميل', 'Customer', 'text'),
      reportColumn('planId', 'الباقة', 'Plan', 'text'),
      reportColumn('historicalPlan', 'اسم الباقة التاريخي', 'Historical plan name', 'text'),
      reportColumn('currentPlan', 'اسم الباقة الحالي', 'Current plan name', 'text'),
      reportColumn('stored', 'حالة الاشتراك', 'Subscription status', 'loc'),
      reportColumn('effective', 'الحالة الفعلية', 'Effective state', 'loc'),
      reportColumn('agreement', 'حالة الاتفاق', 'Agreement status', 'text'),
      reportColumn('recordedPrice', 'السعر المسجل', 'Recorded price', 'money'),
      reportColumn('recordedDuration', 'المدة المسجلة', 'Recorded duration', 'text'),
      reportColumn('starts', 'البداية', 'Starts', 'date'),
      reportColumn('ends', 'النهاية', 'Ends', 'date'),
      reportColumn('card', 'مرجع الكارت التاريخي', 'Historical card reference', 'text'),
      reportColumn('payments', 'المدفوعات المسجلة', 'Recorded payments', 'money'),
      reportColumn('renewedFrom', 'مجددة من', 'Renewed from', 'text'),
      reportColumn('next', 'الفترة التالية', 'Next period', 'text'),
    ],
    rows: paged.items.map((item) => ({
      id: id(item, 'subscriptionId'),
      merchantId: id(item, 'merchantId'),
      customer: text(item, 'userId'),
      planId: id(item, 'subscriptionPlanId'),
      historicalPlan: '',
      currentPlan: '',
      stored: statusLoc(text(item, 'storedStatus')),
      effective: statusLoc(text(item, 'effectiveState')),
      agreement: '',
      recordedPrice: null,
      recordedDuration: '',
      starts: text(item, 'startsAt'),
      ends: text(item, 'endsAt'),
      card: '',
      payments: null,
      renewedFrom: id(item, 'renewedFromSubscriptionId'),
      next: id(item, 'nextSubscriptionId'),
    })),
    summary,
    sections: expiringRows.items.length
      ? [
          {
            title: { ar: 'فترات تنتهي خلال المدة', en: 'Periods ending within the window' },
            columns: [
              reportColumn('id', 'الفترة', 'Period', 'text'),
              reportColumn('customer', 'العميل', 'Customer', 'text'),
              reportColumn('planId', 'الباقة', 'Plan', 'text'),
              reportColumn('ends', 'النهاية', 'Ends', 'date'),
            ],
            rows: expiringRows.items.map((item) => ({
              id: id(item, 'subscriptionId'),
              customer: text(item, 'userId', 'customerId'),
              planId: id(item, 'subscriptionPlanId'),
              ends: text(item, 'endsAt'),
            })),
          },
        ]
      : undefined,
    ...pageMeta(paged),
  };
}

function redemptionHistoryReport(row: Rec): ReportResult {
  const paged = reportPage(row);
  return {
    noteKey: 'reports.note.redemptions',
    note: text(row, 'legacyNote') || undefined,
    columns: [
      reportColumn('redemptionId', 'رقم الاستفادة', 'Redemption id', 'text'),
      reportColumn('at', 'تاريخ الاستفادة', 'Redemption date', 'date'),
      reportColumn('customer', 'العميل', 'Customer', 'text'),
      reportColumn('merchant', 'التاجر', 'Merchant', 'loc'),
      reportColumn('historicalPlan', 'اسم الباقة التاريخي', 'Historical plan name', 'loc'),
      reportColumn('currentPlan', 'اسم الباقة الحالي', 'Current plan name', 'loc'),
      reportColumn('benefit', 'الاسم التاريخي للميزة أو العرض', 'Historical benefit or offer name', 'loc'),
      reportColumn('source', 'نوع المصدر', 'Source type', 'loc'),
      reportColumn('version', 'نسخة العرض', 'Offer version', 'text'),
      reportColumn('category', 'التصنيف', 'Category', 'loc'),
      reportColumn('qty', 'الكمية', 'Quantity', 'number'),
      reportColumn('branch', 'الفرع', 'Branch', 'loc'),
      reportColumn('by', 'نفّذها', 'Redeemed by', 'text'),
      reportColumn('card', 'مرجع الكارت التاريخي', 'Historical card reference', 'text'),
      reportColumn('cancelled', 'الإلغاء', 'Cancellation', 'loc'),
      reportColumn('cancelledAt', 'وقت الإلغاء', 'Cancelled at', 'date'),
      reportColumn('cancelledBy', 'ألغاها', 'Cancelled by', 'text'),
      reportColumn('reason', 'سبب الإلغاء', 'Cancellation reason', 'text'),
      reportColumn('legacy', 'سجل قديم', 'Legacy record', 'loc'),
    ],
    rows: paged.items.map((item) => {
      const legacy = item['legacyUnassigned'] === true || text(item, 'sourceType') === 'Legacy';
      const historical = pairLoc(text(item, 'benefitNameAr', 'offerNameAr'), text(item, 'benefitNameEn', 'offerNameEn'));
      const benefit = historical || (legacy ? { ar: 'استفادة قديمة غير منسوبة', en: 'Legacy redemption with no benefit' } : '');
      const versionNumber = numberOrNull(item, 'versionNumber');
      const versionId = id(item, 'offerVersionId');
      return {
        redemptionId: id(item, 'redemptionId'),
        at: text(item, 'redeemedAt', 'redeemedOn'),
        customer: text(item, 'customerName') || text(item, 'customerId'),
        merchant: pairLoc(text(item, 'merchantNameAr'), text(item, 'merchantNameEn')),
        historicalPlan: pairLoc(text(item, 'planNameAr'), text(item, 'planNameEn')),
        currentPlan: pairLoc(text(item, 'currentPlanNameAr'), text(item, 'currentPlanNameEn')),
        planId: id(item, 'subscriptionPlanId'),
        benefit,
        source: sourceLoc(text(item, 'sourceType') || (legacy ? 'Legacy' : '')),
        version: versionNumber !== null ? String(versionNumber) : versionId,
        category: pairLoc(text(item, 'categoryNameAr'), text(item, 'categoryNameEn')),
        qty: numberOrNull(item, 'quantity'),
        branch: pairLoc(text(item, 'branchNameAr'), text(item, 'branchNameEn')),
        branchId: id(item, 'branchId'),
        by: text(item, 'performedByName', 'cashierName'),
        card: text(item, 'cardNumber'),
        cancelled: cancelledLoc(item['isCancelled']),
        cancelledAt: text(item, 'cancelledAt'),
        cancelledBy: text(item, 'cancelledByName'),
        reason: text(item, 'cancellationReason'),
        legacy: yesNo(legacy),
      };
    }),
    summary: [{ label: { ar: 'سجلات الاستفادة', en: 'Redemption records' }, value: shown(paged.total), kind: 'number' }],
    ...pageMeta(paged),
  };
}

function benefitUsageReport(row: Rec): ReportResult {
  const guaranteed = reportPage(row);
  const offers = reportPage(row, 'offerRows');
  const shared = Array.isArray(row['sharedGroups']) ? (row['sharedGroups'] as unknown[]) : [];
  const sources = Array.isArray(row['sourceGroups']) ? (row['sourceGroups'] as unknown[]) : [];
  return {
    noteKey: 'reports.note.benefitUsage',
    note: text(row, 'grouping') || undefined,
    title: { ar: 'المزايا المضمونة', en: 'Guaranteed benefits' },
    columns: [
      reportColumn('name', 'الميزة', 'Benefit', 'loc'),
      reportColumn('source', 'نوع المصدر', 'Source type', 'loc'),
      reportColumn('category', 'التصنيف', 'Category', 'loc'),
      reportColumn('plan', 'اسم الباقة التاريخي', 'Historical plan name', 'text'),
      reportColumn('currentPlan', 'اسم الباقة الحالي', 'Current plan name', 'text'),
      reportColumn('merchantId', 'التاجر', 'Merchant', 'text'),
      reportColumn('branchId', 'الفرع', 'Branch', 'text'),
      reportColumn('type', 'النوع', 'Type', 'loc'),
      reportColumn('active', 'استفادات ناجحة', 'Successful redemptions', 'number'),
      reportColumn('cancelled', 'استفادات ملغاة', 'Cancelled redemptions', 'number'),
      reportColumn('customers', 'عملاء فريدون', 'Unique customers', 'number'),
      reportColumn('usage', 'الكمية المستخدمة', 'Used quantity', 'number'),
      reportColumn('periodBenefitId', 'ميزة الفترة', 'Period benefit', 'text'),
      reportColumn('sourcePlanBenefitId', 'ميزة الباقة المصدر', 'Source plan benefit', 'text'),
    ],
    rows: guaranteed.items.map((item) => ({
      name: pairLoc(text(item, 'nameAr'), text(item, 'nameEn')),
      source: sourceLoc('Guaranteed'),
      category: pairLoc(text(item, 'categoryNameAr'), text(item, 'categoryNameEn')),
      plan: text(item, 'planNameAr'),
      currentPlan: text(item, 'currentPlanNameAr'),
      planId: id(item, 'subscriptionPlanId'),
      merchantId: id(item, 'merchantId'),
      branchId: id(item, 'branchId'),
      type: benefitLabel(text(item, 'benefitType')),
      active: numberOrNull(item, 'activeRedemptions'),
      cancelled: numberOrNull(item, 'cancelledRedemptions'),
      customers: numberOrNull(item, 'uniqueCustomers'),
      usage: numberOrNull(item, 'usageCount'),
      periodBenefitId: id(item, 'periodBenefitId'),
      sourcePlanBenefitId: id(item, 'sourcePlanBenefitId'),
    })),
    summary: [
      { label: { ar: 'استفادات ناجحة', en: 'Successful redemptions' }, value: shown(numberOrNull(row, 'activeRedemptions')), kind: 'number' },
      { label: { ar: 'استفادات ملغاة', en: 'Cancelled redemptions' }, value: shown(numberOrNull(row, 'cancelledRedemptions')), kind: 'number' },
      { label: { ar: 'عملاء فريدون', en: 'Unique customers' }, value: shown(numberOrNull(row, 'uniqueCustomers')), kind: 'number' },
      { label: { ar: 'الكمية المستخدمة', en: 'Used quantity' }, value: shown(numberOrNull(row, 'usageCount')), kind: 'number' },
    ],
    sections: [
      {
        title: { ar: 'العروض الديناميكية', en: 'Dynamic offers' },
        note: { ar: 'عملاء العرض الفريدون من الخادم ولا يُجمعون من الصفوف.', en: 'Offer unique customers come from the server and are not summed from rows.' },
        columns: [
          reportColumn('name', 'العرض', 'Offer', 'loc'),
          reportColumn('source', 'نوع المصدر', 'Source type', 'loc'),
          reportColumn('offerId', 'رقم العرض', 'Offer id', 'text'),
          reportColumn('merchantId', 'التاجر', 'Merchant', 'text'),
          reportColumn('branchId', 'الفرع', 'Branch', 'text'),
          reportColumn('active', 'استفادات ناجحة', 'Successful redemptions', 'number'),
          reportColumn('cancelled', 'استفادات ملغاة', 'Cancelled redemptions', 'number'),
          reportColumn('customers', 'عملاء فريدون', 'Unique customers', 'number'),
          reportColumn('usage', 'الكمية المستخدمة', 'Used quantity', 'number'),
        ],
        rows: offers.items.map((item) => ({
          name: pairLoc(text(item, 'nameAr'), text(item, 'nameEn')),
          source: sourceLoc('DynamicOffer'),
          offerId: id(item, 'offerId'),
          merchantId: id(item, 'merchantId'),
          branchId: id(item, 'branchId'),
          active: numberOrNull(item, 'activeRedemptions'),
          cancelled: numberOrNull(item, 'cancelledRedemptions'),
          customers: numberOrNull(item, 'uniqueCustomers'),
          usage: numberOrNull(item, 'usageCount'),
        })),
      },
      {
        title: { ar: 'تجميع المصدر', en: 'Source grouping' },
        note: { ar: 'عملاء المصدر الفريدون من الخادم. لا تُجمع أعداد الصفوف كعملاء مختلفين.', en: 'Source unique customers come from the server. Row counts are not added as distinct customers.' },
        columns: [
          reportColumn('sourcePlanBenefitId', 'ميزة الباقة المصدر', 'Source plan benefit', 'text'),
          reportColumn('snapshots', 'عدد اللقطات', 'Snapshots', 'number'),
          reportColumn('active', 'استفادات ناجحة', 'Successful redemptions', 'number'),
          reportColumn('cancelled', 'استفادات ملغاة', 'Cancelled redemptions', 'number'),
          reportColumn('customers', 'عملاء فريدون', 'Unique customers', 'number'),
          reportColumn('usage', 'الكمية المستخدمة', 'Used quantity', 'number'),
        ],
        rows: sources.map((entry) => {
          const item = obj(entry) ?? {};
          return {
            sourcePlanBenefitId: id(item, 'sourcePlanBenefitId'),
            snapshots: numberOrNull(item, 'snapshotCount'),
            active: numberOrNull(item, 'activeRedemptions'),
            cancelled: numberOrNull(item, 'cancelledRedemptions'),
            customers: numberOrNull(item, 'uniqueCustomers'),
            usage: numberOrNull(item, 'usageCount'),
          };
        }),
      },
      sharedGroupSection(shared),
    ],
    ...pageMeta({
      page: guaranteed.page,
      pageSize: guaranteed.pageSize,
      total: guaranteed.total === null && offers.total === null ? null : Math.max(guaranteed.total ?? 0, offers.total ?? 0),
    }),
  };
}

function sharedUsageReport(row: Rec): ReportResult {
  const shared = Array.isArray(row['sharedGroups']) ? (row['sharedGroups'] as unknown[]) : [];
  return {
    noteKey: 'reports.note.sharedUsage',
    note: text(row, 'grouping') || undefined,
    title: { ar: 'الاستخدام المشترك', en: 'Shared usage' },
    columns: sharedGroupSection(shared).columns,
    rows: sharedGroupSection(shared).rows,
    summary: [
      { label: { ar: 'مجموعات مشتركة', en: 'Shared groups' }, value: shared.length, kind: 'number' },
    ],
  };
}

function sharedGroupSection(shared: unknown[]): ReportSection {
  return {
    title: { ar: 'حد المجموعة المشتركة', en: 'Shared group allowance' },
    note: {
      ar: 'الحد والاستهلاك من الخادم. لا يُعاد حساب الحد من سجلات ناقصة. المزايا والعروض المرتبطة غير موجودة في صف المجموعة.',
      en: 'Allowance and consumption come from the server. The limit is not recomputed from incomplete records. Related benefits and offers are not on the group row.',
    },
    columns: [
      reportColumn('name', 'المجموعة', 'Group', 'text'),
      reportColumn('groupId', 'مرجع المجموعة', 'Group reference', 'text'),
      reportColumn('periodGroupId', 'مرجع مجموعة الفترة', 'Period group reference', 'text'),
      reportColumn('limitType', 'نوع الحد', 'Usage limit type', 'loc'),
      reportColumn('allowance', 'الحد', 'Usage limit', 'number'),
      reportColumn('consumed', 'المستهلك', 'Consumed', 'number'),
    ],
    rows: shared.map((entry) => {
      const item = obj(entry) ?? {};
      return {
        name: text(item, 'nameAr'),
        groupId: id(item, 'groupId'),
        periodGroupId: id(item, 'periodGroupId'),
        limitType: limitLabel(text(item, 'usageLimitType')),
        allowance: numberOrNull(item, 'usageLimit'),
        consumed: numberOrNull(item, 'consumed'),
      };
    }),
  };
}

function offerVersionUsageReport(row: Rec): ReportResult {
  const paged = reportPage(row);
  const versions = paged.items.flatMap((offer) => {
    const nested = Array.isArray(offer['versions']) ? (offer['versions'] as unknown[]) : [];
    return nested.map((entry) => {
      const item = obj(entry) ?? {};
      return {
        offerId: id(offer, 'offerId'),
        offerVersionId: id(item, 'offerVersionId'),
        versionNumber: numberOrNull(item, 'versionNumber'),
        historicalName: pairLoc(text(item, 'nameAr'), text(item, 'nameEn')),
        publishedAt: text(item, 'publishedAt'),
        versionStatus: text(item, 'versionStatus'),
        current: yesNo(item['isCurrent']),
        category: pairLoc(text(item, 'categoryNameAr'), text(item, 'categoryNameEn')),
        type: benefitLabel(text(item, 'benefitType')),
        terms: pairLoc(text(item, 'descriptionAr'), text(item, 'descriptionEn')),
        originalPrice: numberOrNull(item, 'originalPrice'),
        specialPrice: numberOrNull(item, 'specialPrice'),
        successful: numberOrNull(item, 'successfulRedemptions'),
        cancelled: numberOrNull(item, 'cancelledRedemptions'),
        quantity: numberOrNull(item, 'redeemedQuantity'),
        customers: numberOrNull(item, 'uniqueCustomers'),
      };
    });
  });
  return {
    noteKey: 'reports.note.offerVersions',
    note: text(row, 'note') || undefined,
    title: { ar: 'العروض', en: 'Offers' },
    summary: [
      { label: { ar: 'عروض في التقرير', en: 'Offers in report' }, value: shown(paged.total), kind: 'number' },
    ],
    columns: [
      reportColumn('offerId', 'رقم العرض', 'Offer id', 'text'),
      reportColumn('currentName', 'الاسم الحالي', 'Current name', 'loc'),
      reportColumn('currentVersionId', 'النسخة الحالية', 'Current version', 'text'),
      reportColumn('status', 'حالة العرض', 'Offer status', 'text'),
      reportColumn('merchantId', 'التاجر', 'Merchant', 'text'),
      reportColumn('successful', 'استفادات ناجحة', 'Successful redemptions', 'number'),
      reportColumn('cancelled', 'استفادات ملغاة', 'Cancelled redemptions', 'number'),
      reportColumn('quantity', 'الكمية المستخدمة', 'Used quantity', 'number'),
      reportColumn('customers', 'عملاء فريدون', 'Unique customers', 'number'),
      reportColumn('history', 'سجل النسخ', 'Version history', 'text'),
    ],
    rows: paged.items.map((item) => ({
      offerId: id(item, 'offerId'),
      currentName: pairLoc(text(item, 'currentNameAr'), text(item, 'currentNameEn')),
      currentVersionId: id(item, 'currentVersionId'),
      status: text(item, 'status'),
      merchantId: id(item, 'merchantId'),
      successful: numberOrNull(item, 'successfulRedemptions'),
      cancelled: numberOrNull(item, 'cancelledRedemptions'),
      quantity: numberOrNull(item, 'redeemedQuantity'),
      customers: numberOrNull(item, 'uniqueCustomers'),
      history: id(item, 'offerId'),
    })),
    sections: [
      {
        title: { ar: 'النسخ المنشورة', en: 'Published versions' },
        note: {
          ar: 'كل نسخة منشورة صف مستقل، بما فيها النسخ التي لم تُستخدم. المسودات مستبعدة. عملاء النسخة لا يُجمعون ليصبحوا عملاء العرض.',
          en: 'Each published version is its own row, including unused versions. Drafts are excluded. Version unique customers are not added into the offer total.',
        },
        columns: [
          reportColumn('offerId', 'رقم العرض', 'Offer id', 'text'),
          reportColumn('offerVersionId', 'رقم النسخة', 'Offer version id', 'text'),
          reportColumn('versionNumber', 'رقم الإصدار', 'Version number', 'number'),
          reportColumn('historicalName', 'الاسم التاريخي', 'Historical name', 'loc'),
          reportColumn('publishedAt', 'تاريخ النشر', 'Publication date', 'date'),
          reportColumn('versionStatus', 'حالة النسخة', 'Version status', 'text'),
          reportColumn('current', 'النسخة الحالية', 'Current version', 'loc'),
          reportColumn('category', 'التصنيف', 'Category', 'loc'),
          reportColumn('type', 'نوع الميزة', 'Benefit type', 'loc'),
          reportColumn('terms', 'الشروط التاريخية', 'Historical terms', 'loc'),
          reportColumn('originalPrice', 'السعر الأصلي', 'Original price', 'money'),
          reportColumn('specialPrice', 'السعر الخاص', 'Special price', 'money'),
          reportColumn('successful', 'استفادات ناجحة', 'Successful redemptions', 'number'),
          reportColumn('cancelled', 'استفادات ملغاة', 'Cancelled redemptions', 'number'),
          reportColumn('quantity', 'الكمية المستخدمة', 'Used quantity', 'number'),
          reportColumn('customers', 'عملاء فريدون', 'Unique customers', 'number'),
          reportColumn('history', 'سجل النسخ', 'Version history', 'text'),
        ],
        rows: versions.map((item) => ({ ...item, history: item.offerId })),
      },
    ],
    ...pageMeta(paged),
  };
}

function cardAllocationReport(row: Rec): ReportResult {
  const current = obj(row['current']) ?? {};
  const activity = obj(row['activity']) ?? {};
  const paged = reportPage(row);
  const byPlan = Array.isArray(current['byPlan']) ? (current['byPlan'] as unknown[]) : [];
  const byBatch = Array.isArray(current['byBatch']) ? (current['byBatch'] as unknown[]) : [];
  const byMerchant = Array.isArray(current['byMerchant']) ? (current['byMerchant'] as unknown[]) : [];
  return {
    noteKey: 'reports.note.allocation',
    note: text(obj(row['dates']) ?? {}, 'appliesTo') || undefined,
    columns: [
      reportColumn('cardId', 'رقم الكارت الداخلي', 'Card id', 'text'),
      reportColumn('card', 'رقم الكارت', 'Card number', 'text'),
      reportColumn('merchantId', 'التاجر', 'Merchant', 'text'),
      reportColumn('planId', 'الباقة', 'Plan', 'text'),
      reportColumn('batchId', 'الدفعة', 'Batch', 'text'),
      reportColumn('status', 'حالة الكارت', 'Card status', 'loc'),
      reportColumn('stored', 'الحالة المخزنة', 'Stored status', 'loc'),
      reportColumn('effective', 'الحالة الفعلية', 'Effective status', 'loc'),
      reportColumn('created', 'تاريخ الإنشاء', 'Created', 'date'),
      reportColumn('activated', 'تاريخ التفعيل', 'Activated', 'date'),
      reportColumn('replacement', 'كارت بديل', 'Replacement card', 'loc'),
      reportColumn('replacedOriginal', 'الأصل المستبدل', 'Replaced original', 'loc'),
      reportColumn('sale', 'تفعيل بيع', 'Sale activation', 'loc'),
    ],
    rows: paged.items.map((item) => ({
      cardId: id(item, 'cardId'),
      card: text(item, 'cardNumber'),
      merchantId: id(item, 'merchantId'),
      planId: id(item, 'subscriptionPlanId'),
      batchId: id(item, 'batchId'),
      status: statusLoc(text(item, 'status')),
      stored: statusLoc(text(item, 'storedStatus')),
      effective: statusLoc(text(item, 'effectiveStatus')),
      created: text(item, 'createdAt'),
      activated: text(item, 'activatedAt'),
      replacement: yesNo(item['isReplacement']),
      replacedOriginal: yesNo(item['isReplacedOriginal']),
      sale: yesNo(item['isSaleActivation']),
    })),
    summary: [
      { label: { ar: 'إجمالي الكروت', en: 'Total cards' }, value: shown(numberOrNull(current, 'totalCards')), kind: 'number' },
      { label: { ar: 'غير مخصصة', en: 'Unassigned' }, value: shown(numberOrNull(current, 'unassignedCards')), kind: 'number' },
      { label: { ar: 'نشطة', en: 'Active' }, value: shown(numberOrNull(current, 'activeCards')), kind: 'number' },
      { label: { ar: 'منتهية', en: 'Expired' }, value: shown(numberOrNull(current, 'expiredCards')), kind: 'number' },
      { label: { ar: 'محظورة', en: 'Blocked' }, value: shown(numberOrNull(current, 'blockedCards')), kind: 'number' },
      { label: { ar: 'معطلة', en: 'Disabled' }, value: shown(numberOrNull(current, 'disabledCards')), kind: 'number' },
      { label: { ar: 'مستبدلة', en: 'Replaced' }, value: shown(numberOrNull(current, 'replacedCards')), kind: 'number' },
      { label: { ar: 'ملغاة نهائيًا', en: 'Revoked' }, value: shown(numberOrNull(current, 'revokedCards')), kind: 'number' },
      { label: { ar: 'كروت مولدة في الفترة', en: 'Cards generated in period' }, value: shown(numberOrNull(activity, 'generatedCards')), kind: 'number' },
      { label: { ar: 'تفعيلات بيع', en: 'Sale activations' }, value: shown(numberOrNull(activity, 'saleActivations')), kind: 'number' },
    ],
    sections: [
      cardGroupSection({ ar: 'حسب الباقة', en: 'By plan' }, byPlan, 'plan'),
      cardGroupSection({ ar: 'حسب الدفعة', en: 'By batch' }, byBatch, 'batch'),
      cardGroupSection({ ar: 'حسب التاجر', en: 'By merchant' }, byMerchant, 'merchant'),
    ].filter((section) => section.rows.length),
    ...pageMeta(paged),
  };
}

function cardGroupSection(title: Loc, rows: unknown[], kind: 'plan' | 'batch' | 'merchant'): ReportSection {
  return {
    title,
    columns: [
      reportColumn('name', kind === 'plan' ? 'الباقة' : kind === 'batch' ? 'الدفعة' : 'التاجر', kind === 'plan' ? 'Plan' : kind === 'batch' ? 'Batch' : 'Merchant', 'text'),
      reportColumn('total', 'الإجمالي', 'Total', 'number'),
      reportColumn('unassigned', 'غير مخصصة', 'Unassigned', 'number'),
      reportColumn('active', 'نشطة', 'Active', 'number'),
      reportColumn('expired', 'منتهية', 'Expired', 'number'),
      reportColumn('blocked', 'محظورة', 'Blocked', 'number'),
      reportColumn('disabled', 'معطلة', 'Disabled', 'number'),
      reportColumn('replaced', 'مستبدلة', 'Replaced', 'number'),
      reportColumn('revoked', 'ملغاة نهائيًا', 'Revoked', 'number'),
    ],
    rows: rows.map((entry) => {
      const item = obj(entry) ?? {};
      const name = kind === 'plan'
        ? text(item, 'planNameAr') || id(item, 'subscriptionPlanId')
        : kind === 'batch'
          ? item['unbatched'] === true ? '' : id(item, 'batchId')
          : id(item, 'merchantId');
      return {
        name,
        planId: id(item, 'subscriptionPlanId'),
        merchantId: id(item, 'merchantId'),
        batchId: id(item, 'batchId'),
        total: numberOrNull(item, 'totalCards'),
        unassigned: numberOrNull(item, 'unassignedCards'),
        active: numberOrNull(item, 'activeCards'),
        expired: numberOrNull(item, 'expiredCards'),
        blocked: numberOrNull(item, 'blockedCards'),
        disabled: numberOrNull(item, 'disabledCards'),
        replaced: numberOrNull(item, 'replacedCards'),
        revoked: numberOrNull(item, 'revokedCards'),
      };
    }),
  };
}

function operationsReport(row: Rec): ReportResult {
  const branches = Array.isArray(row['byBranch']) ? (row['byBranch'] as unknown[]) : [];
  const cashiers = Array.isArray(row['byCashier']) ? (row['byCashier'] as unknown[]) : [];
  const paged = reportPage(row);
  const period = text(obj(row['dates']) ?? {}, 'appliesTo');
  const columns = [
    reportColumn('name', 'الاسم', 'Name', 'text'),
    reportColumn('activations', 'تفعيلات كروت', 'Card activations', 'number'),
    reportColumn('digital', 'تأكيدات رقمية', 'Digital confirmations', 'number'),
    reportColumn('fresh', 'اشتراكات جديدة', 'New subscriptions', 'number'),
    reportColumn('renewals', 'تجديدات', 'Renewals', 'number'),
    reportColumn('redemptions', 'استفادات', 'Redemptions', 'number'),
  ];
  const mapGroup = (entry: unknown, kind: 'branch' | 'cashier') => {
    const item = obj(entry) ?? {};
    const unspecified = item['unspecifiedBranch'] === true;
    const name = kind === 'cashier'
      ? text(item, 'cashierName')
      : unspecified
        ? ''
        : text(item, 'branchNameAr') || text(item, 'branchNameEn');
    return {
      name,
      branchId: id(item, 'branchId'),
      cashierId: id(item, 'cashierId'),
      cashierUserId: text(item, 'cashierUserId'),
      unspecified: unspecified ? 1 : 0,
      activations: numberOrNull(item, 'cardActivations'),
      digital: numberOrNull(item, 'digitalSubscriptionConfirmations'),
      fresh: numberOrNull(item, 'newSubscriptions'),
      renewals: numberOrNull(item, 'renewals'),
      redemptions: numberOrNull(item, 'redemptions'),
    };
  };
  return {
    noteKey: 'reports.note.operations',
    note: period || undefined,
    title: { ar: 'عمليات الفروع', en: 'Branch operations' },
    columns: [
      reportColumn('name', 'الفرع', 'Branch', 'text'),
      ...columns.slice(1),
    ],
    rows: (paged.items.length ? paged.items : branches).map((entry) => mapGroup(entry, 'branch')),
    summary: [
      { label: { ar: 'تفعيلات كروت', en: 'Card activations' }, value: shown(numberOrNull(row, 'cardActivations')), kind: 'number' },
      { label: { ar: 'تأكيدات رقمية', en: 'Digital confirmations' }, value: shown(numberOrNull(row, 'digitalSubscriptionConfirmations')), kind: 'number' },
      { label: { ar: 'اشتراكات جديدة', en: 'New subscriptions' }, value: shown(numberOrNull(row, 'newSubscriptions')), kind: 'number' },
      { label: { ar: 'تجديدات', en: 'Renewals' }, value: shown(numberOrNull(row, 'renewals')), kind: 'number' },
      { label: { ar: 'استفادات', en: 'Redemptions' }, value: shown(numberOrNull(row, 'redemptions')), kind: 'number' },
    ],
    sections: [
      {
        title: { ar: 'عمليات الكاشير', en: 'Cashier operations' },
        columns: [
          reportColumn('name', 'الكاشير', 'Cashier', 'text'),
          ...columns.slice(1),
        ],
        rows: cashiers.map((entry) => mapGroup(entry, 'cashier')),
      },
    ],
    ...pageMeta(paged),
  };
}

function integrationsReport(row: Rec): ReportResult {
  const rate = numberOrNull(row, 'linkingRate');
  return {
    noteKey: 'reports.note.integrations',
    note: text(obj(row['dates']) ?? {}, 'appliesTo') || undefined,
    columns: [
      reportColumn('metric', 'المؤشر', 'Metric', 'loc'),
      reportColumn('value', 'القيمة', 'Value', 'text'),
    ],
    rows: [
      { metric: { ar: 'عملاء مفعّلون', en: 'Activated customers' }, value: shown(numberOrNull(row, 'activatedCustomers')) },
      { metric: { ar: 'عملاء مرتبطون', en: 'Linked customers' }, value: shown(numberOrNull(row, 'linkedCustomers')) },
      { metric: { ar: 'عملاء غير مرتبطين', en: 'Unlinked customers' }, value: shown(numberOrNull(row, 'unlinkedCustomers')) },
      { metric: { ar: 'نسبة الربط', en: 'Linking rate' }, value: rate === null ? '—' : String(rate) },
      { metric: { ar: 'مشتركون نشطون', en: 'Active subscribers' }, value: shown(numberOrNull(row, 'activeSubscribers')) },
      { metric: { ar: 'نشطون مرتبطون', en: 'Active linked subscribers' }, value: shown(numberOrNull(row, 'activeLinkedSubscribers')) },
      { metric: { ar: 'نشطون غير مرتبطين', en: 'Active unlinked subscribers' }, value: shown(numberOrNull(row, 'activeUnlinkedSubscribers')) },
      { metric: { ar: 'روابط جديدة في الفترة', en: 'New links in period' }, value: shown(numberOrNull(row, 'newLinksWithinPeriod')) },
      { metric: { ar: 'تاجر التكامل', en: 'Integration merchant' }, value: id(row, 'integrationMerchantId') || '—' },
    ],
    summary: [
      { label: { ar: 'عملاء مرتبطون', en: 'Linked customers' }, value: shown(numberOrNull(row, 'linkedCustomers')), kind: 'number' },
      { label: { ar: 'عملاء غير مرتبطين', en: 'Unlinked customers' }, value: shown(numberOrNull(row, 'unlinkedCustomers')), kind: 'number' },
      { label: { ar: 'روابط جديدة في الفترة', en: 'New links in period' }, value: shown(numberOrNull(row, 'newLinksWithinPeriod')), kind: 'number' },
    ],
  };
}

function inventoryReport(rows: InventoryPlan[]): ReportResult {
  return {
    noteKey: 'reports.note.inventory',
    columns: [
      reportColumn('plan', 'الباقة', 'Plan', 'text'),
      reportColumn('available', 'المتاح للبيع', 'Available for sale', 'number'),
      reportColumn('digital', 'مخصص رقمي', 'Digital allocation', 'number'),
      reportColumn('physical', 'مخصص فعلي', 'Physical allocation', 'number'),
      reportColumn('stock', 'حالة المخزون', 'Stock status', 'loc'),
      reportColumn('pending', 'طلبات معلقة', 'Pending requests', 'number'),
    ],
    rows: rows.map((item) => ({
      plan: item.name.ar || item.name.en,
      planId: item.planId,
      available: item.availableCards,
      digital: item.assignedDigital,
      physical: item.assignedPhysical,
      stock: item.stockStatus === 'LowStock'
        ? { ar: 'مخزون منخفض', en: 'Low stock' }
        : item.stockStatus === 'InStock'
          ? { ar: 'متوفر', en: 'In stock' }
          : { ar: item.stockStatus || '—', en: item.stockStatus || '—' },
      pending: item.pendingRequests,
    })),
    summary: [
      { label: { ar: 'كروت متاحة للبيع', en: 'Cards available for sale' }, value: rows.some((item) => item.availableCards === null) ? '—' : rows.reduce((sum, item) => sum + (item.availableCards ?? 0), 0), kind: 'number' },
      { label: { ar: 'طلبات معلقة', en: 'Pending requests' }, value: rows.some((item) => item.pendingRequests === null) ? '—' : rows.reduce((sum, item) => sum + (item.pendingRequests ?? 0), 0), kind: 'number' },
    ],
  };
}

function statusLoc(value: string): Loc {
  const labels: Record<string, Loc> = {
    Unassigned: { ar: 'غير مخصص', en: 'Unassigned' },
    Active: { ar: 'نشط', en: 'Active' },
    Expired: { ar: 'منتهي', en: 'Expired' },
    Disabled: { ar: 'معطل', en: 'Disabled' },
    Blocked: { ar: 'محظور', en: 'Blocked' },
    Replaced: { ar: 'مستبدل', en: 'Replaced' },
    Revoked: { ar: 'ملغي نهائيًا', en: 'Revoked' },
    PendingPayment: { ar: 'بانتظار الدفع', en: 'Pending payment' },
    Cancelled: { ar: 'ملغي', en: 'Cancelled' },
    Terminated: { ar: 'منهي', en: 'Terminated' },
    Suspended: { ar: 'اتفاق موقوف', en: 'Suspended agreement' },
    NotStarted: { ar: 'لم يبدأ', en: 'Not started' },
    Future: { ar: 'لم يبدأ', en: 'Not started' },
  };
  if (!value) return { ar: '—', en: '—' };
  return labels[value] ?? { ar: value, en: value };
}

function benefitLabel(value: string): Loc {
  const labels: Record<string, Loc> = {
    PercentageDiscount: { ar: 'خصم بنسبة', en: 'Percentage discount' },
    FixedDiscount: { ar: 'خصم بمبلغ ثابت', en: 'Fixed discount' },
    FreeQuantity: { ar: 'منتج أو خدمة مجانية', en: 'Free item' },
    SpecialPrice: { ar: 'سعر خاص', en: 'Special price' },
  };
  if (!value) return { ar: '—', en: '—' };
  return labels[value] ?? { ar: value, en: value };
}

function limitLabel(value: string): Loc {
  const labels: Record<string, Loc> = {
    Unlimited: { ar: 'غير محدود', en: 'Unlimited' },
    Daily: { ar: 'يومي', en: 'Daily' },
    Weekly: { ar: 'أسبوعي', en: 'Weekly' },
    Monthly: { ar: 'شهري', en: 'Monthly' },
    PerSubscription: { ar: 'طوال الاشتراك', en: 'Per subscription' },
  };
  if (!value) return { ar: '—', en: '—' };
  return labels[value] ?? { ar: value, en: value };
}

function paymentKindLabel(value: string): Loc {
  const labels: Record<string, Loc> = {
    PaymentConfirmation: { ar: 'تأكيد دفع مسجل', en: 'Recorded payment confirmation' },
    CardActivation: { ar: 'تفعيل كارت', en: 'Card activation' },
    Renewal: { ar: 'تجديد', en: 'Renewal' },
  };
  if (!value) return { ar: '—', en: '—' };
  return labels[value] ?? { ar: value, en: value };
}

function cancelledLoc(value: unknown): Loc {
  if (value === true) return { ar: 'ملغاة', en: 'Cancelled' };
  if (value === false) return { ar: 'غير ملغاة', en: 'Not cancelled' };
  return { ar: '—', en: '—' };
}

function namedBranches(row: Rec): { id: string; name: Loc }[] {
  const assigned = Array.isArray(row['assignedBranches']) ? (row['assignedBranches'] as unknown[]) : [];
  const named = assigned
    .map((item) => {
      const branch = obj(item);
      if (!branch) return null;
      const branchId = id(branch, 'branchId', 'id');
      if (!branchId) return null;
      const ar = text(branch, 'branchNameAr') || `فرع ${branchId}`;
      return { id: branchId, name: { ar, en: text(branch, 'branchNameEn') || ar } };
    })
    .filter((item): item is { id: string; name: Loc } => !!item);
  if (named.length) return named;
  return idList(row['branchIds']).map((branchId) => ({
    id: branchId,
    name: { ar: `فرع ${branchId}`, en: `Branch ${branchId}` },
  }));
}

function usageGroup(row: Rec): UsageGroup {
  const limit = limitType(row);
  return {
    id: id(row),
    merchantId: id(row, 'merchantId'),
    name: loc(row, 'name'),
    description: loc(row, 'description'),
    usageLimitType: limit === 'unlimited' ? 'daily' : limit,
    usageLimit: number(row, 'usageLimit'),
    active: bool(row, 'isActive', 'active', true),
    members: list(row['members']).map((member) => ({
      id: id(member),
      planBenefitId: id(member, 'planBenefitId') || null,
      offerId: id(member, 'offerId') || null,
      planId: id(member, 'planId') || null,
      nameAr: text(member, 'nameAr', 'name'),
    })),
    planIds: idList(row['planIds']),
    paidSnapshots: list(row['paidSnapshots']).map((item) => ({
      id: id(item),
      userSubscriptionId: id(item, 'userSubscriptionId'),
      name: loc(item, 'name'),
      usageLimitType: knownLimitType(item),
      usageLimit: numberOrNull(item, 'usageLimit'),
      memberCount: numberOrNull(item, 'memberCount'),
      snapshottedAt: text(item, 'snapshottedAt'),
    })),
  };
}

function dateOnly(value: string): string | null {
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(value);
  return match ? match[1] : null;
}

function clock(value: string): string | null {
  const match = /^(\d{2}:\d{2})/.exec(value);
  return match ? match[1] : null;
}

function statedAssignmentMode(row: Rec): 'both' | 'digitalOnly' | 'physicalOnly' | null {
  const name = text(row, 'assignmentModeName').toLowerCase();
  if (name.includes('digital')) return 'digitalOnly';
  if (name.includes('physical')) return 'physicalOnly';
  if (name.includes('both')) return 'both';
  const code = numberOrNull(row, 'assignmentMode');
  if (code === 1) return 'both';
  if (code === 2) return 'digitalOnly';
  if (code === 3) return 'physicalOnly';
  return null;
}

function assignmentModeOf(row: Rec): 'both' | 'digitalOnly' | 'physicalOnly' {
  return statedAssignmentMode(row) ?? 'both';
}

function assignmentOf(row: Rec): 'digital' | 'physical' | 'unassigned' | null {
  const name = text(row, 'assignmentTypeName').toLowerCase();
  if (name.includes('digital')) return 'digital';
  if (name.includes('physical')) return 'physical';
  if (name.includes('unassigned')) return 'unassigned';
  const code = numberOrNull(row, 'assignmentType');
  if (code === 2) return 'digital';
  if (code === 3) return 'physical';
  if (code === 1) return 'unassigned';
  return null;
}

function cardStatusCode(value: string | number | undefined): number | undefined {
  return typeof value === 'string' ? CARD_STATUS_NUMBER[value] : undefined;
}

function assignmentCode(value: string | number | undefined): number | undefined {
  if (value === 'digital') return 2;
  if (value === 'physical') return 3;
  if (value === 'unassigned') return 1;
  return undefined;
}

function offerStatusParam(value: string | number | undefined): string {
  if (value === 'draft') return 'Draft';
  if (value === 'published') return 'Published';
  if (value === 'stopped') return 'Stopped';
  return '';
}

function inventoryPlan(row: Rec): InventoryPlan {
  return {
    planId: id(row, 'subscriptionPlanId', 'planId'),
    merchantId: id(row, 'merchantId'),
    name: loc(row, 'planName', 'name'),
    availableCards: numberOrNull(row, 'availableCards'),
    assignedDigital: numberOrNull(row, 'assignedDigitalCards'),
    assignedPhysical: numberOrNull(row, 'assignedPhysicalCards'),
    stockStatus: text(row, 'stockStatus'),
    lowStockThreshold: numberOrNull(row, 'lowStockThreshold'),
    pendingRequests: numberOrNull(row, 'pendingSubscriptionRequests'),
    pendingWithoutStock: numberOrNull(row, 'pendingRequestsWithoutAvailableStock'),
    hasPotentialShortage: typeof row['hasPotentialShortage'] === 'boolean' ? (row['hasPotentialShortage'] as boolean) : null,
  };
}

function inventoryCard(row: Rec): InventoryCard {
  return {
    id: id(row, 'id', 'cardId'),
    cardNumber: text(row, 'cardNumber'),
    merchantId: id(row, 'merchantId'),
    planId: id(row, 'subscriptionPlanId', 'planId'),
    batchId: id(row, 'batchId') || null,
    status: cardStatusName(row) as CardStatus,
    assignment: assignmentOf(row),
    assigned: typeof row['assigned'] === 'boolean' ? (row['assigned'] as boolean) : null,
    createdAt: text(row, 'createdAt'),
    customerName: text(row, 'userFullName', 'customerName', 'fullName') || null,
  };
}

function assignmentTypeCode(value: string | number | undefined): number | undefined {
  if (value === 'unassigned' || value === 1 || value === '1') return 1;
  if (value === 'digital' || value === 2 || value === '2') return 2;
  if (value === 'physical' || value === 3 || value === '3') return 3;
  return undefined;
}

function merchantProfile(row: Rec): MerchantProfile {
  return {
    id: id(row),
    businessName: loc(row, 'businessName'),
    category: numberOrNull(row, 'category'),
    categoryName: text(row, 'categoryName'),
    logoUrl: text(row, 'logoUrl') || null,
    coverImageUrl: text(row, 'coverImageUrl') || null,
    description: loc(row, 'description'),
    phone: text(row, 'phone'),
    businessEmail: text(row, 'businessEmail'),
    website: text(row, 'website') || null,
    application: text(row, 'application') || null,
    instagram: text(row, 'instagram') || null,
    facebook: text(row, 'facebook') || null,
    cityId: id(row, 'cityId') || null,
    cityName: loc(row, 'cityName'),
    isCompleted: typeof row['isCompleted'] === 'boolean' ? (row['isCompleted'] as boolean) : null,
  };
}

function offerTerms(input: OfferInput): Rec {
  return {
    nameAr: input.name.ar,
    nameEn: input.name.en,
    descriptionAr: input.description.ar || null,
    descriptionEn: input.description.en || null,
    termsAr: input.terms.ar || null,
    termsEn: input.terms.en || null,
    benefitType: BENEFIT_TYPE_NAME[input.type],
    percentage: input.type === 'percentageDiscount' ? input.percentage : null,
    fixedAmount: input.type === 'fixedDiscount' ? input.fixedAmount : null,
    specialPrice: input.type === 'specialPrice' ? input.specialPrice : null,
    usageLimitType: USAGE_LIMIT_NAME[input.usageLimitType],
    usageLimit: input.usageLimitType === 'unlimited' ? null : input.usageLimit,
    availableFrom: input.availableFrom || null,
    availableUntil: input.availableUntil || null,
    daysOfWeek: input.daysOfWeek || 127,
    startTime: clock(input.startTime ?? ''),
    endTime: clock(input.endTime ?? ''),
    branchIds: input.branchIds.map(num).filter((value): value is number => value !== undefined),
    ...marketingWrite(input),
  };
}

function offer(row: Rec): Offer {
  const statusName = text(row, 'status').toLowerCase();
  const status: Offer['status'] = statusName.includes('stop') ? 'stopped' : statusName.includes('draft') ? 'draft' : 'published';
  const version = (status === 'draft' ? obj(row['draftVersion']) : obj(row['currentVersion'])) ?? obj(row['currentVersion']) ?? obj(row['draftVersion']) ?? row;
  const type = benefitType(version);
  const usageLimitType = knownLimitType(version);
  const audienceName = text(row, 'audience').toLowerCase();
  return {
    id: id(row),
    merchantId: id(row, 'merchantId'),
    status,
    audience: audienceName.includes('future') && !audienceName.includes('current') ? 'futurePeriodsOnly' : 'currentAndFuture',
    appliesToAllPlans: bool(row, 'appliesToAllPlans', 'allPlans', false),
    planIds: idList(row['planIds']),
    name: loc(version, 'name'),
    description: loc(version, 'description'),
    terms: loc(version, 'terms'),
    type,
    percentage: type === 'percentageDiscount' ? numberOrNull(version, 'percentage') : null,
    fixedAmount: type === 'fixedDiscount' ? numberOrNull(version, 'fixedAmount') : null,
    specialPrice: type === 'specialPrice' ? numberOrNull(version, 'specialPrice') : null,
    usageLimitType,
    usageLimit: usageLimitType === 'unlimited' ? null : numberOrNull(version, 'usageLimit'),
    availableFrom: dateOnly(text(version, 'availableFrom')),
    availableUntil: dateOnly(text(version, 'availableUntil')),
    daysOfWeek: numberOrNull(version, 'daysOfWeek') ?? 127,
    startTime: clock(text(version, 'startTime')),
    endTime: clock(text(version, 'endTime')),
    branchIds: idList(version['branchIds']),
    updatedAt: text(row, 'updatedAt', 'createdAt'),
    ...catalogMarks(status === 'draft' ? version : row, version),
    currentVersionNumber: numberOrNull(obj(row['currentVersion']) ?? {}, 'versionNumber'),
    draftVersionNumber: numberOrNull(obj(row['draftVersion']) ?? {}, 'versionNumber'),
  };
}

function offerVersionView(row: Rec): OfferVersionView {
  const type = benefitType(row);
  const usageLimitType = knownLimitType(row);
  const current = bool(row, 'isCurrent', 'current', false);
  const publishedAt = text(row, 'publishedAt') || null;
  const supersededAt = text(row, 'supersededAt') || null;
  return {
    versionNumber: number(row, 'versionNumber'),
    current,
    publishedAt,
    supersededAt,
    name: loc(row, 'name'),
    description: loc(row, 'description'),
    terms: loc(row, 'terms'),
    type,
    percentage: type === 'percentageDiscount' ? numberOrNull(row, 'percentage') : null,
    fixedAmount: type === 'fixedDiscount' ? numberOrNull(row, 'fixedAmount') : null,
    specialPrice: type === 'specialPrice' ? numberOrNull(row, 'specialPrice') : null,
    originalPrice: numberOrNull(row, 'originalPrice'),
    imageUrl: text(row, 'imageUrl') || null,
    usageLimitType,
    usageLimit: usageLimitType === 'unlimited' ? null : numberOrNull(row, 'usageLimit'),
    availableFrom: dateOnly(text(row, 'availableFrom')),
    availableUntil: dateOnly(text(row, 'availableUntil')),
    daysOfWeek: numberOrNull(row, 'daysOfWeek'),
    startTime: clock(text(row, 'startTime')),
    endTime: clock(text(row, 'endTime')),
    branchIds: idList(row['branchIds']),
    categoryId: id(row, 'categoryId') || null,
    categoryName: categoryName(row),
    categoryIsActive: typeof row['categoryIsActive'] === 'boolean' ? (row['categoryIsActive'] as boolean) : null,
    categoryNameSource: text(row, 'categoryNameSource') || (row['categoryId'] != null || text(row, 'categoryNameAr', 'categoryNameEn') ? 'CurrentCategory' : null),
    status: current ? 'current' : supersededAt ? 'previous' : publishedAt ? 'published' : 'draft',
  };
}

function planBenefit(row: Rec): PlanBenefit {
  const type = benefitType(row);
  const usageLimitType = limitType(row);
  return {
    id: id(row, 'id', 'subscriptionPlanBenefitId', 'benefitId'),
    name: loc(row, 'name', 'benefitName', 'title'),
    description: loc(row, 'description'),
    type,
    percentage: type === 'percentageDiscount' ? numberOrNull(row, 'percentage', 'discountPercentage', 'value') : null,
    fixedAmount: type === 'fixedDiscount' ? numberOrNull(row, 'fixedAmount', 'discountAmount', 'amount', 'value') : null,
    specialPrice: type === 'specialPrice' ? numberOrNull(row, 'specialPrice') : null,
    usageLimitType,
    usageLimit: usageLimitType === 'unlimited' ? null : numberOrNull(row, 'usageLimit', 'limit', 'quantity'),
    sortOrder: number(row, 'sortOrder', 'order', 'displayOrder'),
    active: bool(row, 'isActive', 'active', true),
    availableFrom: dateOnly(text(row, 'availableFrom')),
    availableUntil: dateOnly(text(row, 'availableUntil')),
    daysOfWeek: numberOrNull(row, 'daysOfWeek'),
    startTime: clock(text(row, 'startTime')),
    endTime: clock(text(row, 'endTime')),
    eligibleBranchIds: idList(row['eligibleBranchIds']),
    categorySortOrder: numberOrNull(row, 'categorySortOrder'),
    sharedUsageRules: sharedUsageRules(row['sharedUsageRules']),
    ...catalogMarks(row),
  };
}

function catalogOffers(row: Rec): CatalogOffer[] {
  const raw = row['offers'] ?? row['dynamicOffers'] ?? row['eligibleOffers'];
  if (!Array.isArray(raw)) return [];
  return list(raw).map((item) => {
    const benefit = planBenefit(item);
    const statusName = text(item, 'status').toLowerCase();
    const status: CatalogOffer['status'] = statusName.includes('stop') ? 'stopped' : statusName.includes('draft') ? 'draft' : statusName ? 'published' : undefined;
    const audienceName = text(item, 'audience').toLowerCase();
    return {
      id: id(item) || undefined,
      status,
      audience: audienceName ? (audienceName.includes('future') && !audienceName.includes('current') ? 'futurePeriodsOnly' : 'currentAndFuture') : undefined,
      audienceEffectiveAt: text(item, 'audienceEffectiveAt') || null,
      appliesToAllPlans: typeof item['appliesToAllPlans'] === 'boolean' ? (item['appliesToAllPlans'] as boolean) : undefined,
      offerVersionId: id(item, 'offerVersionId') || null,
      versionNumber: numberOrNull(item, 'versionNumber'),
      name: benefit.name,
      description: benefit.description,
      terms: loc(item, 'terms'),
      type: benefit.type,
      usageLimitType: benefit.usageLimitType,
      usageLimit: benefit.usageLimit,
      availableFrom: benefit.availableFrom ?? null,
      availableUntil: benefit.availableUntil ?? null,
      daysOfWeek: benefit.daysOfWeek ?? null,
      startTime: benefit.startTime ?? null,
      endTime: benefit.endTime ?? null,
      eligibleBranchIds: benefit.eligibleBranchIds ?? [],
      originalPrice: benefit.originalPrice ?? null,
      specialPrice: benefit.specialPrice ?? null,
      percentage: benefit.percentage,
      fixedAmount: benefit.fixedAmount,
      imageUrl: benefit.imageUrl ?? null,
      categoryId: benefit.categoryId ?? null,
      categoryName: benefit.categoryName ?? null,
      categoryIsActive: benefit.categoryIsActive ?? null,
      categorySortOrder: benefit.categorySortOrder ?? null,
      sharedUsageRules: benefit.sharedUsageRules ?? [],
    };
  });
}

function asCatalogPlan(mapped: Plan): CatalogPlan {
  return { ...mapped, offers: mapped.offers ?? [] };
}

function sharedUsageRules(value: unknown): SharedUsageRule[] {
  return list(value).map((row) => {
    const usageLimitType = knownLimitType(row) ?? limitType(row);
    return {
      groupId: id(row, 'groupId', 'id'),
      name: loc(row, 'name'),
      usageLimitType,
      usageLimit: usageLimitType === 'unlimited' ? null : numberOrNull(row, 'usageLimit'),
      isActive: bool(row, 'isActive', 'active', true),
    };
  });
}

function benefitBody(item: PlanBenefitInput): Rec {
  return {
    nameAr: item.name.ar,
    nameEn: item.name.en,
    descriptionAr: item.description.ar || null,
    descriptionEn: item.description.en || null,
    benefitType: BENEFIT_TYPE_NAME[item.type],
    percentage: item.type === 'percentageDiscount' ? item.percentage : null,
    fixedAmount: item.type === 'fixedDiscount' ? item.fixedAmount : null,
    specialPrice: item.type === 'specialPrice' ? item.specialPrice ?? null : null,
    usageLimitType: USAGE_LIMIT_NAME[item.usageLimitType],
    usageLimit: item.usageLimitType === 'unlimited' ? null : item.usageLimit,
    availableFrom: item.availableFrom || null,
    availableUntil: item.availableUntil || null,
    daysOfWeek: item.daysOfWeek ?? 127,
    startTime: clock(item.startTime ?? '') || null,
    endTime: clock(item.endTime ?? '') || null,
    eligibleBranchIds: (item.eligibleBranchIds ?? []).map(num).filter((value) => value !== undefined),
    sortOrder: item.sortOrder,
    isActive: item.active,
    ...marketingWrite(item),
  };
}

function sameBenefit(a: PlanBenefit, b: PlanBenefitInput): boolean {
  return JSON.stringify(benefitBody({ ...a, id: a.id })) === JSON.stringify(benefitBody(b));
}

const BENEFIT_STATUSES: BenefitStatus[] = ['available', 'usedToday', 'limitReached', 'unavailable', 'suspended', 'expired'];

/**
 * A period benefit with the Backend balance. On scan results (`strict`) the id used for redemption must be
 * the period benefit id; a row without one is shown but cannot be used.
 */
function periodBenefit(row: Rec, strict: boolean): PeriodBenefit {
  const def = planBenefit(row);
  const periodBenefitId = strict
    ? id(row, 'periodBenefitId', 'subscriptionPeriodBenefitId')
    : id(row, 'periodBenefitId', 'subscriptionPeriodBenefitId', 'id');
  const offerId = id(row, 'offerId') || null;
  const offerVersionId = id(row, 'offerVersionId', 'expectedOfferVersionId', 'currentVersionId') || offerVersionFrom(text(row, 'identifier'));
  const sourceType = text(row, 'sourceType') || (offerId && offerId !== '0' ? 'DynamicOffer' : periodBenefitId && periodBenefitId !== '0' ? 'Guaranteed' : '');
  const offer = sourceType.replace(/[\s_-]+/g, '').toLowerCase() === 'dynamicoffer';
  const canRedeem = row['canRedeem'] === true || row['canUse'] === true;
  const canUse = offer ? canRedeem && !!offerId && offerId !== '0' && !!offerVersionId && offerVersionId !== '0' : canRedeem && !!periodBenefitId && periodBenefitId !== '0';
  const rawStatus = status(row, '', 'statusName', 'status', 'availability');
  const known = BENEFIT_STATUSES.find((item) => item.toLowerCase() === rawStatus.toLowerCase());
  const usageLimitType = knownLimitType(row);
  return {
    periodBenefitId,
    planBenefitId: id(row, 'subscriptionPlanBenefitId', 'planBenefitId') || null,
    name: def.name,
    description: def.description,
    type: def.type,
    percentage: def.percentage,
    fixedAmount: def.fixedAmount,
    specialPrice: def.specialPrice ?? null,
    offerId,
    offerVersionId,
    sourceType,
    sharedUsage: list(row['sharedUsage']).map(sharedUsage).filter((item): item is SharedUsage => !!item),
    usageLimitType,
    usageLimit: usageLimitType && usageLimitType !== 'unlimited' ? numberOrNull(row, 'usageLimit', 'limit') : usageLimitType === 'unlimited' ? null : null,
    used: numberOrNull(row, 'used', 'usedCount', 'usageCount', 'usedQuantity'),
    remaining: usageLimitType === 'unlimited' ? null : numberOrNull(row, 'remaining', 'remainingCount', 'remainingUses', 'remainingQuantity'),
    status: known ?? (canUse ? 'available' : 'unavailable'),
    canUse,
    canRedeem: typeof row['canRedeem'] === 'boolean' ? (row['canRedeem'] as boolean) : canRedeem,
    windowStart: text(row, 'windowStart', 'currentWindowStart') || null,
    windowEnd: text(row, 'windowEnd', 'currentWindowEnd') || null,
    originalPrice: numberOrNull(row, 'originalPrice'),
    imageUrl: text(row, 'imageUrl') || null,
    categoryId: id(row, 'categoryId') || null,
    categoryName: categoryName(row),
    categoryIsActive: typeof row['categoryIsActive'] === 'boolean' ? (row['categoryIsActive'] as boolean) : null,
    limitRenewsOn: text(row, 'limitRenewsOn') || null,
    availableFrom: def.availableFrom ?? null,
    availableUntil: def.availableUntil ?? null,
    daysOfWeek: def.daysOfWeek ?? null,
    startTime: def.startTime ?? null,
    endTime: def.endTime ?? null,
    eligibleBranchIds: def.eligibleBranchIds ?? [],
    categorySortOrder: numberOrNull(row, 'categorySortOrder'),
    terms: loc(row, 'terms'),
    rejectionReason: text(row, 'rejectionReason') || null,
    nextAvailableAt: text(row, 'nextAvailableAt', 'availableAt') || null,
    lastUsedAt: text(row, 'lastUsedAt', 'lastRedeemedAt') || null,
    message: text(row, 'rejectionMessage', 'message', 'reasonMessage', 'unavailableReason') || text(row, 'rejectionReason'),
  };
}

function plan(row: Rec): Plan {
  return {
    id: id(row, 'id', 'subscriptionPlanId'),
    merchantId: id(row, 'merchantId', 'merchantProfileId'),
    merchant: loc(row, 'merchant', 'merchantName'),
    name: loc(row, 'name'),
    description: loc(row, 'description'),
    durationDays: number(row, 'durationDays'),
    price: number(row, 'price'),
    benefits: sortBenefits(list(row['benefits'] ?? row['planBenefits'] ?? row['subscriptionPlanBenefits']).map(planBenefit)),
    offers: catalogOffers(row),
    status: bool(row, 'isActive', 'active', true) ? 'active' : 'inactive',
    assignmentMode: assignmentModeOf(row),
    lowStockThreshold: number(row, 'lowStockThreshold'),
    activeSubscriptions: number(row, 'activeSubscriptions', 'activeSubscriptionsCount'),
    createdAt: text(row, 'createdAt', 'createdOn'),
    cardCoverImageUrl: text(row, 'cardCoverImageUrl') || null,
    primaryColor: text(row, 'primaryColor') || null,
  };
}

function flagAt(sources: Rec[], keys: string[]): boolean | null {
  for (const source of sources) {
    for (const key of keys) {
      if (typeof source[key] === 'boolean') return source[key] as boolean;
    }
  }
  return null;
}

function flagsOf(row: Rec): Eligibility {
  const sources = [row, obj(row['flags']) ?? {}, obj(row['eligibility']) ?? {}, obj(row['card']) ?? {}];
  const read = (keys: string[]) => flagAt(sources, keys);
  const agreement = text(row, 'agreementStatusName').replace(/[\s_-]+/g, '').toLowerCase();
  const agreementCode = numberOrNull(row, 'agreementStatus');
  const suspended = agreement === 'suspended' || agreementCode === 2;
  const terminated = agreement === 'terminated' || agreementCode === 3 || subscriptionStatusName(row) === 'terminated';
  const active = subscriptionStatusName(row) === 'active';
  return {
    canActivate: read(['canActivate']) ?? false,
    canRenew: read(['canRenew']) ?? false,
    canRedeem: read(['canRedeem']) ?? false,
    canSuspend: read(['canSuspend']) ?? (active && !suspended && !terminated),
    canResume: read(['canResume']) ?? suspended,
    canTerminate: read(['canTerminate']) ?? (active && !terminated),
    canBlockCard: read(['canBlockCard']) ?? false,
    canUnblockCard: read(['canUnblockCard', 'canUnblock']) ?? false,
    canBlockAndSuspend: read(['canBlockAndSuspend']) ?? false,
    canReplaceCard: read(['canReplaceCard', 'canReplace']) ?? false,
  };
}

function card(row: Rec): PhysicalCard {
  const plan = loc(row, 'planName', 'plan');
  return {
    id: id(row, 'id', 'cardId', 'subscriptionCardId'),
    cardNumber: text(row, 'cardNumber', 'code', 'cardCode'),
    merchantId: id(row, 'merchantId'),
    merchant: loc(row, 'merchant', 'merchantName', 'businessName'),
    plan: hasLoc(plan) ? plan : null,
    customerName: text(row, 'userFullName', 'customerName', 'fullName') || null,
    customerId: id(row, 'userId', 'customerId') || null,
    subscriptionId: id(row, 'userSubscriptionId', 'subscriptionId') || null,
    status: cardStatusName(row) as CardStatus,
    createdAt: text(row, 'createdAt'),
    activationDate: text(row, 'activatedAt', 'activationDate', 'startsAt') || null,
    expirationDate: text(row, 'endsAt', 'expirationDate', 'endDate') || null,
    batchCode: text(row, 'batchCode', 'batchId'),
    assignment: assignmentOf(row),
    flags: flagsOf(row),
  };
}

function withMerchant(row: PhysicalCard, merchants: Map<string, Loc>): PhysicalCard {
  const merchant = merchants.get(row.merchantId);
  return merchant && !hasLoc(row.merchant) ? { ...row, merchant } : row;
}

function planNames(rows: Rec[]): Map<string, Loc> {
  const names = new Map<string, Loc>();
  rows.forEach((row) => {
    const key = id(row, 'id', 'subscriptionPlanId', 'planId');
    const name = loc(row, 'name', 'planName');
    if (key && hasLoc(name)) names.set(key, name);
  });
  return names;
}

function cardsBySubscription(cards: PhysicalCard[]): Map<string, PhysicalCard[]> {
  const grouped = new Map<string, PhysicalCard[]>();
  cards.forEach((item) => {
    if (!item.subscriptionId) return;
    const rows = grouped.get(item.subscriptionId) ?? [];
    rows.push(item);
    grouped.set(item.subscriptionId, rows);
  });
  return grouped;
}

function paymentsBySubscription(rows: Rec[]): Map<string, number> {
  const totals = new Map<string, number>();
  rows.forEach((row) => {
    const key = id(row, 'userSubscriptionId', 'subscriptionId');
    const amount = numberOrNull(row, 'amount', 'paidAmount');
    if (!key || amount === null) return;
    totals.set(key, (totals.get(key) ?? 0) + amount);
  });
  return totals;
}

function countKeyed(rows: Rec[], keyOf: (row: Rec) => string): Map<string, number> {
  const counts = new Map<string, number>();
  rows.forEach((row) => {
    const key = keyOf(row);
    if (!key || key.startsWith(':') || key.endsWith(':')) return;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  });
  return counts;
}

function subscription(row: Rec): SubscriptionRow {
  const currentPlan = loc(row, 'currentPlanName');
  return {
    id: id(row, 'id', 'userSubscriptionId', 'subscriptionId'),
    planId: id(row, 'subscriptionPlanId', 'planId'),
    customerId: id(row, 'customerId', 'userId'),
    customerName: text(row, 'customerName', 'userFullName', 'fullName'),
    phone: text(row, 'phoneNumber', 'phone'),
    merchantId: id(row, 'merchantId'),
    merchant: loc(row, 'merchant', 'merchantName', 'businessName'),
    plan: loc(row, 'planName', 'plan'),
    planStatus: row['planIsActive'] === false || row['planActive'] === false || row['isPlanActive'] === false ? 'inactive' : 'active',
    cardNumber: text(row, 'cardNumber'),
    cardStatus: explicitCardStatus(row),
    startDate: text(row, 'startDate', 'startsAt'),
    endDate: text(row, 'endDate', 'endsAt'),
    remainingDays: numberOrNull(row, 'remainingDays'),
    paidAmount: numberOrNull(row, 'totalRecordedPayments', 'paidPrice'),
    status: subscriptionStatusOf(row),
    flags: flagsOf(row),
    currentPlan: hasLoc(currentPlan) ? currentPlan : null,
    recordedPrice: numberOrNull(row, 'recordedPrice') ?? (row['totalRecordedPayments'] !== undefined ? numberOrNull(row, 'price') : null),
    recordedDurationDays: numberOrNull(row, 'recordedDurationDays') ?? (row['totalRecordedPayments'] !== undefined ? numberOrNull(row, 'durationDays') : null),
    renewalUnavailableReason: text(row, 'renewalUnavailableReason') || null,
    agreementStatus: text(row, 'agreementStatusName') || agreementStatusName(row),
  };
}

function agreementStatusName(row: Rec): string | null {
  const code = numberOrNull(row, 'agreementStatus');
  if (code === 1) return 'Open';
  if (code === 2) return 'Suspended';
  if (code === 3) return 'Terminated';
  return null;
}

function periods(row: Rec): PaidPeriod[] {
  return list(row['periods']).map((item) => ({
    id: id(item),
    kind: (text(item, 'kind') || periodKindOf(item)) as PaidPeriod['kind'],
    startDate: text(item, 'startDate', 'startsAt'),
    endDate: text(item, 'endDate', 'endsAt'),
    amount: numberOrNull(item, 'totalRecordedPayments', 'recordedPrice', 'paidPrice', 'amount', 'price'),
    ...(Array.isArray(item['benefits']) ? { benefits: list(item['benefits']).map((benefit) => periodBenefit(benefit, false)) } : {}),
  }));
}

function periodKindOf(item: Rec): PaidPeriod['kind'] {
  const status = subscriptionStatusName(item);
  if (status === 'active') return 'current';
  const start = Date.parse(text(item, 'startsAt', 'startDate'));
  if (Number.isFinite(start) && start > Date.now()) return 'future';
  return 'previous';
}

function detail(row: Rec): SubscriptionDetail {
  const base = subscription(row);
  return {
    ...base,
    customer: customer(obj(row['customer']) ?? row),
    card: card(obj(row['card']) ?? row),
    benefits: Array.isArray(row['benefits']) ? list(row['benefits']).map((item) => periodBenefit(item, false)) : null,
    periods: periods(row),
    payments: list(row['payments']).map(payment),
    redemptions: list(row['redemptions']).map(redemption),
    replacements: [],
    activity: list(row['audits'] ?? row['activity']).map((item) => audit(item)),
    reasons: [],
  };
}

function sharedUsage(row: Rec): SharedUsage | null {
  const usageLimitType = knownLimitType(row);
  const usageLimit = numberOrNull(row, 'usageLimit');
  const remainingCount = numberOrNull(row, 'remainingCount', 'remaining');
  if (!usageLimitType || usageLimitType === 'unlimited' || usageLimit === null || remainingCount === null) return null;
  return {
    groupId: id(row, 'groupId') || null,
    periodGroupId: id(row, 'periodGroupId') || null,
    name: loc(row, 'name'),
    usageLimitType,
    usageLimit,
    usedCount: numberOrNull(row, 'usedCount', 'used'),
    remainingCount,
    windowStart: text(row, 'windowStart') || null,
    windowEnd: text(row, 'windowEnd') || null,
  };
}

function pendingSubscription(row: Rec): Payment {
  const pending = subscriptionStatusName(row) === 'pendingPayment' || text(row, 'statusName').replace(/[\s_-]+/g, '').toLowerCase() === 'pendingpayment';
  return {
    id: id(row),
    reference: id(row),
    customerName: text(row, 'userFullName', 'fullName', 'customerName'),
    phone: text(row, 'phoneNumber', 'phone', 'userPhoneNumber'),
    merchant: loc(row, 'businessName', 'merchant'),
    branch: { ar: '', en: '' },
    subscriptionId: id(row),
    plan: loc(row, 'planName', 'plan'),
    planId: id(row, 'subscriptionPlanId', 'planId'),
    cardNumber: '',
    amount: numberOrNull(row, 'recordedPrice'),
    operation: 'activation',
    channel: null,
    status: pending ? 'pending' : 'confirmed',
    performedBy: '',
    date: text(row, 'requestedAt', 'createdAt'),
    canConfirm: pending,
    availableCards: numberOrNull(row, 'availableCards'),
    stockStatus: text(row, 'stockStatus') || null,
    assignmentMode: statedAssignmentMode(row),
  };
}

function operationTypesParam(value: string | number | undefined): string {
  if (value === 'activation') return 'CardActivation';
  if (value === 'paymentConfirmation') return 'PaymentConfirmation';
  if (value === 'renewal') return 'SubscriptionRenewal';
  if (value === 'redemption') return 'BenefitRedemption,DailyRedemption';
  return '';
}

function subscriptionStatusCode(value: string | number | undefined): number | undefined {
  if (value === 'pendingPayment') return 1;
  if (value === 'active') return 2;
  if (value === 'expired') return 3;
  if (value === 'cancelled') return 4;
  if (value === 'terminated') return 5;
  return undefined;
}

function customer(row: Rec): Customer {
  return {
    id: id(row, 'id', 'customerId', 'userId'),
    name: text(row, 'fullName', 'name', 'customerName', 'userFullName'),
    phone: text(row, 'phoneNumber', 'phone'),
    merchants: [loc(row, 'businessName', 'merchant', 'merchantName')].filter((item) => item.ar || item.en),
    subscriptionsCount: numberOrNull(row, 'totalSubscriptionsCount', 'subscriptionsCount'),
    cardsCount: numberOrNull(row, 'totalCardsCount', 'cardsCount'),
    createdAt: text(row, 'createdAt'),
  };
}

function payment(row: Rec): Payment {
  const kind = numberOrNull(row, 'kind');
  const operation = kind === 3 || text(row, 'operation', 'operationType', 'operationName', 'kindName').toLowerCase().includes('renew') ? 'renewal' : 'activation';
  return {
    id: id(row),
    reference: text(row, 'reference', 'referenceNumber', 'id'),
    customerName: text(row, 'customerName', 'fullName'),
    merchant: loc(row, 'merchant', 'merchantName'),
    branch: loc(row, 'branch', 'branchName'),
    subscriptionId: id(row, 'subscriptionId', 'userSubscriptionId'),
    plan: loc(row, 'plan', 'planName'),
    planId: id(row, 'subscriptionPlanId', 'planId') || undefined,
    cardNumber: text(row, 'cardNumber'),
    amount: numberOrNull(row, 'amount', 'paidAmount'),
    assignmentMode: statedAssignmentMode(row),
    operation,
    channel: text(row, 'channel', 'channelName').toLowerCase().includes('digital') ? 'digital' : text(row, 'channel', 'channelName').toLowerCase().includes('cash') ? 'cash' : null,
    status: text(row, 'paymentStatus').toLowerCase() === 'pending' || status(row, '') === 'pending' ? 'pending' : 'confirmed',
    performedBy: text(row, 'recordedByName', 'performedBy', 'cashierName'),
    date: text(row, 'date', 'createdAt', 'paidAt'),
    canConfirm: status(row, 'confirmed') === 'pending',
  };
}

function redemption(row: Rec): Redemption {
  const hasBenefit = !!(text(row, 'benefitName', 'benefitNameAr', 'benefitNameEn') || obj(row['benefit']));
  const benefitRow = obj(row['benefit']) ?? obj(row['periodBenefit']);
  return {
    id: id(row),
    customerName: text(row, 'customerName', 'fullName'),
    merchant: loc(row, 'merchant', 'merchantName'),
    branch: loc(row, 'branch', 'branchName'),
    plan: loc(row, 'plan', 'planName'),
    cardNumber: text(row, 'cardNumber'),
    subscriptionId: id(row, 'subscriptionId', 'userSubscriptionId'),
    benefit: benefitRow ? loc(benefitRow, 'name', 'benefitName') : hasBenefit ? loc(row, 'benefitName', 'benefit') : null,
    benefitType: benefitRow || row['benefitType'] !== undefined || row['benefitTypeName'] !== undefined ? benefitType(benefitRow ?? row) : null,
    at: text(row, 'redeemedAt', 'redeemedOn', 'createdAt', 'at'),
    performedBy: text(row, 'redeemedByName', 'performedByName', 'performedBy', 'cashierName'),
    status: row['isCancelled'] === true || status(row, 'completed') === 'cancelled' ? 'cancelled' : 'completed',
    cancelReason: text(row, 'cancelReason', 'reason') || null,
    canCancel: row['canCancel'] !== undefined || row['isCancellable'] !== undefined ? bool(row, 'canCancel', 'isCancellable', false) : row['isCancelled'] === false,
    sourceType: text(row, 'sourceType') || null,
    offerId: id(row, 'offerId') || null,
    offerVersionId: id(row, 'offerVersionId') || null,
    cardId: id(row, 'cardId', 'subscriptionCardId') || null,
    quantity: numberOrNull(row, 'quantity'),
  };
}

function batch(row: Rec): CardBatch {
  return {
    id: id(row),
    code: text(row, 'code', 'batchCode', 'id'),
    merchant: loc(row, 'merchant', 'merchantName'),
    plan: loc(row, 'plan', 'planName'),
    quantity: number(row, 'quantity', 'count'),
    eligibleForPrint: numberOrNull(row, 'unsoldQuantity', 'eligibleForPrint', 'available'),
    createdAt: text(row, 'createdAt'),
    createdBy: text(row, 'createdByUserId', 'createdBy'),
    exports: numberOrNull(row, 'exports', 'exportCount'),
    lastExportedAt: text(row, 'lastExportedAt') || null,
  };
}

function cashier(row: Rec): CashierAccount {
  const branches = list(row['branches']).map((item) => ({ id: id(item, 'id', 'branchId'), name: loc(item, 'branchName', 'name') }));
  return {
    id: id(row),
    name: text(row, 'fullName', 'name'),
    login: text(row, 'phoneNumber', 'email', 'userName'),
    merchantId: id(row, 'merchantId'),
    merchant: loc(row, 'merchant', 'merchantName'),
    branches,
    accountStatus: row['accountActive'] === true ? 'enabled' : row['accountActive'] === false ? 'disabled' : 'unknown',
    assignmentStatus: row['assignmentActive'] === true ? 'assigned' : row['assignmentActive'] === false ? 'unassigned' : branches.length ? 'assigned' : 'unassigned',
    createdAt: text(row, 'createdAt'),
  };
}

function branchRecord(row: Rec, fallbackMerchant: string): BranchRecord {
  return {
    id: id(row, 'id', 'branchId'),
    merchantId: id(row, 'merchantId', 'merchantProfileId') || fallbackMerchant,
    merchant: loc(row, 'merchant', 'merchantName', 'businessName'),
    name: loc(row, 'branchName', 'name'),
    address: loc(row, 'address'),
    phone: text(row, 'phone', 'phoneNumber'),
    active: bool(row, 'isActive', 'active', true),
  };
}

function audit(row: Rec, directory: NameDirectory = { people: new Map(), branches: new Map() }, merchants: Map<string, Loc> = new Map()): AuditEntry {
  const branch = namedLoc(text(row, 'branchNameAr'), text(row, 'branchNameEn'), directory.branches, id(row, 'branchId'));
  const merchantName = loc(row, 'merchantName');
  const merchant = hasLoc(merchantName) ? merchantName : merchants.get(id(row, 'merchantId')) ?? null;
  const benefit = loc(row, 'benefitName');
  return {
    id: id(row),
    operation: auditOperation(text(row, 'operation', 'action', 'operationType')),
    merchant: hasLoc(merchant) ? merchant : null,
    branch: hasLoc(branch) ? branch : null,
    customerName: text(row, 'customerName') || null,
    cardNumber: text(row, 'cardNumber') || null,
    subscriptionRef: id(row, 'subscriptionId') || null,
    previousStatus: text(row, 'previousStatus') || null,
    newStatus: text(row, 'newStatus', 'status') || null,
    reason: text(row, 'reason') || null,
    performedBy: namedPerson(text(row, 'performedByName', 'performedBy', 'userName'), directory.people, text(row, 'performedByUserId')),
    at: text(row, 'createdAt', 'at'),
    paymentId: id(row, 'paymentId') || null,
    redemptionId: id(row, 'redemptionId') || null,
    categoryId: id(row, 'categoryId') || null,
    benefitName: hasLoc(benefit) ? benefit : null,
    currentPlanName: text(row, 'currentPlanNameAr', 'currentPlanName') || null,
    planName: hasLoc(loc(row, 'planName')) ? loc(row, 'planName') : null,
    sourceType: text(row, 'sourceType') || null,
    offerId: id(row, 'offerId') || null,
    offerVersionId: id(row, 'offerVersionId') || null,
    periodBenefitId: id(row, 'periodBenefitId') || null,
    sourcePlanBenefitId: id(row, 'sourcePlanBenefitId') || null,
    performedByUserId: text(row, 'performedByUserId') || null,
    customerId: text(row, 'customerId') || null,
  };
}

const AUDIT_OPERATION: Record<string, string> = {
  batchcreated: 'generateBatch',
  generatebatch: 'generateBatch',
  batchexported: 'exportBatch',
  exportbatch: 'exportBatch',
  reexportbatch: 'reexportBatch',
  cardgenerated: 'cardGenerated',
  cardactivation: 'activateCard',
  activatecard: 'activateCard',
  paymentconfirmation: 'confirmPayment',
  confirmpayment: 'confirmPayment',
  pendingsubscriptioncancellation: 'cancelPending',
  subscriptionrenewal: 'renewSubscription',
  renewsubscription: 'renewSubscription',
  dailyredemption: 'registerRedemption',
  benefitredemption: 'registerRedemption',
  registerredemption: 'registerRedemption',
  redemptioncancellation: 'cancelRedemption',
  cancelredemption: 'cancelRedemption',
  cardblocking: 'blockCard',
  blockcard: 'blockCard',
  cardreplacement: 'replaceCard',
  replacecard: 'replaceCard',
  cardunblocked: 'unblockCard',
  unblockcard: 'unblockCard',
  subscriptionsuspended: 'suspendSubscription',
  suspendsubscription: 'suspendSubscription',
  subscriptionresumed: 'resumeSubscription',
  resumesubscription: 'resumeSubscription',
  subscriptionterminated: 'terminateSubscription',
  terminatesubscription: 'terminateSubscription',
  externalaccountlinked: 'linkAccount',
  benefitcreated: 'createBenefit',
  benefitupdated: 'updateBenefit',
  benefitactivated: 'activateBenefit',
  benefitdeactivated: 'deactivateBenefit',
  benefitreordered: 'reorderBenefit',
  cardreassigned: 'reassignCard',
  offercreated: 'createOffer',
  offerupdated: 'updateOffer',
  offerpublished: 'publishOffer',
  offerversionpublished: 'publishOfferVersion',
  offerstopped: 'stopOffer',
  offerreactivated: 'reactivateOffer',
  usagepoolcreated: 'createPool',
  usagepoolupdated: 'updatePool',
  usagepoolactivated: 'activatePool',
  usagepooldeactivated: 'deactivatePool',
  usagepoolmemberschanged: 'changePoolMembers',
  createplan: 'createPlan',
  updateplan: 'updatePlan',
  activateplan: 'activatePlan',
  deactivateplan: 'deactivatePlan',
  createcashier: 'createCashier',
  updatecashier: 'updateCashier',
  assignbranches: 'assignBranches',
  enablecashier: 'enableCashier',
  disablecashier: 'disableCashier',
  resetpassword: 'resetPassword',
  createbranch: 'createBranch',
  updatebranch: 'updateBranch',
  blockandsuspend: 'blockAndSuspend',
  categorycreated: 'createCategory',
  categoryupdated: 'updateCategory',
  categoryactivated: 'activateCategory',
  categorydeactivated: 'deactivateCategory',
};

function auditOperation(raw: string): string {
  const key = raw.replace(/[\s_-]/g, '').toLowerCase();
  return AUDIT_OPERATION[key] || 'unknown';
}

function phoneIssue(row: Rec): PhoneIssue {
  return {
    id: id(row) || text(row, 'phoneNumber'),
    phone: text(row, 'phoneNumber', 'phone'),
    kind: (text(row, 'kind', 'issueType') || 'review') as PhoneIssue['kind'],
    accounts: list(row['accounts'] ?? row['customers']).map((item) => ({
      id: id(item),
      name: text(item, 'fullName', 'name'),
      merchant: loc(item, 'merchant', 'merchantName'),
    })),
    note: loc(row, 'note'),
    detectedAt: text(row, 'detectedAt', 'createdAt'),
  };
}

function transactionType(row: Rec): TransactionType {
  const raw = text(row, 'operationTypeName', 'operationType', 'typeName', 'type', 'operation').toLowerCase();
  if (raw.includes('redeem') || raw.includes('redemption') || raw.includes('benefit')) return 'redemption';
  if (raw.includes('renew')) return 'renewal';
  if (raw.includes('confirm') || raw.includes('payment')) return 'paymentConfirmation';
  if (raw.includes('activ')) return 'activation';
  return 'redemption';
}

function positiveId(value: string | null | undefined): number | undefined {
  const parsed = num(value ?? '');
  return parsed !== undefined && parsed > 0 ? parsed : undefined;
}

function transaction(row: Rec): CashierTransaction {
  const type = transactionType(row);
  const hasBenefit = !!(text(row, 'benefitName', 'benefitNameAr', 'benefitNameEn', 'offerName', 'offerNameAr') || obj(row['benefit']) || obj(row['offer']));
  const benefitRow = obj(row['benefit']) ?? obj(row['offer']);
  return {
    id: id(row, 'operationId', 'id'),
    type,
    subscriptionId: id(row, 'subscriptionId', 'userSubscriptionId') || undefined,
    branch: text(row, 'branchNameAr') ? { ar: text(row, 'branchNameAr'), en: text(row, 'branchNameEn', 'branchNameAr') } : loc(row, 'branch', 'branchName'),
    customerName: text(row, 'customerName', 'userFullName', 'fullName'),
    cardNumber: text(row, 'cardNumber'),
    benefit: hasBenefit ? loc(benefitRow ?? row, benefitRow ? 'name' : 'benefitName', benefitRow ? 'offerName' : 'offerName') : null,
    amount: numberOrNull(row, 'recordedPaymentAmount'),
    at: text(row, 'createdAt', 'at', 'date'),
    status: text(row, 'result', 'statusName', 'status').toLowerCase().includes('cancel') ? 'cancelled' : 'completed',
    reference: text(row, 'redemptionId', 'paymentId', 'reference', 'referenceNumber', 'operationId', 'id'),
    paymentId: id(row, 'paymentId') || null,
    redemptionId: id(row, 'redemptionId') || null,
    plan: hasLoc(loc(row, 'planName', 'plan', 'currentPlanName')) ? loc(row, 'planName', 'plan', 'currentPlanName') : null,
    operationType: text(row, 'operationType', 'operationTypeName') || undefined,
  };
}

function imageUrl(value: string): string | null {
  return /^https?:\/\//i.test(value) || value.startsWith('data:image/') ? value : null;
}

function customerQr(cardRow: Rec): string | null {
  if (!customerQrVisible(cardRow)) return null;
  const payload = text(cardRow, 'qrCode');
  return /^[0-9a-f]{16,}$/i.test(payload) ? payload : null;
}

function customerQrVisible(cardRow: Rec): boolean {
  const statusName = cardStatusName(cardRow);
  return statusName === 'active' || statusName === 'expired';
}

function memberCard(cardRow: Rec, subRow: Rec | null): MemberCard {
  const source = subRow ?? cardRow;
  const end = text(source, 'endDate', 'endsAt') || text(cardRow, 'expirationDate', 'endDate', 'endsAt');
  const benefits = list(source['benefits'] ?? cardRow['benefits']);
  return {
    id: id(cardRow, 'id', 'cardId', 'subscriptionCardId') || id(source),
    subscriptionId: (subRow ? id(subRow, 'id', 'subscriptionId', 'userSubscriptionId') : '') || id(cardRow, 'userSubscriptionId', 'subscriptionId') || null,
    planId: id(source, 'planId', 'subscriptionPlanId') || id(cardRow, 'planId', 'subscriptionPlanId') || null,
    cardNumber: text(cardRow, 'cardNumber', 'code', 'cardCode') || text(source, 'cardNumber', 'code'),
    qrImage: customerQrVisible(cardRow) ? imageUrl(text(cardRow, 'qrImageUrl', 'qrImage', 'qrCodeImage', 'qrCodeUrl')) : null,
    qrCode: customerQr(cardRow),
    merchant: loc(source, 'merchant', 'merchantName', 'businessName'),
    merchantLogo: text(source, 'merchantLogo', 'merchantLogoUrl', 'logoUrl', 'logo') || null,
    plan: loc(source, 'plan', 'planName'),
    cardStatus: cardStatusName(cardRow) as CardStatus,
    subscriptionStatus: subRow ? subscriptionStatusOf(subRow) : null,
    startDate: text(source, 'startDate', 'startsAt') || text(cardRow, 'startsAt', 'startDate') || null,
    endDate: end || null,
    remainingDays: numberOrNull(source, 'remainingDays'),
    benefitsCount: number(source, 'benefitsCount') || benefits.length,
    canRenew: flagAt([source, cardRow], ['canRenew']),
    recordedPrice: numberOrNull(source, 'recordedPrice'),
    recordedDurationDays: numberOrNull(source, 'recordedDurationDays'),
    renewalUnavailableReason: text(source, 'renewalUnavailableReason') || text(cardRow, 'renewalUnavailableReason') || null,
    merchantId: id(source, 'merchantId') || id(cardRow, 'merchantId') || null,
    agreementStatus: text(source, 'agreementStatusName') || text(cardRow, 'agreementStatusName') || null,
    requestedAt: text(source, 'requestedAt') || null,
    coverUrl: imageUrl(text(source, 'cardCoverImageUrl') || text(cardRow, 'cardCoverImageUrl')),
    accent: hexColor(text(source, 'primaryColor') || text(cardRow, 'primaryColor')),
    listedPrice: numberOrNull(source, 'price'),
  };
}

function hexColor(value: string): string | null {
  return /^#[0-9a-f]{3,8}$/i.test(value) ? value : null;
}

function memberUsage(row: Rec): MemberUsage {
  const benefitRow = obj(row['benefit']);
  return {
    id: id(row),
    at: text(row, 'createdAt', 'redeemedAt', 'at'),
    benefit: benefitRow ? loc(benefitRow, 'name') : loc(row, 'benefitName', 'benefit'),
    branch: loc(row, 'branch', 'branchName'),
    status: row['isCancelled'] === true || status(row, 'completed') === 'cancelled' ? 'cancelled' : 'completed',
  };
}

function scanStates(item: PhysicalCard | null, sub: SubscriptionRow | null): ScanState[] {
  if (!item) return ['invalid'];
  const allowed: ScanState[] = ['unassigned', 'active', 'notStarted', 'expired', 'blocked', 'suspended', 'replaced', 'terminated', 'disabled', 'revoked'];
  const states = new Set<ScanState>();
  if (allowed.includes(item.status as ScanState) && item.status !== 'active') states.add(item.status as ScanState);
  if (sub && allowed.includes(sub.status as ScanState)) states.add(sub.status as ScanState);
  if (!states.size && item.status === 'active') states.add('active');
  return [...states];
}

/** `readOnly` is for lookups that never redeem: their outcome is always informational. */
function scanResult(row: Rec, query: string, readOnly: boolean): ScanResult {
  const cardSource = obj(row['card']) ?? obj(row['subscriptionCard']) ?? row;
  const item = card(cardSource);
  const subSource = obj(row['subscription']) ?? obj(row['userSubscription']);
  const subId = subSource ? id(subSource, 'id', 'userSubscriptionId') : id(row, 'userSubscriptionId', 'subscriptionId');
  const sub = subId ? { ...subscription(subSource ?? row), id: subId } : null;
  const planSource = obj(row['plan']) ?? obj(row['subscriptionPlan']);
  const rawReason = row['reason'];
  const reason = typeof rawReason === 'number' ? rawReason : typeof rawReason === 'string' && rawReason.trim() && !Number.isNaN(Number(rawReason)) ? Number(rawReason) : null;
  const reasonName = text(row, 'reasonName') || (typeof rawReason === 'string' && reason === null ? rawReason : '');
  const message = text(row, 'message', 'reasonMessage', 'detail');
  const redemptionRow = obj(row['redemption']);
  const redeemedRow = obj(row['redeemedBenefit']) ?? (redemptionRow ? obj(row['benefit']) : null);
  const guaranteedSeen = new Set<string>();
  const guaranteedBenefits = [
    ...list(row['guaranteedBenefits']),
    ...list(row['benefits'] ?? row['availableBenefits'] ?? row['periodBenefits']).filter((benefit) => {
      const source = text(benefit, 'sourceType').replace(/[\s_-]+/g, '').toLowerCase();
      return source !== 'dynamicoffer';
    }),
  ]
    .map((benefit) => periodBenefit(benefit, true))
    .filter((benefit) => {
      const key = benefit.periodBenefitId || `${benefit.name.ar}|${benefit.name.en}`;
      if (guaranteedSeen.has(key)) return false;
      guaranteedSeen.add(key);
      return true;
    });
  const dynamicOffers = list(row['dynamicOffers']).map((benefit) => periodBenefit(benefit, true));
  const seen = new Set<string>();
  const benefits = [...guaranteedBenefits, ...dynamicOffers].filter((benefit) => {
    const key = benefit.offerId && benefit.offerId !== '0' ? `offer:${benefit.offerId}:${benefit.offerVersionId}` : `benefit:${benefit.periodBenefitId}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const selection =
    reason === SELECTION_REQUIRED ||
    reasonName.replace(/[\s_-]+/g, '').toLowerCase() === 'selectionrequired' ||
    (!readOnly && benefits.some((benefit) => benefit.canUse));
  const denied = row['allowed'] === false || row['success'] === false || row['isSuccess'] === false;
  const outcome: ScanResult['outcome'] = readOnly
    ? 'info'
    : selection
      ? 'selectionRequired'
      : denied || reason !== null || !!reasonName
        ? 'notAllowed'
        : 'info';
  const cardPresent = !!item.cardNumber;
  const knownStatus = explicitCardStatus(cardSource) ?? explicitCardStatus(row);
  if (cardPresent && knownStatus) {
    item.status = knownStatus;
  }
  const canRenew = typeof row['canRenew'] === 'boolean' ? (row['canRenew'] as boolean) : sub ? sub.flags.canRenew : null;
  return {
    query: item.cardNumber || query,
    outcome,
    reason,
    reasonName,
    message,
    states: scanStates(cardPresent ? { ...item, status: knownStatus ?? ('' as CardStatus) } : null, sub),
    flags: flagsOf(row),
    messages: message && !readOnly ? [{ code: reasonName || 'INFO', message }] : [],
    card: cardPresent ? item : null,
    subscription: sub,
    plan: planSource ? plan(planSource) : id(row, 'subscriptionPlanId', 'planId') || text(row, 'planName', 'planNameAr') ? plan({ ...row, id: id(row, 'subscriptionPlanId', 'planId'), name: row['planName'], nameAr: row['planNameAr'], nameEn: row['planNameEn'] }) : null,
    customer: obj(row['customer']) ? customer(obj(row['customer']) as Rec) : text(row, 'fullName', 'customerName', 'phoneNumber') ? customer(row) : null,
    endsAt: text(row, 'endsAt', 'endDate'),
    cardStatusKnown: !!knownStatus,
    canRenew,
    renewalUnavailableReason: text(row, 'renewalUnavailableReason') || sub?.renewalUnavailableReason || null,
    remainingDays: numberOrNull(row, 'remainingDays') ?? sub?.remainingDays ?? null,
    guaranteedBenefits,
    dynamicOffers,
    benefits,
    redemption: redemptionRow ? redemption(redemptionRow) : null,
    redeemedBenefit: redeemedRow ? periodBenefit(redeemedRow, false) : null,
  };
}

function categoryName(row: Rec): Loc | null {
  const name = loc(row, 'categoryName');
  return hasLoc(name) ? name : null;
}

function catalogMarks(row: Rec, version?: Rec): Pick<Offer, 'originalPrice' | 'imageUrl' | 'categoryId' | 'categoryName' | 'categoryIsActive'> {
  const source = version ?? row;
  const active = row['categoryIsActive'] ?? source['categoryIsActive'];
  return {
    originalPrice: numberOrNull(row, 'originalPrice') ?? numberOrNull(source, 'originalPrice'),
    imageUrl: text(row, 'imageUrl') || text(source, 'imageUrl') || null,
    categoryId: id(row, 'categoryId') || id(source, 'categoryId') || null,
    categoryName: categoryName(row) ?? categoryName(source),
    categoryIsActive: typeof active === 'boolean' ? active : null,
  };
}

function marketingWrite(input: { originalPrice?: number | null; imageUrl?: string | null; categoryId?: string | null; clearOriginalPrice?: boolean; clearImageUrl?: boolean; clearCategory?: boolean }): Rec {
  const body: Rec = {};
  if (input.clearOriginalPrice) body['clearOriginalPrice'] = true;
  else if (typeof input.originalPrice === 'number') body['originalPrice'] = input.originalPrice;
  if (input.clearImageUrl) body['clearImageUrl'] = true;
  else if (typeof input.imageUrl === 'string' && input.imageUrl.trim()) body['imageUrl'] = input.imageUrl.trim();
  if (input.clearCategory) body['clearCategory'] = true;
  else if (input.categoryId) body['categoryId'] = num(input.categoryId) ?? null;
  return body;
}

function category(row: Rec): SubscriptionCategory {
  return {
    id: id(row),
    merchantId: id(row, 'merchantId'),
    name: loc(row, 'name'),
    description: loc(row, 'description'),
    sortOrder: number(row, 'sortOrder'),
    isActive: row['isActive'] === true,
    imageUrl: text(row, 'imageUrl') || null,
    createdAt: text(row, 'createdAt'),
    updatedAt: text(row, 'updatedAt') || null,
  };
}

function customerRedemptionHistory(row: Rec): CustomerRedemptionHistory {
  return {
    redemptionId: id(row, 'redemptionId', 'id'),
    subscriptionId: id(row, 'subscriptionId'),
    merchant: loc(row, 'merchantName', 'merchant'),
    branch: loc(row, 'branchName', 'branch'),
    plan: loc(row, 'planName', 'plan'),
    benefit: loc(row, 'benefitName', 'benefit'),
    sourceType: text(row, 'sourceType') || null,
    offerId: id(row, 'offerId') || null,
    offerVersionId: id(row, 'offerVersionId') || null,
    cardId: id(row, 'cardId') || null,
    cardNumber: text(row, 'cardNumber') || null,
    originalPrice: numberOrNull(row, 'originalPrice'),
    specialPrice: numberOrNull(row, 'specialPrice'),
    quantity: numberOrNull(row, 'quantity'),
    redeemedAt: text(row, 'redeemedAt', 'redeemedOn'),
    isCancelled: row['isCancelled'] === true,
    cancelledAt: text(row, 'cancelledAt') || null,
  };
}

function customerPaymentHistory(row: Rec): CustomerPaymentHistory {
  return {
    paymentId: id(row, 'paymentId', 'id'),
    subscriptionId: id(row, 'subscriptionId'),
    merchant: loc(row, 'merchantName', 'merchant'),
    plan: loc(row, 'planName', 'plan'),
    branch: loc(row, 'branchName', 'branch'),
    cardId: id(row, 'cardId') || null,
    cardNumber: text(row, 'cardNumber') || null,
    amount: numberOrNull(row, 'amount'),
    operationType: text(row, 'operationType'),
    paidAt: text(row, 'paidAt'),
  };
}

function customerPeriodHistory(row: Rec): CustomerPeriodHistory {
  return {
    subscriptionId: id(row, 'subscriptionId', 'id'),
    subscriptionPeriodId: id(row, 'subscriptionPeriodId') || null,
    merchant: loc(row, 'merchantName', 'merchant'),
    plan: loc(row, 'planName', 'plan'),
    cardId: id(row, 'cardId') || null,
    cardNumber: text(row, 'cardNumber') || null,
    startsAt: text(row, 'startsAt') || null,
    endsAt: text(row, 'endsAt') || null,
    recordedPrice: numberOrNull(row, 'recordedPrice'),
    recordedDurationDays: numberOrNull(row, 'recordedDurationDays'),
    status: text(row, 'statusName', 'status'),
    agreementStatus: text(row, 'agreementStatusName') || null,
    renewedFromSubscriptionId: id(row, 'renewedFromSubscriptionId') || null,
    nextSubscriptionId: id(row, 'nextSubscriptionId') || null,
    payments: list(row['payments']).map(customerPaymentHistory),
  };
}

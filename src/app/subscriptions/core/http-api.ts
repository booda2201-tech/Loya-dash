import { HttpClient, HttpErrorResponse, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, forkJoin, of, throwError } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { TOKEN_KEY, decodeJwt } from '../../core/api/loya';
import { AuthService } from '../../core/services/auth.service';
import { ApiError, ApiErrorCode, ScopeQuery, SubscriptionsApi } from './api';
import { cairoDate } from './dates';
import {
  ActivationInput,
  ActivationQuote,
  ActivationResult,
  AdminOverview,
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
  CustomerLookup,
  Eligibility,
  InventoryPlan,
  ListQuery,
  Loc,
  Lookups,
  MemberCard,
  MemberSubscription,
  MemberUsage,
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
  ReportType,
  ScanResult,
  ScanState,
  SessionProfile,
  SharedUsage,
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
  redemptions: ['redeemedat', 'id'],
  benefitUsage: ['total', 'active', 'periodbenefitid'],
  cardAllocation: ['id', 'createdAt', 'status', 'cardNumber'],
};
const CARD_STATUS_CODE: Record<number, string> = { 1: 'unassigned', 2: 'active', 3: 'expired', 4: 'disabled', 5: 'blocked', 6: 'replaced', 7: 'revoked' };

/** Backend reason code for "several benefits are usable, the cashier must choose one". */
const SELECTION_REQUIRED = 13;

const PHONE_QUERY = /^\+?\d{7,15}$/;

/**
 * Live gateway. Paths and bodies follow docs/loya-backend.openapi.json and docs/FRONTEND_API_CONTRACTS.md.
 * Shared-usage pool management is not called. A missing endpoint is not invented.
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
              : id(row, 'merchantId', 'merchantProfileId') || id(merchantRow, 'id', 'merchantId') || text(jwt, 'merchantId', 'MerchantId', 'merchantProfileId') || this.auth.merchantId || null,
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
    const todayPage = todayDated.set('Page', '1').set('PageSize', '1');
    return forkJoin({
      dashboard: this.get<unknown>('/admin/reports/dashboard', this.dashboardParams(scope)),
      merchants: this.auth.isAdmin ? this.get<unknown>('/Merchants').pipe(catchError(() => of(null))) : of(null),
      payments: this.get<unknown>('/admin/reports/payments', page).pipe(catchError(() => of(null))),
      todayPay: this.get<unknown>('/admin/reports/payments', todayPage).pipe(catchError(() => of(null))),
      operations: this.get<unknown>('/admin/reports/operations', dated).pipe(catchError(() => of(null))),
      redemptions: this.get<unknown>('/admin/reports/redemption-history', page).pipe(catchError(() => of(null))),
      usage: this.get<unknown>('/admin/reports/benefit-usage', page).pipe(catchError(() => of(null))),
    }).pipe(
      map(({ dashboard, payments, todayPay, operations, redemptions, usage, merchants }) => {
        const dash = one(dashboard);
        const metrics = obj(dash['merchantMetrics']) ?? {};
        const population = obj(dash['cards']) ?? {};
        const ops = operations ? one(operations) : null;
        const recent: RecentOperation[] = [
          ...(payments ? reportItems(payments) : []).map((row) => ({
            id: id(row, 'paymentId', 'id'),
            type: paymentKind(text(row, 'kind', 'kindName')),
            at: text(row, 'paidAt', 'paidOn'),
            customerName: text(row, 'customerName', 'customerId') || '—',
            cardNumber: '',
            benefit: null,
            branch: { ar: text(row, 'branchNameAr'), en: text(row, 'branchNameEn', 'branchNameAr') },
            performedBy: text(row, 'recordedByName', 'recordedByUserId'),
            amount: number(row, 'paidAmount'),
          })),
          ...(redemptions ? reportItems(redemptions) : []).map((row) => ({
            id: id(row, 'redemptionId', 'id'),
            type: 'redemption' as TransactionType,
            at: text(row, 'redeemedAt', 'redeemedOn'),
            customerName: text(row, 'customerName', 'customerId') || '—',
            cardNumber: text(row, 'cardNumber'),
            benefit: text(row, 'benefitNameAr')
              ? { ar: text(row, 'benefitNameAr'), en: text(row, 'benefitNameEn', 'benefitNameAr') }
              : text(row, 'offerNameAr')
                ? { ar: text(row, 'offerNameAr'), en: text(row, 'offerNameAr') }
                : null,
            branch: { ar: text(row, 'branchNameAr') || id(row, 'branchId'), en: text(row, 'branchNameEn') || id(row, 'branchId') },
            performedBy: text(row, 'performedByName', 'performedByUserId'),
            amount: null,
          })),
        ]
          .filter((row) => row.at)
          .sort((a, b) => b.at.localeCompare(a.at))
          .slice(0, 10);
        const cardStatuses = (['unassigned', 'active', 'expired', 'blocked', 'disabled', 'replaced', 'revoked'] as CardStatus[]).map((status) => ({
          status,
          count: number(population, `${status}Cards`),
        }));
        return {
          totalRevenue: number(metrics, 'totalRecordedPayments'),
          todayRevenue: todayPay ? number(one(todayPay), 'totalRecordedAmount') : null,
          activeSubscriptions: number(metrics, 'activeSubscriptions'),
          newSubscriptions: ops ? number(ops, 'newSubscriptions') : null,
          renewedSubscriptions: ops ? number(ops, 'renewals') : null,
          expiredSubscriptions: number(metrics, 'expiredSubscriptions'),
          suspendedSubscriptions: number(metrics, 'suspendedSubscriptions'),
          expiringSoon: number(dash, 'expiringSoon'),
          totalCards: number(population, 'totalCards'),
          availableCards: number(population, 'unassignedCards'),
          soldCards: number(population, 'activeCards'),
          todayRedemptions: number(dash, 'todayRedemptions'),
          totalRedemptions: number(metrics, 'totalBenefitRedemptions'),
          pendingRequests: number(metrics, 'pendingPaymentSubscriptions'),
          lowStockPlans: number(metrics, 'lowStockPlans'),
          totalMerchants: merchants === null ? null : list(merchants).length,
          series: [],
          merchants: [],
          branches: ops
            ? groupOps(ops, 'byBranch').map((row) => ({
                name: { ar: row.name, en: row.name },
                revenue: 0,
                subscriptions: row.activations,
                redemptions: row.redemptions,
              }))
            : [],
          cardStatuses,
          benefitUsage: usage
            ? reportItems(usage).map((row) => ({
                name: loc(row, 'name', 'benefitName'),
                type: null,
                count: number(row, 'activeRedemptions'),
              }))
            : [],
          cashiers: ops ? groupOps(ops, 'byCashier') : [],
          recent,
          paymentsOk: payments !== null,
          redemptionsOk: redemptions !== null,
          operationsOk: operations !== null,
          usageOk: usage !== null,
        };
      }),
    );
  }

  cashierOverview(branchId: string): Observable<CashierOverview> {
    let params = new HttpParams();
    if (branchId && branchId !== 'all') params = params.set('branchId', branchId);
    return this.get<unknown>('/cashier/summary', params).pipe(
      map((body) => {
        const row = one(body);
        return {
          activations: number(row, 'cardActivations'),
          renewals: number(row, 'renewals'),
          confirmedPayments: number(row, 'digitalSubscriptionConfirmations'),
          redemptions: number(row, 'redemptions'),
          merchant: { ar: '', en: '' },
          branches: namedBranches(row),
        };
      }),
    );
  }

  // ───────────────────────────── plans & benefits ─────────────────────────────

  private planListPath(): string {
    if (this.auth.isAdmin) return '/subscription-plans/manage';
    if (this.auth.isMerchant) return '/subscription-plans/me';
    return '/cashier/plans';
  }

  /** Benefits come inline when the Backend includes them, otherwise from the plan's benefits endpoint. */
  private withBenefits(row: Rec): Observable<Plan> {
    const mapped = plan(row);
    if (hasBenefits(row) || !mapped.id) {
      return of(mapped);
    }
    return this.get<unknown>(`/subscription-plans/${mapped.id}/benefits`).pipe(
      map((body) => ({ ...mapped, benefits: sortBenefits(list(body).map(planBenefit)) })),
      catchError(() => of(mapped)),
    );
  }

  plans(query: ListQuery): Observable<Page<Plan>> {
    const params = this.auth.isAdmin ? this.merchantParams(query.merchantId) : new HttpParams();
    return this.get<unknown>(this.planListPath(), params).pipe(
      map((body) => {
        let rows = list(body);
        const wanted = query['status'];
        if (wanted === 'active' || wanted === 'inactive') {
          rows = rows.filter((row) => (bool(row, 'isActive', 'active', true) ? 'active' : 'inactive') === wanted);
        }
        const term = (query.search ?? '').trim().toLowerCase();
        if (term) {
          rows = rows.filter((row) => `${text(row, 'nameAr', 'name')} ${text(row, 'nameEn')}`.toLowerCase().includes(term));
        }
        const start = Math.max(0, (query.page - 1) * query.pageSize);
        return { rows: rows.slice(start, start + query.pageSize), total: rows.length };
      }),
      switchMap(({ rows, total }) =>
        (rows.length ? forkJoin(rows.map((row) => this.withBenefits(row))) : of([] as Plan[])).pipe(map((items) => ({ items, total }))),
      ),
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
    const body = {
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
    const save = planId ? this.put(`/subscription-plans/${planId}`, body).pipe(map(() => planId)) : this.post('/subscription-plans', body).pipe(map((res) => id(one(res))));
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
        return existing.pipe(switchMap((current) => this.saveBenefits(savedId, input.benefits, current)));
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
          ...(merchantId !== undefined ? { merchantId } : this.merchantBody()),
        });
      }),
      map(() => ({})),
    );
  }

  // ───────────────────────────── cards & batches ─────────────────────────────

  cards(query: ListQuery): Observable<Page<PhysicalCard>> {
    const search = (query.search ?? '').trim();
    const assignment = assignmentCode(query['assignment']);
    let params = this.merchantParams(query.merchantId);
    const planId = query['planId'];
    if (typeof planId === 'string' && planId && planId !== 'all') {
      const parsed = num(planId);
      if (parsed !== undefined) params = params.set('planId', parsed);
    }
    const statusCode = cardStatusCode(query['status']);
    if (statusCode !== undefined) params = params.set('status', statusCode);
    params = params.set('page', query.page).set('pageSize', query.pageSize);
    if (search) params = params.set('cardNumber', search);
    const path = search || assignment === undefined ? '/subscription-cards/catalog' : '/subscription-cards/inventory/cards';
    if (!search && assignment !== undefined) params = params.set('assignmentType', assignment);
    return this.get<unknown>(path, params).pipe(map((body) => page(body, card)));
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

  override exportCard(cardId: string): Observable<BatchExport> {
    return this.http.get(`${environment.apiUrl}/subscription-cards/${cardId}/export`, { params: { format: 'csv' }, responseType: 'text' }).pipe(
      map((content) => ({ fileName: `card-${cardId}.csv`, content, rows: Math.max(0, content.split('\n').length - 1) })),
      catchError((error) => throwError(() => asError(error))),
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
    return this.get<unknown>('/subscription-offers', params).pipe(map((body) => page(body, offer)));
  }

  override saveOffer(offerId: string | null, input: OfferInput, status: OfferStatusName | null): Observable<OpResult> {
    const terms = offerTerms(input);
    const merchantId = num(input.merchantId);
    if (!offerId) {
      return this.post('/subscription-offers', {
        ...terms,
        ...(merchantId !== undefined ? { merchantId } : this.merchantBody()),
        audience: AUDIENCE_NAME[input.audience],
        appliesToAllPlans: input.appliesToAllPlans,
        planIds: input.planIds.map(num).filter((value) => value !== undefined),
      }).pipe(map(() => ({})));
    }
    const termsCall = status === 'draft' || !status ? this.put(`/subscription-offers/${offerId}`, terms) : this.post(`/subscription-offers/${offerId}/versions`, terms);
    return termsCall.pipe(
      switchMap(() => this.put(`/subscription-offers/${offerId}/audience`, { audience: AUDIENCE_NAME[input.audience] })),
      switchMap(() => this.put(`/subscription-offers/${offerId}/plans`, {
        appliesToAllPlans: input.appliesToAllPlans,
        planIds: input.appliesToAllPlans ? [] : input.planIds.map(num).filter((value) => value !== undefined),
      })),
      map(() => ({})),
    );
  }

  override setOfferStatus(offerId: string, action: 'publish' | 'stop' | 'reactivate'): Observable<OpResult> {
    return this.post(`/subscription-offers/${offerId}/${action}`, {}).pipe(map(() => ({})));
  }

  override offerHistory(offerId: string): Observable<OfferVersionView[]> {
    return this.get<unknown>(`/subscription-offers/${offerId}/versions`).pipe(
      map((body) => list(body).map((row) => ({
        versionNumber: number(row, 'versionNumber'),
        current: bool(row, 'isCurrent', 'current', false),
        publishedAt: text(row, 'publishedAt') || null,
        name: loc(row, 'name'),
      }))),
    );
  }

  override usageGroups(query: ListQuery): Observable<Page<UsageGroup>> {
    let params = this.merchantParams(query.merchantId).set('page', query.page).set('pageSize', query.pageSize);
    const active = query['active'];
    if (active === 'true' || active === 'false') params = params.set('active', active);
    return this.get<unknown>('/subscription-usage-pools', params).pipe(map((body) => page(body, usageGroup)));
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
    return this.get<unknown>('/subscription-card-batches/catalog', this.pageParams(query)).pipe(map((body) => page(body, batch)));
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

  exportBatch(batchId: string, _reexport: boolean): Observable<BatchExport> {
    return this.http.get(`${environment.apiUrl}/subscription-card-batches/${batchId}/export`, { params: { format: 'csv' }, responseType: 'text' }).pipe(
      map((content) => ({ fileName: `batch-${batchId}.csv`, content, rows: Math.max(0, content.split('\n').length - 1) })),
      catchError((error) => throwError(() => asError(error))),
    );
  }

  // ───────────────────────────── subscriptions ─────────────────────────────

  subscriptions(query: ListQuery): Observable<Page<SubscriptionRow>> {
    const path = this.isManager ? '/admin/subscriptions' : '/user-subscriptions/me';
    return this.get<unknown>(path, this.merchantParams(query.merchantId)).pipe(
      map((body) => {
        let rows = list(body).map(subscription);
        const wanted = query['status'];
        const planId = query['planId'];
        if (typeof wanted === 'string' && wanted && wanted !== 'all') rows = rows.filter((row) => row.status === wanted);
        if (typeof planId === 'string' && planId && planId !== 'all') rows = rows.filter((row) => row.planId === planId);
        return clientPage(rows, query, (row) => `${row.customerName} ${row.cardNumber} ${row.phone}`);
      }),
    );
  }

  subscription(subId: string): Observable<SubscriptionDetail> {
    const details = this.get<unknown>(`/user-subscriptions/${subId}/details`).pipe(
      catchError(() => this.get<unknown>(this.isManager ? `/admin/subscriptions/${subId}` : `/user-subscriptions/me/${subId}`)),
    );
    return forkJoin({ body: details, benefits: this.periodBenefits(subId) }).pipe(
      map(({ body, benefits }) => {
        const row = one(body);
        const result = detail(row);
        return { ...result, benefits: result.benefits ?? benefits };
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

  replaceCard(subId: string, newCardNumber: string, reason: string): Observable<OpResult> {
    return this.subscription(subId).pipe(
      switchMap((row) => this.post(`/subscription-cards/${row.card.id}/replace`, { newCardCode: newCardNumber, reason, ...this.merchantBody() })),
      map(() => ({})),
    );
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
          list(body).flatMap((person) => {
            const cards = list(person['cards'] ?? person['subscriptionCards'] ?? person['subscriptions']);
            const who = customer(person);
            return cards.map((row) => ({ ...scanResult(row, text(row, 'cardNumber', 'code'), true), customer: who }));
          }),
        ),
      );
    }
    return this.get<unknown>(`/subscription-cards/code/${encodeURIComponent(value)}`).pipe(map((body) => [scanResult(one(body), value, true)]));
  }

  redeem(input: RedeemInput): Observable<RedeemResult> {
    const offerId = num(input.offerId ?? '');
    const offer = offerId !== undefined;
    return this.post('/subscription-cards/redeem', {
      code: input.code,
      periodBenefitId: offer ? 0 : num(input.periodBenefitId) ?? input.periodBenefitId,
      ...(offer ? { offerId, expectedOfferVersionId: num(input.offerVersionId ?? '') } : {}),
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
            price: chosen?.price ?? 0,
            durationDays: chosen?.durationDays ?? 0,
            newStart: '',
            newEnd: '',
            reasons: row.reasons,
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
        const chosen$ = planRow && hasBenefits(planRow) ? of(plan(planRow)) : planId ? this.plan(planId).pipe(catchError(() => of(plan(planRow ?? {})))) : of(plan(planRow ?? {}));
        return chosen$.pipe(
          map((chosen) => ({
            card: item,
            plan: chosen,
            price: number(row, 'price') || chosen.price,
            durationDays: number(row, 'durationDays') || chosen.durationDays,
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
    const path = this.isManager ? '/admin/subscriptions/customers' : '/cashier/customers';
    const params = this.isManager ? this.merchantParams(query.merchantId) : new HttpParams();
    return this.get<unknown>(path, params).pipe(map((body) => clientPage(list(body).map(customer), query, (row) => `${row.name} ${row.phone}`)));
  }

  customer(customerId: string): Observable<CustomerDetail> {
    return this.customers({ page: 1, pageSize: 500 }).pipe(
      map((result) => {
        const found = result.items.find((row) => row.id === customerId);
        if (!found) {
          throw new ApiError('NOT_FOUND', 'العميل غير موجود.', 404);
        }
        return { ...found, subscriptions: [], cards: [], payments: [], redemptions: [] };
      }),
    );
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
    return this.get<unknown>('/admin/subscriptions/payments', this.merchantParams(query.merchantId)).pipe(
      map((body) => clientPage(list(body).map(payment), query, (row) => `${row.reference} ${row.customerName} ${row.cardNumber}`)),
    );
  }

  pendingPayments(query: ListQuery): Observable<Page<Payment>> {
    let params = this.merchantParams();
    if (query.search) params = params.set('phone', query.search);
    return this.get<unknown>('/user-subscriptions/merchant/pending', params).pipe(
      map((body) => clientPage(list(body).map(pendingSubscription), query, (row) => `${row.reference} ${row.customerName} ${row.plan.ar} ${row.plan.en}`)),
    );
  }

  /** One status of this merchant's subscriptions. 1 pending, 2 active, 3 expired. */
  merchantSubscriptions(status: number): Observable<SubscriptionRow[]> {
    const params = this.merchantParams().set('status', String(status));
    return this.get<unknown>('/user-subscriptions/merchant/pending', params).pipe(map((body) => list(body).map(subscription)));
  }

  confirmPayment(paymentId: string, input?: { idempotencyKey?: string; assignment?: string; cardCode?: string; branchId?: string }): Observable<OpResult> {
    const assignment = input?.assignment === 'Physical' ? 'Physical' : 'Digital';
    return this.post(`/user-subscriptions/${paymentId}/confirm`, {
      branchId: num(input?.branchId || this.scope.branchId),
      assignment,
      ...(assignment === 'Physical' && input?.cardCode ? { cardCode: input.cardCode } : {}),
      idempotencyKey: input?.idempotencyKey,
      ...this.merchantBody(),
    }).pipe(map((body) => ({ message: text(one(body), 'message', 'actionMessage') })));
  }

  redemptions(query: ListQuery): Observable<Page<Redemption>> {
    return this.get<unknown>('/admin/subscriptions/redemptions', this.merchantParams(query.merchantId)).pipe(
      map((body) => clientPage(list(body).map(redemption), query, (row) => `${row.customerName} ${row.cardNumber} ${row.benefit?.ar ?? ''} ${row.benefit?.en ?? ''}`)),
    );
  }

  cancelRedemption(redemptionId: string, reason: string): Observable<OpResult> {
    return this.reason(`/user-subscriptions/redemptions/${redemptionId}/cancel`, reason);
  }

  // ───────────────────────────── cashiers ─────────────────────────────

  cashiers(query: ListQuery): Observable<Page<CashierAccount>> {
    return this.get<unknown>('/cashiers', this.merchantParams(query.merchantId)).pipe(
      map((body) => clientPage(list(body).map(cashier), query, (row) => `${row.name} ${row.login}`)),
    );
  }

  saveCashier(cashierId: string | null, input: CashierInput): Observable<OpResult & TempPassword> {
    const call = cashierId
      ? this.put(`/cashiers/${cashierId}`, { fullName: input.name, phoneNumber: input.login, ...this.merchantBody() })
      : this.post('/cashiers', {
          fullName: input.name,
          phoneNumber: input.login,
          branchIds: input.branchIds.map(num).filter((value) => value !== undefined),
          ...this.merchantBody(),
        });
    return call.pipe(map((body) => ({ tempPassword: text(one(body), 'tempPassword', 'temporaryPassword', 'password') || undefined })));
  }

  assignBranches(cashierId: string, branchIds: string[]): Observable<OpResult> {
    return this.put(`/cashiers/${cashierId}/branches`, {
      branchIds: branchIds.map(num).filter((value) => value !== undefined),
      ...this.merchantBody(),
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
    return this.get<unknown>(`/cashiers/${cashierId}/operations`, this.operationParams(query)).pipe(
      map((body) => page(body, transaction)),
      switchMap((result) => this.withRedemptions(result)),
    );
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
    if (!branchId) {
      if (!this.auth.isMerchant) {
        // UpsertBranchRequest has no merchant field: a branch is created by the merchant account itself.
        return throwError(() => new ApiError('FORBIDDEN', 'إنشاء فرع يتم من حساب التاجر نفسه؛ عقد الـ API الحالي لا يسمح بتحديد التاجر.', 403));
      }
      return this.post('/Branches', fields).pipe(map(() => ({})));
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
        const cardId = id(mine, 'subscriptionCardId');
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
          cardNumber: linked ? text(linked, 'cardNumber') : '',
          qrCode: linked ? customerQr(linked) : null,
          qrImage: linked ? imageUrl(text(linked, 'qrImageUrl', 'qrImage', 'qrCodeImage', 'qrCodeUrl')) : null,
          cardStatus: linked ? (explicitCardStatus(linked) ?? base.cardStatus) : (stated ?? base.cardStatus),
          cardLinked: !!linked || stated !== null,
          cardsUnavailable: cards === undefined,
          subscriptionStatus: subscriptionStatusOf(mine),
          startDate: text(row, 'startDate') || text(mine, 'startsAt') || null,
          endDate: text(row, 'endDate') || text(mine, 'endsAt') || null,
          remainingDays: numberOrNull(row, 'remainingDays'),
          canRenew: flagAt([mine, row], ['canRenew']),
          coverUrl: imageUrl(text(mine, 'cardCoverImageUrl')) ,
          accent: /^#[0-9a-f]{3,8}$/i.test(accent) ? accent : null,
          totalDays: number(row, 'durationDays', 'totalDays') || null,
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
    const offers = catalogOffers(row);
    if (hasBenefits(row)) return of({ ...plan(row), offers });
    const planId = id(row);
    if (!planId) return of({ ...plan(row), offers });
    return this.get<unknown>(`/subscription-plans/${planId}`).pipe(
      map((body) => {
        const detail = one(body);
        return { ...plan(detail), offers: catalogOffers(detail).length ? catalogOffers(detail) : offers };
      }),
      catchError(() => of({ ...plan(row), offers })),
    );
  }

  // ───────────────────────────── reports & logs ─────────────────────────────

  /** Reads the published report routes. Types with no route stay unavailable. */
  report(type: ReportType, query: ListQuery): Observable<ReportResult> {
    const kind: ReportType = type === 'sales' || type === 'revenue' ? 'payments' : type === 'renewals' ? 'branchPerformance' : type;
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
    if (kind === 'cardAllocation') {
      return this.get<unknown>('/admin/reports/cards', params).pipe(map((body) => cardAllocationReport(one(body))));
    }
    if (kind === 'branchPerformance' || kind === 'cashierPerformance') {
      return this.get<unknown>('/admin/reports/operations', params).pipe(map((body) => operationsReport(one(body), kind)));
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
    if (typeof customerId === 'string' && customerId.trim()) {
      params = params.set('CustomerId', customerId.trim());
    }
    return this.get<unknown>('/admin/reports/audits', params).pipe(
      map((body) => page(obj(one(body)['rows']) ?? one(body), audit)),
    );
  }

  phoneIssues(query: ListQuery): Observable<Page<PhoneIssue>> {
    return this.get<unknown>('/Auth/phone-review').pipe(map((body) => clientPage(list(body).map(phoneIssue), query, (row) => `${row.phone} ${row.note.ar}`)));
  }

  myTransactions(query: ListQuery): Observable<Page<CashierTransaction>> {
    return this.get<unknown>('/cashier/operations', this.operationParams(query)).pipe(
      map((body) => page(body, transaction)),
      switchMap((result) => this.withRedemptions(result)),
    );
  }

  /**
   * A cashier operation row has no benefit name and no customer. Details list each redemption on its
   * own, the same way the merchant redemptions table does, and the subscription list has the name.
   * Each redemption row keeps the one gift recorded at that time. Other operation types stay blank.
   */
  private withRedemptions(result: Page<CashierTransaction>): Observable<Page<CashierTransaction>> {
    const ids = [...new Set(result.items.map((item) => item.subscriptionId).filter((value): value is string => !!value))];
    const gifts$ = ids.length
      ? forkJoin(
          ids.map((subId) =>
            this.get<unknown>(`/user-subscriptions/${subId}/details`).pipe(
              map((body) => {
                const row = one(body);
                return { subId, gifts: giftRecords(list(row['redemptions'])), amount: numberOrNull(row, 'paidPrice', 'price') };
              }),
              catchError(() => of({ subId, gifts: [] as GiftRecord[], amount: null as number | null })),
            ),
          ),
        )
      : of([] as { subId: string; gifts: GiftRecord[]; amount: number | null }[]);
    const names$ = forkJoin([1, 2, 3, 4, 5].map((status) => this.merchantSubscriptions(status).pipe(catchError(() => of([] as SubscriptionRow[]))))).pipe(
      map((groups) => {
        const names = new Map<string, string>();
        groups.flat().forEach((row) => {
          if (row.id && row.customerName.trim()) names.set(row.id, row.customerName.trim());
        });
        return names;
      }),
    );
    return forkJoin({ groups: gifts$, names: names$ }).pipe(
      map(({ groups, names }) => {
        const byId = new Map(groups.map((group) => [group.subId, group]));
        const used = new Map<string, Set<number>>();
        return {
          ...result,
          items: result.items.map((item) => {
            const info = item.subscriptionId ? byId.get(item.subscriptionId) : undefined;
            const customerName = item.customerName.trim() || (item.subscriptionId ? names.get(item.subscriptionId) ?? '' : '');
            const amount = item.amount ?? (item.type === 'redemption' ? null : info?.amount ?? null);
            if (item.type !== 'redemption' || !info) {
              return { ...item, customerName, amount };
            }
            const taken = used.get(item.subscriptionId!) ?? new Set<number>();
            used.set(item.subscriptionId!, taken);
            const benefit = takeGift(info.gifts, taken, item.at);
            return { ...item, customerName, amount, ...(benefit ? { benefit } : {}) };
          }),
        };
      }),
    );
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

  private merchant(): number | undefined {
    const fromScope = this.scope.merchantId !== 'all' ? this.scope.merchantId : this.auth.merchantId;
    return fromScope ? num(fromScope) : undefined;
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

  /** Report filters use the names published on `GET /api/admin/reports/*`. */
  private reportQuery(query: ListQuery, type: ReportType): HttpParams {
    let params = this.reportParams({
      merchantId: query.merchantId,
      branchId: query.branchId,
      from: query.from,
      to: query.to,
    }).set('Page', query.page).set('PageSize', query.pageSize);
    const planId = typeof query['planId'] === 'string' ? query['planId'] : '';
    if (planId && planId !== 'all') {
      const parsed = num(planId);
      if (parsed !== undefined) params = params.set('SubscriptionPlanId', parsed);
    }
    const status = query['subscriptionStatus'];
    if ((type === 'subscriptions' || type === 'benefitUsage' || type === 'redemptions') && typeof status === 'string' && status) {
      params = params.set('SubscriptionStatus', status);
    }
    const benefitType = query['benefitType'];
    if ((type === 'benefitUsage' || type === 'redemptions') && typeof benefitType === 'string' && benefitType) {
      params = params.set('BenefitType', benefitType);
    }
    if (type === 'redemptions' && (query['cancelled'] === 'true' || query['cancelled'] === 'false')) {
      params = params.set('IsCancelled', String(query['cancelled']));
    }
    const customerId = query['customerId'];
    if (type === 'subscriptions' && typeof customerId === 'string' && customerId.trim()) {
      params = params.set('CustomerId', customerId.trim());
    }
    const sort = typeof query['sort'] === 'string' ? query['sort'] : '';
    const allowed = REPORT_SORTS[type];
    if (sort && allowed?.includes(sort)) {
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
    const operationType = operationTypeParam(query['type']);
    if (operationType) params = params.set('operationType', operationType);
    return params;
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
  const errors = body['errors'];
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

function asError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (!(error instanceof HttpErrorResponse)) return new ApiError('NETWORK', 'تعذر الاتصال بالخادم.', 0);
  const body = error.error;
  const rawMessage =
    (body && typeof body === 'object' && (problemMessage(body as Rec) || '')) ||
    (typeof body === 'string' && !body.trim().startsWith('<') ? body : '') ||
    '';
  const message = rawMessage || statusMessage(error.status);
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

function reportPage(body: unknown, key = 'rows'): { items: Rec[]; total: number; page: number; pageSize: number } {
  const row = obj(body);
  const nested = row ? obj(row[key]) : null;
  if (!nested) return { items: [], total: 0, page: 1, pageSize: 0 };
  const items = list(nested);
  const total = numberOrNull(nested, 'total', 'totalCount');
  return {
    items,
    total: total ?? items.length,
    page: number(nested, 'page') || 1,
    pageSize: number(nested, 'pageSize') || items.length,
  };
}

function groupOps(body: Rec, key: string): { name: string; activations: number; renewals: number; redemptions: number }[] {
  const rows = Array.isArray(body[key]) ? (body[key] as unknown[]) : [];
  return rows.map((item) => {
    const row = obj(item) ?? {};
    const label = text(row, 'name', 'branchNameAr', 'cashierUserId') || id(row, 'branchId', 'cashierId') || '—';
    return {
      name: label,
      activations: number(row, 'cardActivations', 'newSubscriptions'),
      renewals: number(row, 'renewals'),
      redemptions: number(row, 'redemptions'),
    };
  });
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
  const total = row ? number(row, 'totalCount', 'total', 'count') : 0;
  return { items, total: total || items.length };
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
    amount: number(item, 'paidPrice', 'amount'),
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

function hasBenefits(row: Rec): boolean {
  return Array.isArray(row['benefits']) || Array.isArray(row['planBenefits']) || Array.isArray(row['subscriptionPlanBenefits']);
}

function sortBenefits<T extends { sortOrder: number }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => a.sortOrder - b.sortOrder);
}

function reportColumn(key: string, ar: string, en: string, kind: ReportResult['columns'][number]['kind']) {
  return { key, label: { ar, en }, kind };
}

function recordedPaymentsReport(row: Rec): ReportResult {
  const paged = reportPage(row);
  return {
    note: text(row, 'amountSource') || undefined,
    columns: [
      reportColumn('at', 'تاريخ التسجيل', 'Recorded at', 'date'),
      reportColumn('customer', 'العميل', 'Customer', 'text'),
      reportColumn('kind', 'نوع الدفعة', 'Payment kind', 'loc'),
      reportColumn('branch', 'الفرع', 'Branch', 'text'),
      reportColumn('by', 'سجّلها', 'Recorded by', 'text'),
      reportColumn('amount', 'المبلغ المسجل', 'Recorded amount', 'money'),
    ],
    rows: paged.items.map((item) => ({
      at: text(item, 'paidAt', 'paidOn'),
      customer: text(item, 'customerName', 'customerId'),
      kind: paymentKindLabel(text(item, 'kind')),
      branch: text(item, 'branchNameAr') || id(item, 'branchId'),
      branchId: id(item, 'branchId'),
      by: text(item, 'recordedByName', 'recordedByUserId'),
      amount: number(item, 'paidAmount'),
    })),
    summary: [
      { label: { ar: 'المبلغ المسجل', en: 'Recorded amount' }, value: number(row, 'totalRecordedAmount'), kind: 'money' },
      { label: { ar: 'عدد الدفعات المسجلة', en: 'Recorded payments' }, value: number(row, 'paymentCount'), kind: 'number' },
    ],
    page: paged.page,
    pageSize: paged.pageSize,
    total: paged.total,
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
    { label: { ar: 'فترات نشطة', en: 'Active periods' }, value: number(current, 'activePeriods'), kind: 'number' },
    { label: { ar: 'طلبات بانتظار الدفع', en: 'Pending payment requests' }, value: number(current, 'pendingPeriods'), kind: 'number' },
    { label: { ar: 'فترات منتهية', en: 'Expired periods' }, value: number(current, 'expiredPeriods'), kind: 'number' },
    { label: { ar: 'فترات ملغاة', en: 'Cancelled periods' }, value: number(current, 'cancelledPeriods'), kind: 'number' },
    { label: { ar: 'اتفاقات موقوفة', en: 'Suspended agreements' }, value: number(current, 'suspendedAgreements'), kind: 'number' },
    { label: { ar: 'مشتركون فريدون', en: 'Unique subscribers' }, value: number(current, 'totalUniqueSubscribers'), kind: 'number' },
    { label: { ar: 'اشتراكات جديدة في الفترة', en: 'New subscriptions in period' }, value: number(activity, 'newSubscriptions'), kind: 'number' },
    { label: { ar: 'تجديدات في الفترة', en: 'Renewals in period' }, value: number(activity, 'renewals'), kind: 'number' },
  ];
  if (rate !== null) {
    summary.push({ label: { ar: 'معدل التجديد', en: 'Renewal rate' }, value: rate, kind: 'number' });
  }
  summary.push(
    { label: { ar: 'فترات مؤهلة للتجديد', en: 'Eligible periods' }, value: number(renewal, 'totalEligiblePeriods'), kind: 'number' },
    { label: { ar: 'فترات جددت', en: 'Renewed eligible periods' }, value: number(renewal, 'renewedEligiblePeriods'), kind: 'number' },
    { label: { ar: 'فترات تنتهي قريبًا', en: 'Periods ending soon' }, value: number(expiring, 'periods'), kind: 'number' },
    { label: { ar: 'عملاء تنتهي فتراتهم', en: 'Customers ending soon' }, value: number(expiring, 'customers'), kind: 'number' },
  );
  const notes = [text(obj(row['dates']) ?? {}, 'appliesTo'), text(renewal, 'policy')].filter((item) => item);
  return {
    note: notes.join(' ') || undefined,
    columns: [
      reportColumn('id', 'الفترة', 'Period', 'text'),
      reportColumn('customer', 'العميل', 'Customer', 'text'),
      reportColumn('plan', 'الباقة', 'Plan', 'text'),
      reportColumn('stored', 'حالة الاشتراك المخزنة', 'Stored subscription status', 'loc'),
      reportColumn('effective', 'الحالة الفعلية للاشتراك', 'Effective subscription state', 'loc'),
      reportColumn('starts', 'البداية', 'Starts', 'date'),
      reportColumn('ends', 'النهاية', 'Ends', 'date'),
    ],
    rows: paged.items.map((item) => ({
      id: id(item, 'subscriptionId'),
      customer: text(item, 'customerName', 'userId'),
      plan: text(item, 'planNameAr') || id(item, 'subscriptionPlanId'),
      planId: id(item, 'subscriptionPlanId'),
      stored: statusLoc(text(item, 'storedStatus')),
      effective: statusLoc(text(item, 'effectiveState')),
      starts: text(item, 'startsAt'),
      ends: text(item, 'endsAt'),
    })),
    summary,
    sections: expiringRows.items.length
      ? [
          {
            title: { ar: 'فترات تنتهي خلال المدة', en: 'Periods ending within the window' },
            columns: [
              reportColumn('id', 'الفترة', 'Period', 'text'),
              reportColumn('customer', 'العميل', 'Customer', 'text'),
              reportColumn('plan', 'الباقة', 'Plan', 'text'),
              reportColumn('ends', 'النهاية', 'Ends', 'date'),
            ],
            rows: expiringRows.items.map((item) => ({
              id: id(item, 'subscriptionId'),
              customer: text(item, 'userId', 'customerId'),
              plan: text(item, 'planNameAr') || id(item, 'subscriptionPlanId'),
              planId: id(item, 'subscriptionPlanId'),
              ends: text(item, 'endsAt'),
            })),
          },
        ]
      : undefined,
    page: paged.page,
    pageSize: paged.pageSize,
    total: paged.total,
  };
}

function redemptionHistoryReport(row: Rec): ReportResult {
  const paged = reportPage(row);
  return {
    note: text(row, 'legacyNote') || undefined,
    columns: [
      reportColumn('at', 'التاريخ', 'Date', 'date'),
      reportColumn('customer', 'العميل', 'Customer', 'text'),
      reportColumn('plan', 'الباقة', 'Plan', 'text'),
      reportColumn('benefit', 'الميزة المضمونة', 'Guaranteed benefit', 'loc'),
      reportColumn('offer', 'العرض الديناميكي', 'Dynamic offer', 'text'),
      reportColumn('qty', 'الكمية', 'Quantity', 'number'),
      reportColumn('branch', 'الفرع', 'Branch', 'text'),
      reportColumn('by', 'نفّذها', 'Performed by', 'text'),
      reportColumn('cancelled', 'الإلغاء', 'Cancellation', 'loc'),
      reportColumn('reason', 'سبب الإلغاء', 'Cancellation reason', 'text'),
    ],
    rows: paged.items.map((item) => {
      const legacy = item['legacyUnassigned'] === true;
      const benefitAr = text(item, 'benefitNameAr');
      const benefitEn = text(item, 'benefitNameEn');
      const benefit: Loc = benefitAr || benefitEn
        ? { ar: benefitAr || benefitEn, en: benefitEn || benefitAr }
        : legacy
          ? { ar: 'استفادة قديمة غير منسوبة', en: 'Legacy redemption with no benefit' }
          : { ar: '—', en: '—' };
      return {
        at: text(item, 'redeemedAt', 'redeemedOn'),
        customer: text(item, 'customerName', 'customerId'),
        plan: text(item, 'planNameAr', 'planNameEn') || id(item, 'subscriptionPlanId'),
        planId: id(item, 'subscriptionPlanId'),
        benefit,
        offer: text(item, 'offerNameAr'),
        qty: number(item, 'quantity'),
        branch: text(item, 'branchNameAr') || id(item, 'branchId'),
        branchId: id(item, 'branchId'),
        by: text(item, 'performedByName', 'performedByUserId'),
        cancelled: cancelledLoc(item['isCancelled']),
        reason: text(item, 'cancellationReason'),
      };
    }),
    summary: [{ label: { ar: 'سجلات الاستبدال', en: 'Redemption records' }, value: paged.total, kind: 'number' }],
    page: paged.page,
    pageSize: paged.pageSize,
    total: paged.total,
  };
}

function benefitUsageReport(row: Rec): ReportResult {
  const guaranteed = reportPage(row);
  const offers = reportPage(row, 'offerRows');
  const shared = Array.isArray(row['sharedGroups']) ? (row['sharedGroups'] as unknown[]) : [];
  return {
    note: text(row, 'grouping') || undefined,
    title: { ar: 'المزايا المضمونة', en: 'Guaranteed benefits' },
    columns: [
      reportColumn('name', 'الميزة', 'Benefit', 'text'),
      reportColumn('plan', 'الباقة', 'Plan', 'text'),
      reportColumn('type', 'النوع', 'Type', 'loc'),
      reportColumn('active', 'استبدالات سارية', 'Active redemptions', 'number'),
      reportColumn('cancelled', 'استبدالات ملغاة', 'Cancelled redemptions', 'number'),
      reportColumn('customers', 'عملاء فريدون', 'Unique customers', 'number'),
      reportColumn('usage', 'كمية الاستخدام', 'Usage quantity', 'number'),
      reportColumn('days', 'أيام استخدام', 'Usage days', 'number'),
    ],
    rows: guaranteed.items.map((item) => ({
      name: text(item, 'nameAr', 'nameEn'),
      plan: text(item, 'planNameAr') || id(item, 'subscriptionPlanId'),
      planId: id(item, 'subscriptionPlanId'),
      branchId: id(item, 'branchId'),
      type: benefitLabel(text(item, 'benefitType')),
      active: number(item, 'activeRedemptions'),
      cancelled: number(item, 'cancelledRedemptions'),
      customers: number(item, 'uniqueCustomers'),
      usage: number(item, 'usageCount'),
      days: number(item, 'distinctUsageDays'),
    })),
    summary: [
      { label: { ar: 'استبدالات سارية', en: 'Active redemptions' }, value: number(row, 'activeRedemptions'), kind: 'number' },
      { label: { ar: 'استبدالات ملغاة', en: 'Cancelled redemptions' }, value: number(row, 'cancelledRedemptions'), kind: 'number' },
      { label: { ar: 'عملاء فريدون', en: 'Unique customers' }, value: number(row, 'uniqueCustomers'), kind: 'number' },
      { label: { ar: 'كمية الاستخدام', en: 'Usage quantity' }, value: number(row, 'usageCount'), kind: 'number' },
      { label: { ar: 'أيام استخدام مختلفة', en: 'Distinct usage days' }, value: number(row, 'distinctUsageDays'), kind: 'number' },
    ],
    sections: [
      {
        title: { ar: 'العروض الديناميكية', en: 'Dynamic offers' },
        columns: [
          reportColumn('name', 'العرض', 'Offer', 'text'),
          reportColumn('active', 'استبدالات سارية', 'Active redemptions', 'number'),
          reportColumn('cancelled', 'استبدالات ملغاة', 'Cancelled redemptions', 'number'),
          reportColumn('customers', 'عملاء فريدون', 'Unique customers', 'number'),
          reportColumn('usage', 'كمية الاستخدام', 'Usage quantity', 'number'),
        ],
        rows: offers.items.map((item) => ({
          name: text(item, 'nameAr', 'nameEn'),
          branchId: id(item, 'branchId'),
          active: number(item, 'activeRedemptions'),
          cancelled: number(item, 'cancelledRedemptions'),
          customers: number(item, 'uniqueCustomers'),
          usage: number(item, 'usageCount'),
        })),
      },
      {
        title: { ar: 'حد المجموعة المشتركة', en: 'Shared group allowance' },
        note: {
          ar: 'حد واحد لكل مجموعة. الاستهلاك لا يُجمع مع عدد الاستبدالات.',
          en: 'One allowance per group. Consumed usage is not added to redemption counts.',
        },
        columns: [
          reportColumn('name', 'المجموعة', 'Group', 'text'),
          reportColumn('limitType', 'نوع الحد', 'Limit type', 'loc'),
          reportColumn('allowance', 'الحد', 'Allowance', 'number'),
          reportColumn('consumed', 'المستهلك', 'Consumed', 'number'),
        ],
        rows: shared.map((entry) => {
          const item = obj(entry) ?? {};
          const allowance = numberOrNull(item, 'usageLimit');
          const record: Record<string, string | number | Loc> = {
            name: text(item, 'nameAr') || id(item, 'groupId', 'periodGroupId'),
            limitType: limitLabel(text(item, 'usageLimitType')),
            consumed: number(item, 'consumed'),
          };
          if (allowance !== null) record['allowance'] = allowance;
          return record;
        }),
      },
    ],
    page: guaranteed.page,
    pageSize: guaranteed.pageSize,
    total: Math.max(guaranteed.total, offers.total),
  };
}

function cardAllocationReport(row: Rec): ReportResult {
  const current = obj(row['current']) ?? {};
  const activity = obj(row['activity']) ?? {};
  const paged = reportPage(row);
  return {
    noteKey: 'reports.note.allocation',
    note: text(obj(row['dates']) ?? {}, 'appliesTo') || undefined,
    columns: [
      reportColumn('card', 'رقم الكارت', 'Card number', 'text'),
      reportColumn('plan', 'الباقة', 'Plan', 'text'),
      reportColumn('status', 'حالة الكارت', 'Card status', 'loc'),
      reportColumn('stored', 'الحالة المخزنة للكارت', 'Stored card status', 'loc'),
      reportColumn('effective', 'الحالة الفعلية للكارت', 'Effective card status', 'loc'),
      reportColumn('created', 'تاريخ الإنشاء', 'Created', 'date'),
    ],
    rows: paged.items.map((item) => ({
      card: text(item, 'cardNumber'),
      plan: text(item, 'planNameAr') || id(item, 'subscriptionPlanId'),
      planId: id(item, 'subscriptionPlanId'),
      status: statusLoc(text(item, 'status')),
      stored: statusLoc(text(item, 'storedStatus')),
      effective: statusLoc(text(item, 'effectiveStatus')),
      created: text(item, 'createdAt'),
    })),
    summary: [
      { label: { ar: 'إجمالي الكروت', en: 'Total cards' }, value: number(current, 'totalCards'), kind: 'number' },
      { label: { ar: 'كروت غير مخصصة', en: 'Unassigned cards' }, value: number(current, 'unassignedCards'), kind: 'number' },
      { label: { ar: 'كروت نشطة', en: 'Active cards' }, value: number(current, 'activeCards'), kind: 'number' },
      { label: { ar: 'كروت منتهية', en: 'Expired cards' }, value: number(current, 'expiredCards'), kind: 'number' },
      { label: { ar: 'كروت محظورة', en: 'Blocked cards' }, value: number(current, 'blockedCards'), kind: 'number' },
      { label: { ar: 'كروت مولدة في الفترة', en: 'Cards generated in period' }, value: number(activity, 'generatedCards'), kind: 'number' },
      { label: { ar: 'تفعيلات بيع', en: 'Sale activations' }, value: number(activity, 'saleActivations'), kind: 'number' },
    ],
    page: paged.page,
    pageSize: paged.pageSize,
    total: paged.total,
  };
}

function operationsReport(row: Rec, type: ReportType): ReportResult {
  const groups = Array.isArray(row[type === 'cashierPerformance' ? 'byCashier' : 'byBranch'])
    ? (row[type === 'cashierPerformance' ? 'byCashier' : 'byBranch'] as unknown[])
    : [];
  return {
    note: text(obj(row['dates']) ?? {}, 'appliesTo') || undefined,
    columns: [
      reportColumn('name', type === 'cashierPerformance' ? 'الكاشير' : 'الفرع', type === 'cashierPerformance' ? 'Cashier' : 'Branch', 'text'),
      reportColumn('activations', 'تفعيلات كروت', 'Card activations', 'number'),
      reportColumn('digital', 'تأكيدات رقمية', 'Digital confirmations', 'number'),
      reportColumn('fresh', 'اشتراكات جديدة', 'New subscriptions', 'number'),
      reportColumn('renewals', 'تجديدات', 'Renewals', 'number'),
      reportColumn('redemptions', 'استبدالات', 'Redemptions', 'number'),
    ],
    rows: groups.map((entry) => {
      const item = obj(entry) ?? {};
      const branchId = id(item, 'branchId');
      const cashierUserId = text(item, 'cashierUserId');
      const cashierId = id(item, 'cashierId');
      const unspecified = item['unspecifiedBranch'] === true;
      return {
        name: unspecified ? '' : type === 'cashierPerformance' ? cashierUserId || cashierId : branchId,
        branchId,
        cashierUserId,
        cashierId,
        unspecified: unspecified ? 1 : 0,
        activations: number(item, 'cardActivations'),
        digital: number(item, 'digitalSubscriptionConfirmations'),
        fresh: number(item, 'newSubscriptions'),
        renewals: number(item, 'renewals'),
        redemptions: number(item, 'redemptions'),
      };
    }),
    summary: [
      { label: { ar: 'تفعيلات كروت', en: 'Card activations' }, value: number(row, 'cardActivations'), kind: 'number' },
      { label: { ar: 'تأكيدات رقمية', en: 'Digital confirmations' }, value: number(row, 'digitalSubscriptionConfirmations'), kind: 'number' },
      { label: { ar: 'اشتراكات جديدة', en: 'New subscriptions' }, value: number(row, 'newSubscriptions'), kind: 'number' },
      { label: { ar: 'تجديدات', en: 'Renewals' }, value: number(row, 'renewals'), kind: 'number' },
      { label: { ar: 'استبدالات', en: 'Redemptions' }, value: number(row, 'redemptions'), kind: 'number' },
    ],
  };
}

function inventoryReport(rows: InventoryPlan[]): ReportResult {
  return {
    noteKey: 'reports.note.inventory',
    columns: [
      reportColumn('plan', 'الباقة', 'Plan', 'text'),
      reportColumn('available', 'المتاح', 'Available', 'number'),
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
      { label: { ar: 'كروت متاحة', en: 'Available cards' }, value: rows.reduce((sum, item) => sum + item.availableCards, 0), kind: 'number' },
      { label: { ar: 'طلبات معلقة', en: 'Pending requests' }, value: rows.reduce((sum, item) => sum + item.pendingRequests, 0), kind: 'number' },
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

function assignmentModeOf(row: Rec): 'both' | 'digitalOnly' | 'physicalOnly' {
  const name = text(row, 'assignmentModeName').toLowerCase();
  if (name.includes('digital')) return 'digitalOnly';
  if (name.includes('physical')) return 'physicalOnly';
  const code = numberOrNull(row, 'assignmentMode');
  if (code === 2) return 'digitalOnly';
  if (code === 3) return 'physicalOnly';
  return 'both';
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
    availableCards: number(row, 'availableCards'),
    assignedDigital: number(row, 'assignedDigitalCards'),
    assignedPhysical: number(row, 'assignedPhysicalCards'),
    stockStatus: text(row, 'stockStatus'),
    lowStockThreshold: number(row, 'lowStockThreshold'),
    pendingRequests: number(row, 'pendingSubscriptionRequests'),
    pendingWithoutStock: number(row, 'pendingRequestsWithoutAvailableStock'),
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
  };
}

function offer(row: Rec): Offer {
  const version = obj(row['currentVersion']) ?? obj(row['draftVersion']) ?? row;
  const type = benefitType(version);
  const usageLimitType = limitType(version);
  const statusName = text(row, 'status').toLowerCase();
  const audienceName = text(row, 'audience').toLowerCase();
  return {
    id: id(row),
    merchantId: id(row, 'merchantId'),
    status: statusName.includes('stop') ? 'stopped' : statusName.includes('draft') ? 'draft' : 'published',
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
  };
}

function catalogOffers(row: Rec): CatalogOffer[] {
  const raw = row['offers'] ?? row['dynamicOffers'] ?? row['eligibleOffers'];
  if (!Array.isArray(raw)) return [];
  return list(raw).map((item) => {
    const benefit = planBenefit(item);
    return {
      name: benefit.name,
      description: benefit.description,
      type: benefit.type,
      usageLimitType: benefit.usageLimitType,
      usageLimit: benefit.usageLimit,
      availableFrom: benefit.availableFrom ?? null,
      availableUntil: benefit.availableUntil ?? null,
      daysOfWeek: benefit.daysOfWeek ?? null,
      startTime: benefit.startTime ?? null,
      endTime: benefit.endTime ?? null,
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
  const rawStatus = status(row, '', 'statusName', 'status', 'availability');
  const canUse = (bool(row, 'canUse', 'canRedeem', false) || bool(row, 'isAvailable', 'available', false)) && !!periodBenefitId;
  const known = BENEFIT_STATUSES.find((item) => item.toLowerCase() === rawStatus.toLowerCase());
  return {
    periodBenefitId,
    planBenefitId: id(row, 'subscriptionPlanBenefitId', 'planBenefitId') || null,
    name: def.name,
    description: def.description,
    type: def.type,
    percentage: def.percentage,
    fixedAmount: def.fixedAmount,
    specialPrice: def.specialPrice ?? null,
    offerId: id(row, 'offerId') || null,
    offerVersionId: id(row, 'offerVersionId', 'expectedOfferVersionId', 'currentVersionId') || offerVersionFrom(text(row, 'identifier')),
    sourceType: text(row, 'sourceType') || (id(row, 'offerId') ? 'DynamicOffer' : 'Guaranteed'),
    sharedUsage: list(row['sharedUsage']).map(sharedUsage),
    usageLimitType: def.usageLimitType,
    usageLimit: def.usageLimit,
    used: number(row, 'used', 'usedCount', 'usageCount', 'usedQuantity'),
    remaining: def.usageLimitType === 'unlimited' ? null : numberOrNull(row, 'remaining', 'remainingCount', 'remainingUses', 'remainingQuantity'),
    status: known ?? (canUse ? 'available' : 'unavailable'),
    canUse,
    windowStart: text(row, 'windowStart', 'currentWindowStart') || null,
    windowEnd: text(row, 'windowEnd', 'currentWindowEnd') || null,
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
    status: bool(row, 'isActive', 'active', true) ? 'active' : 'inactive',
    assignmentMode: assignmentModeOf(row),
    lowStockThreshold: number(row, 'lowStockThreshold'),
    activeSubscriptions: number(row, 'activeSubscriptions', 'activeSubscriptionsCount'),
    createdAt: text(row, 'createdAt', 'createdOn'),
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
  return {
    id: id(row, 'id', 'cardId', 'subscriptionCardId'),
    cardNumber: text(row, 'cardNumber', 'code', 'cardCode'),
    merchantId: id(row, 'merchantId'),
    merchant: loc(row, 'merchant', 'merchantName'),
    plan: text(row, 'planName', 'planNameAr', 'planNameEn') || obj(row['plan']) ? loc(row, 'plan', 'planName') : null,
    customerName: text(row, 'customerName', 'fullName') || null,
    customerId: id(row, 'customerId') || null,
    subscriptionId: id(row, 'subscriptionId', 'userSubscriptionId') || null,
    status: cardStatusName(row) as CardStatus,
    createdAt: text(row, 'createdAt'),
    activationDate: text(row, 'activationDate', 'activatedAt') || null,
    expirationDate: text(row, 'expirationDate', 'endDate') || null,
    batchCode: text(row, 'batchCode', 'batchId'),
    assignment: assignmentOf(row),
    flags: flagsOf(row),
  };
}

function subscription(row: Rec): SubscriptionRow {
  return {
    id: id(row, 'id', 'userSubscriptionId', 'subscriptionId'),
    planId: id(row, 'subscriptionPlanId', 'planId'),
    customerId: id(row, 'customerId', 'userId'),
    customerName: text(row, 'customerName', 'userFullName', 'fullName'),
    phone: text(row, 'phoneNumber', 'phone'),
    merchantId: id(row, 'merchantId'),
    merchant: loc(row, 'merchant', 'merchantName', 'businessName'),
    plan: loc(row, 'plan', 'planName'),
    planStatus: row['planIsActive'] === false || row['planActive'] === false || row['isPlanActive'] === false ? 'inactive' : 'active',
    cardNumber: text(row, 'cardNumber', 'code'),
    cardStatus: cardStatusName(row) as CardStatus,
    startDate: text(row, 'startDate', 'startsAt'),
    endDate: text(row, 'endDate', 'endsAt'),
    remainingDays: number(row, 'remainingDays'),
    paidAmount: number(row, 'paidAmount', 'amount', 'price'),
    status: subscriptionStatusOf(row),
    flags: flagsOf(row),
  };
}

function periods(row: Rec): PaidPeriod[] {
  return list(row['periods']).map((item) => ({
    id: id(item),
    kind: (text(item, 'kind') || 'previous') as PaidPeriod['kind'],
    startDate: text(item, 'startDate'),
    endDate: text(item, 'endDate'),
    amount: number(item, 'amount', 'price'),
    ...(Array.isArray(item['benefits']) ? { benefits: list(item['benefits']).map((benefit) => periodBenefit(benefit, false)) } : {}),
  }));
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
    activity: list(row['audits'] ?? row['activity']).map(audit),
    reasons: [],
  };
}

function sharedUsage(row: Rec): SharedUsage {
  return {
    name: loc(row, 'name'),
    usageLimitType: limitType(row),
    usageLimit: number(row, 'usageLimit'),
    usedCount: number(row, 'usedCount', 'used'),
    remainingCount: number(row, 'remainingCount', 'remaining'),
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
    amount: number(row, 'price', 'amount'),
    operation: 'activation',
    channel: 'digital',
    status: pending ? 'pending' : 'confirmed',
    performedBy: '',
    date: text(row, 'requestedAt', 'createdAt'),
    canConfirm: pending,
  };
}

function operationTypeParam(value: string | number | undefined): string {
  if (value === 'activation') return 'CardActivation';
  if (value === 'paymentConfirmation') return 'PaymentConfirmation';
  if (value === 'renewal') return 'SubscriptionRenewal';
  if (value === 'redemption') return 'BenefitRedemption';
  return '';
}

function customer(row: Rec): Customer {
  return {
    id: id(row, 'id', 'customerId', 'userId'),
    name: text(row, 'fullName', 'name', 'customerName', 'userFullName'),
    phone: text(row, 'phoneNumber', 'phone'),
    merchants: [loc(row, 'merchant', 'merchantName')].filter((item) => item.ar || item.en),
    subscriptionsCount: number(row, 'subscriptionsCount'),
    cardsCount: number(row, 'cardsCount'),
    createdAt: text(row, 'createdAt'),
  };
}

function payment(row: Rec): Payment {
  const operation = text(row, 'operation', 'operationType', 'operationName').toLowerCase().includes('renew') ? 'renewal' : 'activation';
  return {
    id: id(row),
    reference: text(row, 'reference', 'referenceNumber', 'id'),
    customerName: text(row, 'customerName', 'fullName'),
    merchant: loc(row, 'merchant', 'merchantName'),
    branch: loc(row, 'branch', 'branchName'),
    subscriptionId: id(row, 'subscriptionId', 'userSubscriptionId'),
    plan: loc(row, 'plan', 'planName'),
    cardNumber: text(row, 'cardNumber', 'code'),
    amount: number(row, 'amount', 'price'),
    operation,
    channel: text(row, 'channel', 'channelName').toLowerCase().includes('digital') ? 'digital' : 'cash',
    status: status(row, 'confirmed') === 'pending' ? 'pending' : 'confirmed',
    performedBy: text(row, 'performedBy', 'cashierName'),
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
    cardNumber: text(row, 'cardNumber', 'code'),
    subscriptionId: id(row, 'subscriptionId', 'userSubscriptionId'),
    benefit: benefitRow ? loc(benefitRow, 'name', 'benefitName') : hasBenefit ? loc(row, 'benefitName', 'benefit') : null,
    benefitType: benefitRow || row['benefitType'] !== undefined || row['benefitTypeName'] !== undefined ? benefitType(benefitRow ?? row) : null,
    at: text(row, 'createdAt', 'redeemedAt', 'at'),
    performedBy: text(row, 'performedBy', 'cashierName'),
    status: status(row, 'completed') === 'cancelled' ? 'cancelled' : 'completed',
    cancelReason: text(row, 'cancelReason', 'reason') || null,
    canCancel: bool(row, 'canCancel', 'isCancellable', false),
  };
}

function batch(row: Rec): CardBatch {
  return {
    id: id(row),
    code: text(row, 'code', 'batchCode', 'id'),
    merchant: loc(row, 'merchant', 'merchantName'),
    plan: loc(row, 'plan', 'planName'),
    quantity: number(row, 'quantity', 'count'),
    eligibleForPrint: number(row, 'eligibleForPrint', 'available'),
    createdAt: text(row, 'createdAt'),
    createdBy: text(row, 'createdBy'),
    exports: number(row, 'exports', 'exportCount'),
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
    accountStatus: bool(row, 'isEnabled', 'isActive', true) ? 'enabled' : 'disabled',
    assignmentStatus: branches.length ? 'assigned' : 'unassigned',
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

function audit(row: Rec): AuditEntry {
  return {
    id: id(row),
    operation: auditOperation(text(row, 'operation', 'action', 'operationType')),
    merchant: loc(row, 'merchant', 'merchantName'),
    branch: loc(row, 'branch', 'branchName'),
    customerName: text(row, 'customerName', 'customerId') || null,
    cardNumber: text(row, 'cardNumber', 'code') || null,
    subscriptionRef: id(row, 'subscriptionId') || null,
    previousStatus: text(row, 'previousStatus') || null,
    newStatus: text(row, 'newStatus', 'status') || null,
    reason: text(row, 'reason') || null,
    performedBy: text(row, 'performedBy', 'performedByUserId', 'userName'),
    at: text(row, 'createdAt', 'at'),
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

interface GiftRecord {
  at: number;
  benefit: Loc;
}

/** One row per redemption, same as the merchant table. Cancelled gifts are left out. */
function giftRecords(rows: Rec[]): GiftRecord[] {
  return rows
    .filter((row) => !bool(row, 'isCancelled', 'cancelled', false))
    .map((row) => {
      const benefit = loc(row, 'benefitName');
      if (!benefit.ar && !benefit.en) return null;
      const at = Date.parse(text(row, 'redeemedAt', 'createdAt'));
      return { at: Number.isNaN(at) ? 0 : at, benefit };
    })
    .filter((row): row is GiftRecord => !!row)
    .sort((a, b) => a.at - b.at);
}

/** The unused gift recorded at the same moment as this operation. A distant gift is left for its own row. */
function takeGift(gifts: GiftRecord[], used: Set<number>, atIso: string): Loc | null {
  const at = Date.parse(atIso);
  if (Number.isNaN(at)) return null;
  let best = -1;
  let bestDelta = Number.POSITIVE_INFINITY;
  gifts.forEach((gift, index) => {
    if (used.has(index) || gift.at === 0) return;
    const delta = Math.abs(gift.at - at);
    if (delta < bestDelta) {
      bestDelta = delta;
      best = index;
    }
  });
  // Same redemption is written twice within a few seconds. Anything further belongs to another row.
  if (best < 0 || bestDelta > 2 * 60 * 1000) return null;
  used.add(best);
  return gifts[best].benefit;
}

function transaction(row: Rec): CashierTransaction {
  const type = transactionType(row);
  const hasBenefit = !!(text(row, 'benefitName', 'benefitNameAr', 'benefitNameEn') || obj(row['benefit']));
  return {
    id: id(row, 'operationId', 'id'),
    type,
    subscriptionId: id(row, 'subscriptionId', 'userSubscriptionId') || undefined,
    branch: text(row, 'branchNameAr') ? { ar: text(row, 'branchNameAr'), en: text(row, 'branchNameEn', 'branchNameAr') } : loc(row, 'branch', 'branchName'),
    customerName: text(row, 'customerName', 'fullName'),
    cardNumber: text(row, 'cardNumber', 'code'),
    benefit: hasBenefit ? loc(obj(row['benefit']) ?? row, obj(row['benefit']) ? 'name' : 'benefitName') : null,
    amount: numberOrNull(row, 'amount'),
    at: text(row, 'createdAt', 'at', 'date'),
    status: status(row, 'completed') === 'cancelled' ? 'cancelled' : 'completed',
    reference: text(row, 'reference', 'referenceNumber', 'id'),
  };
}

function imageUrl(value: string): string | null {
  return /^https?:\/\//i.test(value) || value.startsWith('data:image/') ? value : null;
}

function customerQr(cardRow: Rec): string | null {
  const statusName = cardStatusName(cardRow);
  if (statusName !== 'active' && statusName !== 'expired') return null;
  const payload = text(cardRow, 'qrCode');
  return /^[0-9a-f]{16,}$/i.test(payload) ? payload : null;
}

function memberCard(cardRow: Rec, subRow: Rec | null): MemberCard {
  const source = subRow ?? cardRow;
  const end = text(source, 'endDate') || text(cardRow, 'expirationDate', 'endDate');
  const benefits = list(source['benefits'] ?? cardRow['benefits']);
  return {
    id: id(cardRow, 'id', 'cardId', 'subscriptionCardId') || id(source),
    subscriptionId: (subRow ? id(subRow, 'id', 'subscriptionId', 'userSubscriptionId') : '') || id(cardRow, 'userSubscriptionId', 'subscriptionId') || null,
    planId: id(source, 'planId', 'subscriptionPlanId') || id(cardRow, 'planId', 'subscriptionPlanId') || null,
    cardNumber: text(cardRow, 'cardNumber', 'code', 'cardCode') || text(source, 'cardNumber', 'code'),
    qrImage: imageUrl(text(cardRow, 'qrImageUrl', 'qrImage', 'qrCodeImage', 'qrCodeUrl')),
    qrCode: customerQr(cardRow),
    merchant: loc(source, 'merchant', 'merchantName', 'businessName'),
    merchantLogo: text(source, 'merchantLogo', 'merchantLogoUrl', 'logoUrl', 'logo') || null,
    plan: loc(source, 'plan', 'planName'),
    cardStatus: cardStatusName(cardRow) as CardStatus,
    subscriptionStatus: subRow ? subscriptionStatusOf(subRow) : null,
    startDate: text(source, 'startDate') || null,
    endDate: end || null,
    remainingDays: numberOrNull(source, 'remainingDays'),
    benefitsCount: number(source, 'benefitsCount') || benefits.length,
    canRenew: flagAt([source, cardRow], ['canRenew']),
  };
}

function memberUsage(row: Rec): MemberUsage {
  const benefitRow = obj(row['benefit']);
  return {
    id: id(row),
    at: text(row, 'createdAt', 'redeemedAt', 'at'),
    benefit: benefitRow ? loc(benefitRow, 'name') : loc(row, 'benefitName', 'benefit'),
    branch: loc(row, 'branch', 'branchName'),
    status: status(row, 'completed') === 'cancelled' ? 'cancelled' : 'completed',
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
  const benefits = [
    ...list(row['benefits'] ?? row['availableBenefits'] ?? row['periodBenefits']),
    ...list(row['guaranteedBenefits']),
    ...list(row['dynamicOffers']),
  ].map((benefit) => periodBenefit(benefit, true));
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
  return {
    query: item.cardNumber || query,
    outcome,
    reason,
    reasonName,
    message,
    states: scanStates(cardPresent ? item : null, sub),
    flags: flagsOf(row),
    messages: message && !readOnly ? [{ code: reasonName || 'INFO', message }] : [],
    card: cardPresent ? item : null,
    subscription: sub,
    plan: planSource ? plan(planSource) : text(row, 'planName', 'planNameAr') ? plan({ ...row, id: id(row, 'subscriptionPlanId', 'planId'), name: row['planName'], nameAr: row['planNameAr'], nameEn: row['planNameEn'] }) : null,
    customer: obj(row['customer']) ? customer(obj(row['customer']) as Rec) : text(row, 'fullName', 'customerName') ? customer(row) : null,
    endsAt: text(row, 'endsAt', 'endDate'),
    benefits,
    redemption: redemptionRow ? redemption(redemptionRow) : null,
    redeemedBenefit: redeemedRow ? periodBenefit(redeemedRow, false) : null,
  };
}

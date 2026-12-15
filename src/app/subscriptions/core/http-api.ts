import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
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
  CardBatch,
  CardStatus,
  CashierAccount,
  CashierInput,
  CashierOverview,
  CashierTransaction,
  Customer,
  CustomerDetail,
  CustomerLookup,
  Eligibility,
  ListQuery,
  Loc,
  Lookups,
  MemberCard,
  MemberSubscription,
  MemberUsage,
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

/** Shown when the OpenAPI file has the call but no response schema, so the screen stays honest. */
const OPEN_FLAGS: Eligibility = {
  canActivate: true,
  canRenew: true,
  canRedeem: true,
  canSuspend: true,
  canResume: true,
  canTerminate: true,
  canBlockCard: true,
  canUnblockCard: true,
  canBlockAndSuspend: true,
  canReplaceCard: true,
};

/**
 * Numeric enum values sent to the Backend, in the order the specification lists them (the API's other
 * enums start at 1). Responses are read by name first (`benefitTypeName`, strings), numbers last.
 * Kept in one place so a different numbering only changes these two tables.
 */
const BENEFIT_TYPE_CODE: Record<BenefitType, number> = { percentageDiscount: 1, fixedDiscount: 2, freeQuantity: 3 };
const USAGE_LIMIT_CODE: Record<UsageLimitType, number> = { unlimited: 1, daily: 2, weekly: 3, monthly: 4, perSubscription: 5 };

/** Backend reason code for "several benefits are usable, the cashier must choose one". */
const SELECTION_REQUIRED = 13;

const PHONE_QUERY = /^\+?\d{7,15}$/;

/**
 * Live gateway. Paths and request bodies come from docs/loya-subscription.openapi.json and the
 * multi-benefit specification. Response bodies are not described there, so records are read by the
 * field names the requests already use (and a few obvious aliases). A missing endpoint is not invented.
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
      switchMap((profile) => (role === 'cashier' ? this.completeCashier(profile) : of(profile))),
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
          catchError(() => of([] as Rec[])),
        ),
      ),
    ).pipe(map((perMerchant) => perMerchant.flat()));
  }

  /**
   * `/Auth/me` has no documented response, so a cashier's merchant and branch names may be missing.
   * They are completed from the cashier's own plans and its merchant's branch list; branches stay limited
   * to the ones assigned to the cashier whenever the Backend reports them.
   */
  private completeCashier(profile: SessionProfile): Observable<SessionProfile> {
    const needsMerchant = !profile.merchantId || !hasLoc(profile.merchant);
    const plans$ = needsMerchant ? this.get<unknown>('/cashier/plans').pipe(catchError(() => of([]))) : of([]);
    return plans$.pipe(
      map((plans) => {
        const rows = list(plans);
        const ids = new Set(rows.map((row) => id(row, 'merchantId', 'merchantProfileId') || id(obj(row['merchant']) ?? {}, 'id')).filter(Boolean));
        const merchantId = profile.merchantId || (ids.size === 1 ? [...ids][0] : null);
        const owned = rows.find((row) => !merchantId || (id(row, 'merchantId', 'merchantProfileId') || id(obj(row['merchant']) ?? {}, 'id')) === merchantId);
        const merchant = hasLoc(profile.merchant) ? profile.merchant : owned ? merchantName(owned, obj(owned['merchant']) ?? {}) : profile.merchant;
        return { ...profile, merchantId, merchant };
      }),
      switchMap((next) => {
        const unnamed = next.branches.some((branch) => !hasLoc(branch.name));
        if (!next.merchantId || (next.branches.length && !unnamed)) return of(next);
        return this.get<unknown>(`/Branches/merchant/${next.merchantId}`).pipe(
          map((body) => {
            const rows = list(body).map((row) => branchRecord(row, next.merchantId as string));
            const named = (branchId: string, name: Loc) => (hasLoc(name) ? name : rows.find((row) => row.id === branchId)?.name ?? name);
            const branches = next.branches.length
              ? next.branches.map((branch) => ({ id: branch.id, name: named(branch.id, branch.name) }))
              : rows.filter((row) => row.active).map((row) => ({ id: row.id, name: row.name }));
            const merchant = hasLoc(next.merchant) ? next.merchant : rows.find((row) => hasLoc(row.merchant))?.merchant ?? next.merchant;
            return { ...next, branches, merchant };
          }),
          catchError(() => of(next)),
        );
      }),
    );
  }

  lookups(): Observable<Lookups> {
    const admin = this.auth.isAdmin;
    const cashierMerchant = this.scope.merchantId !== 'all' ? this.scope.merchantId : this.auth.merchantId;
    const merchants$: Observable<unknown> = admin ? this.get<unknown>('/Merchants').pipe(catchError(() => of([]))) : of([]);
    return merchants$.pipe(
      switchMap((merchants) =>
        forkJoin({
          merchants: of(merchants),
          branches: admin
            ? this.branchesOfMerchants(list(merchants).map((row) => id(row)))
            : this.auth.isMerchant
              ? this.get<unknown>('/Branches/me').pipe(catchError(() => of([])))
              : cashierMerchant
                ? this.branchesOfMerchants([cashierMerchant])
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
    const params = this.merchantParams(scope.merchantId);
    return forkJoin({
      subscriptions: this.get<unknown>('/admin/subscriptions', params).pipe(catchError(() => of([]))),
      payments: this.get<unknown>('/admin/subscriptions/payments', params).pipe(catchError(() => of([]))),
      redemptions: this.get<unknown>('/admin/subscriptions/redemptions', params).pipe(catchError(() => of([]))),
      cards: this.get<unknown>('/subscription-cards', params).pipe(catchError(() => of([]))),
    }).pipe(
      map(({ subscriptions, payments, redemptions, cards }) => {
        const inRange = (at: string) => {
          const day = at ? cairoDate(new Date(at)) : '';
          return (!scope.from || day >= scope.from) && (!scope.to || day <= scope.to);
        };
        const subs = list(subscriptions).map(subscription);
        const pays = list(payments).map(payment).filter((row) => row.status === 'confirmed' && inRange(row.date));
        const reds = list(redemptions).map(redemption).filter((row) => row.status === 'completed' && inRange(row.at));
        const cardRows = list(cards).map(card);
        const today = cairoDate();
        const dayOf = (at: string) => (at ? cairoDate(new Date(at)) : '');

        const byMerchant = new Map<string, { name: Loc; revenue: number; subscriptions: number; redemptions: number }>();
        for (const row of subs) {
          const key = row.merchant.ar || row.merchantId;
          const current = byMerchant.get(key) ?? { name: row.merchant, revenue: 0, subscriptions: 0, redemptions: 0 };
          current.subscriptions += row.status === 'active' ? 1 : 0;
          byMerchant.set(key, current);
        }
        const byBranch = new Map<string, { name: Loc; revenue: number; subscriptions: number; redemptions: number }>();
        const branchRow = (name: Loc) => {
          const key = name.ar || name.en;
          const current = byBranch.get(key) ?? { name, revenue: 0, subscriptions: 0, redemptions: 0 };
          byBranch.set(key, current);
          return current;
        };
        pays.forEach((row) => {
          const branch = branchRow(row.branch);
          branch.revenue += row.amount;
          branch.subscriptions += row.operation === 'activation' ? 1 : 0;
          const merchant = byMerchant.get(row.merchant.ar);
          if (merchant) merchant.revenue += row.amount;
        });
        reds.forEach((row) => {
          branchRow(row.branch).redemptions += 1;
          const merchant = byMerchant.get(row.merchant.ar);
          if (merchant) merchant.redemptions += 1;
        });

        const usage = new Map<string, { name: Loc; type: BenefitType | null; count: number }>();
        reds.forEach((row) => {
          const name = row.benefit ?? { ar: '—', en: '—' };
          const key = `${name.ar}|${name.en}|${row.benefitType ?? ''}`;
          const current = usage.get(key) ?? { name, type: row.benefitType, count: 0 };
          current.count += 1;
          usage.set(key, current);
        });

        const cashiers = new Map<string, { name: string; activations: number; renewals: number; redemptions: number }>();
        const cashierRow = (name: string) => {
          const current = cashiers.get(name) ?? { name, activations: 0, renewals: 0, redemptions: 0 };
          cashiers.set(name, current);
          return current;
        };
        pays.filter((row) => row.performedBy).forEach((row) => (row.operation === 'renewal' ? cashierRow(row.performedBy).renewals++ : cashierRow(row.performedBy).activations++));
        reds.filter((row) => row.performedBy).forEach((row) => cashierRow(row.performedBy).redemptions++);

        const statusCount = new Map<CardStatus, number>();
        cardRows.forEach((row) => statusCount.set(row.status, (statusCount.get(row.status) ?? 0) + 1));

        const recent: RecentOperation[] = [
          ...pays.map((row) => ({
            id: row.id,
            type: row.operation as TransactionType,
            at: row.date,
            customerName: row.customerName,
            cardNumber: row.cardNumber,
            benefit: null,
            branch: row.branch,
            performedBy: row.performedBy,
            amount: row.amount,
          })),
          ...reds.map((row) => ({
            id: row.id,
            type: 'redemption' as TransactionType,
            at: row.at,
            customerName: row.customerName,
            cardNumber: row.cardNumber,
            benefit: row.benefit,
            branch: row.branch,
            performedBy: row.performedBy,
            amount: null,
          })),
        ]
          .sort((a, b) => b.at.localeCompare(a.at))
          .slice(0, 10);

        return {
          totalRevenue: pays.reduce((sum, row) => sum + row.amount, 0),
          todayRevenue: pays.filter((row) => dayOf(row.date) === today).reduce((sum, row) => sum + row.amount, 0),
          activeSubscriptions: subs.filter((row) => row.status === 'active').length,
          newSubscriptions: pays.filter((row) => row.operation === 'activation').length,
          renewedSubscriptions: pays.filter((row) => row.operation === 'renewal').length,
          expiredSubscriptions: subs.filter((row) => row.status === 'expired').length,
          suspendedSubscriptions: subs.filter((row) => row.status === 'suspended').length,
          expiringSoon: subs.filter((row) => row.status === 'active' && row.remainingDays > 0 && row.remainingDays <= 7).length,
          totalCards: cardRows.length,
          availableCards: cardRows.filter((row) => row.status === 'unassigned').length,
          soldCards: cardRows.filter((row) => row.status !== 'unassigned' && row.status !== 'disabled').length,
          todayRedemptions: reds.filter((row) => dayOf(row.at) === today).length,
          totalRedemptions: reds.length,
          series: [],
          merchants: [...byMerchant.values()],
          branches: [...byBranch.values()],
          cardStatuses: [...statusCount.entries()].map(([cardStatus, count]) => ({ status: cardStatus, count })),
          benefitUsage: [...usage.values()].sort((a, b) => b.count - a.count),
          cashiers: [...cashiers.values()].sort((a, b) => b.redemptions + b.activations - (a.redemptions + a.activations)),
          recent,
        };
      }),
    );
  }

  cashierOverview(branchId: string): Observable<CashierOverview> {
    const params = branchId && branchId !== 'all' ? new HttpParams().set('branchId', branchId) : new HttpParams();
    return this.get<unknown>('/cashier/summary', params).pipe(
      map((body) => {
        const row = one(body);
        return {
          activations: number(row, 'activations', 'activationsCount', 'todayActivations'),
          renewals: number(row, 'renewals', 'renewalsCount', 'todayRenewals'),
          confirmedPayments: number(row, 'confirmedPayments', 'paymentConfirmations', 'confirmedPaymentsCount'),
          redemptions: number(row, 'redemptions', 'redemptionsCount', 'todayRedemptions'),
          merchant: loc(row, 'merchantName', 'merchant'),
          branches: list(row['branches']).map((item) => ({ id: id(item, 'id', 'branchId'), name: loc(item, 'branchName', 'name') })),
        };
      }),
      catchError(() =>
        this.get<unknown>('/cashier/operations', this.pageParams({ branchId })).pipe(
          map((body) => {
            const rows = list(body).map(transaction);
            const today = cairoDate();
            const todays = rows.filter((row) => row.at && cairoDate(new Date(row.at)) === today && row.status === 'completed');
            const count = (type: TransactionType) => todays.filter((row) => row.type === type).length;
            return {
              activations: count('activation'),
              renewals: count('renewal'),
              confirmedPayments: count('paymentConfirmation'),
              redemptions: count('redemption'),
              merchant: loc(one(body), 'merchantName', 'merchant'),
              branches: [],
            };
          }),
        ),
      ),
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
        if (before && sameBenefit(before, item)) {
          return null;
        }
        return { item, call: this.put(`/subscription-plans/${planId}/benefits/${item.id}`, benefitBody(item)) };
      })
      .filter((row): row is { item: PlanBenefitInput; call: Observable<unknown> } => !!row);
    if (!calls.length) {
      return of({});
    }
    return forkJoin(
      calls.map(({ item, call }) =>
        call.pipe(
          map(() => null),
          catchError((error: ApiError) => of(`${item.name.ar || item.name.en}: ${error.message}`)),
        ),
      ),
    ).pipe(
      switchMap((failures) => {
        const failed = failures.filter((row): row is string => !!row);
        if (failed.length) {
          return throwError(() => new ApiError('CONFLICT', `تم حفظ الباقة، لكن تعذر حفظ ${failed.length} من المزايا:\n${failed.join('\n')}`, 409));
        }
        return of({});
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
          ...(merchantId !== undefined ? { merchantId } : this.merchantBody()),
        });
      }),
      map(() => ({})),
    );
  }

  // ───────────────────────────── cards & batches ─────────────────────────────

  cards(query: ListQuery): Observable<Page<PhysicalCard>> {
    return this.get<unknown>('/subscription-cards', this.merchantParams(query.merchantId)).pipe(
      map((body) => {
        let rows = list(body).map(card);
        const wanted = query['status'];
        if (typeof wanted === 'string' && wanted && wanted !== 'all') rows = rows.filter((row) => row.status === wanted);
        return clientPage(rows, query, (row) => `${row.cardNumber} ${row.customerName ?? ''}`);
      }),
    );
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

  generateBatch(input: { merchantId: string; planId: string; quantity: number }): Observable<CardBatch> {
    return this.post('/subscription-card-batches', {
      subscriptionPlanId: num(input.planId),
      quantity: input.quantity,
      merchantId: num(input.merchantId),
      idempotencyKey: crypto.randomUUID(),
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
   * The cashier scan. The Backend may register the only eligible benefit by itself (no further request
   * is sent), or answer SelectionRequired with the benefits to choose from. Answers that come back as an
   * HTTP error but still carry a reason are read as a normal outcome.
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
    return this.post('/subscription-cards/redeem', {
      code: input.code,
      periodBenefitId: num(input.periodBenefitId) ?? input.periodBenefitId,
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
    return this.post('/subscription-cards/activate', {
      code: input.cardNumber,
      fullName: input.customerName,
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
        const rows = list(body).map(customer);
        return { found: rows.length > 0, customer: rows[0] ?? null, conflict: rows.length > 1, message: null };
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
    return this.get<unknown>('/user-subscriptions/merchant/pending', this.merchantParams()).pipe(
      map((body) => clientPage(list(body).map(payment), query, (row) => row.reference)),
    );
  }

  confirmPayment(paymentId: string): Observable<OpResult> {
    return this.post(`/user-subscriptions/${paymentId}/confirm`, { branchId: num(this.scope.branchId), ...this.merchantBody() }).pipe(map(() => ({})));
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
    return this.get<unknown>(`/cashiers/${cashierId}/operations`, this.pageParams(query)).pipe(map((body) => page(body, transaction)));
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
      cards: this.get<unknown>('/subscription-cards/me').pipe(catchError(() => of([]))),
      subs: this.get<unknown>('/user-subscriptions/me').pipe(catchError(() => of([]))),
    }).pipe(
      map(({ cards, subs }) => {
        const subRows = list(subs);
        const cardRows = list(cards);
        const subFor = (row: Rec) => {
          const subId = id(row, 'userSubscriptionId', 'subscriptionId');
          const number = text(row, 'cardNumber', 'code');
          return subRows.find((item) => (subId && id(item) === subId) || (number && text(item, 'cardNumber', 'code') === number)) ?? null;
        };
        if (cardRows.length) {
          return cardRows.map((row) => memberCard(row, subFor(row)));
        }
        return subRows.map((row) => memberCard(obj(row['card']) ?? row, row));
      }),
    );
  }

  mySubscription(subId: string): Observable<MemberSubscription> {
    const details = this.get<unknown>(`/user-subscriptions/me/${subId}/details`).pipe(catchError(() => this.get<unknown>(`/user-subscriptions/me/${subId}`)));
    return forkJoin({ body: details, benefits: this.periodBenefits(subId) }).pipe(
      map(({ body, benefits }) => {
        const row = one(body);
        const cardRow = obj(row['card']) ?? obj(row['subscriptionCard']) ?? row;
        const base = memberCard(cardRow, row);
        const inline = Array.isArray(row['benefits']) ? list(row['benefits']).map((item) => periodBenefit(item, false)) : null;
        const historyRaw = row['redemptions'] ?? row['usageHistory'] ?? row['history'];
        return {
          ...base,
          subscriptionId: base.subscriptionId ?? subId,
          totalDays: number(row, 'totalDays', 'durationDays') || null,
          benefits: inline ?? benefits,
          periods: periods(row),
          history: Array.isArray(historyRaw) ? list(historyRaw).map(memberUsage) : null,
        };
      }),
    );
  }

  // ───────────────────────────── reports & logs ─────────────────────────────

  /** Only reports that can be built from existing list endpoints; the others have no endpoint yet. */
  report(type: ReportType, query: ListQuery): Observable<ReportResult> {
    if (type !== 'benefitUsage') {
      return throwError(() => new ApiError('UNKNOWN', 'التقرير ده لسه مش موجود في عقد الـ API.', 404));
    }
    return this.redemptions({ ...query, page: 1, pageSize: 100000 }).pipe(
      map(({ items }) => {
        const inRange = (at: string) => {
          const day = at ? cairoDate(new Date(at)) : '';
          return (!query.from || day >= query.from) && (!query.to || day <= query.to);
        };
        const groups = new Map<string, { benefit: Loc; kind: string; plan: Loc; merchant: Loc; completed: number; cancelled: number }>();
        items.filter((row) => inRange(row.at)).forEach((row) => {
          const benefit = row.benefit ?? { ar: '—', en: '—' };
          const key = `${row.plan.ar}|${benefit.ar}|${benefit.en}`;
          const current = groups.get(key) ?? { benefit, kind: row.benefitType ?? '—', plan: row.plan, merchant: row.merchant, completed: 0, cancelled: 0 };
          if (row.status === 'completed') current.completed += 1;
          else current.cancelled += 1;
          groups.set(key, current);
        });
        const rows = [...groups.values()].sort((a, b) => b.completed - a.completed);
        const col = (key: string, ar: string, en: string, kind: ReportResult['columns'][number]['kind']) => ({ key, label: { ar, en }, kind });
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
          summary: [{ label: { ar: 'إجمالي الاستفادات', en: 'Total uses' }, value: rows.reduce((t, r) => t + r.completed, 0), kind: 'number' as const }],
        };
      }),
    );
  }

  audit(query: ListQuery): Observable<Page<AuditEntry>> {
    return this.get<unknown>('/admin/subscriptions/audits', this.merchantParams(query.merchantId)).pipe(
      map((body) => clientPage(list(body).map(audit), query, (row) => `${row.operation} ${row.customerName ?? ''}`)),
    );
  }

  phoneIssues(query: ListQuery): Observable<Page<PhoneIssue>> {
    return this.get<unknown>('/Auth/phone-review').pipe(map((body) => clientPage(list(body).map(phoneIssue), query, (row) => `${row.phone} ${row.note.ar}`)));
  }

  myTransactions(query: ListQuery): Observable<Page<CashierTransaction>> {
    return this.get<unknown>('/cashier/operations', this.pageParams(query)).pipe(map((body) => page(body, transaction)));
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

  private merchantParams(explicit?: string): HttpParams {
    if (!this.auth.isAdmin) return new HttpParams();
    const merchantId = explicit && explicit !== 'all' ? num(explicit) : this.merchant();
    return merchantId === undefined ? new HttpParams() : new HttpParams().set('merchantId', merchantId);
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

  private get<T>(path: string, params?: HttpParams): Observable<T> {
    return this.http.get<T>(`${environment.apiUrl}${path}`, { params }).pipe(catchError((error) => throwError(() => asError(error))));
  }

  private post(path: string, body: unknown): Observable<unknown> {
    return this.http.post(`${environment.apiUrl}${path}`, body).pipe(catchError((error) => throwError(() => asError(error))));
  }

  private put(path: string, body: unknown): Observable<unknown> {
    return this.http.put(`${environment.apiUrl}${path}`, body).pipe(catchError((error) => throwError(() => asError(error))));
  }
}

// ───────────────────────────── tolerant readers ─────────────────────────────

function asError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (!(error instanceof HttpErrorResponse)) return new ApiError('NETWORK', 'تعذر الاتصال بالخادم.', 0);
  const body = error.error;
  const message =
    (body && typeof body === 'object' && (text(body as Rec, 'message', 'title', 'detail') || '')) ||
    (typeof body === 'string' ? body : '') ||
    error.message;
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
              : error.status === 0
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
    usageLimitType,
    usageLimit: usageLimitType === 'unlimited' ? null : numberOrNull(row, 'usageLimit', 'limit', 'quantity'),
    sortOrder: number(row, 'sortOrder', 'order', 'displayOrder'),
    active: bool(row, 'isActive', 'active', true),
  };
}

function benefitBody(item: PlanBenefitInput): Rec {
  return {
    nameAr: item.name.ar,
    nameEn: item.name.en,
    descriptionAr: item.description.ar || null,
    descriptionEn: item.description.en || null,
    benefitType: BENEFIT_TYPE_CODE[item.type],
    percentage: item.type === 'percentageDiscount' ? item.percentage : null,
    fixedAmount: item.type === 'fixedDiscount' ? item.fixedAmount : null,
    usageLimitType: USAGE_LIMIT_CODE[item.usageLimitType],
    usageLimit: item.usageLimitType === 'unlimited' ? null : item.usageLimit,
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
    message: text(row, 'message', 'reasonMessage', 'unavailableReason'),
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
    activeSubscriptions: number(row, 'activeSubscriptions', 'activeSubscriptionsCount'),
    createdAt: text(row, 'createdAt', 'createdOn'),
  };
}

function flagsOf(row: Rec): Eligibility {
  const source = obj(row['flags']) ?? obj(row['eligibility']);
  if (!source) return OPEN_FLAGS;
  const read = (key: keyof Eligibility) => (typeof source[key] === 'boolean' ? (source[key] as boolean) : OPEN_FLAGS[key]);
  return {
    canActivate: read('canActivate'),
    canRenew: read('canRenew'),
    canRedeem: read('canRedeem'),
    canSuspend: read('canSuspend'),
    canResume: read('canResume'),
    canTerminate: read('canTerminate'),
    canBlockCard: read('canBlockCard'),
    canUnblockCard: read('canUnblockCard'),
    canBlockAndSuspend: read('canBlockAndSuspend'),
    canReplaceCard: read('canReplaceCard'),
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
    status: status(row, 'unassigned', 'cardStatusName', 'cardStatus', 'statusName', 'status') as CardStatus,
    createdAt: text(row, 'createdAt'),
    activationDate: text(row, 'activationDate', 'activatedAt') || null,
    expirationDate: text(row, 'expirationDate', 'endDate') || null,
    batchCode: text(row, 'batchCode', 'batchId'),
    flags: flagsOf(row),
  };
}

function subscription(row: Rec): SubscriptionRow {
  return {
    id: id(row, 'id', 'userSubscriptionId', 'subscriptionId'),
    planId: id(row, 'subscriptionPlanId', 'planId'),
    customerId: id(row, 'customerId', 'userId'),
    customerName: text(row, 'customerName', 'fullName'),
    phone: text(row, 'phoneNumber', 'phone'),
    merchantId: id(row, 'merchantId'),
    merchant: loc(row, 'merchant', 'merchantName'),
    plan: loc(row, 'plan', 'planName'),
    planStatus: bool(row, 'planActive', 'isPlanActive', true) ? 'active' : 'inactive',
    cardNumber: text(row, 'cardNumber', 'code'),
    cardStatus: status(row, 'active', 'cardStatusName', 'cardStatus') as CardStatus,
    startDate: text(row, 'startDate'),
    endDate: text(row, 'endDate'),
    remainingDays: number(row, 'remainingDays'),
    paidAmount: number(row, 'paidAmount', 'amount', 'price'),
    status: status(row, 'active', 'subscriptionStatusName', 'subscriptionStatus', 'statusName', 'status') as SubscriptionRow['status'],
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

function customer(row: Rec): Customer {
  return {
    id: id(row, 'id', 'customerId'),
    name: text(row, 'fullName', 'name', 'customerName'),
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
    operation: text(row, 'operation', 'action', 'operationType') || 'unknown',
    merchant: loc(row, 'merchant', 'merchantName'),
    branch: loc(row, 'branch', 'branchName'),
    customerName: text(row, 'customerName') || null,
    cardNumber: text(row, 'cardNumber', 'code') || null,
    subscriptionRef: id(row, 'subscriptionId') || null,
    previousStatus: text(row, 'previousStatus') || null,
    newStatus: text(row, 'newStatus', 'status') || null,
    reason: text(row, 'reason') || null,
    performedBy: text(row, 'performedBy', 'userName'),
    at: text(row, 'createdAt', 'at'),
  };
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

function transaction(row: Rec): CashierTransaction {
  const type = transactionType(row);
  const hasBenefit = !!(text(row, 'benefitName', 'benefitNameAr', 'benefitNameEn') || obj(row['benefit']));
  return {
    id: id(row),
    type,
    branch: loc(row, 'branch', 'branchName'),
    customerName: text(row, 'customerName', 'fullName'),
    cardNumber: text(row, 'cardNumber', 'code'),
    benefit: hasBenefit ? loc(obj(row['benefit']) ?? row, obj(row['benefit']) ? 'name' : 'benefitName') : null,
    amount: numberOrNull(row, 'amount'),
    at: text(row, 'createdAt', 'at', 'date'),
    status: status(row, 'completed') === 'cancelled' ? 'cancelled' : 'completed',
    reference: text(row, 'reference', 'referenceNumber', 'id'),
  };
}

function memberCard(cardRow: Rec, subRow: Rec | null): MemberCard {
  const source = subRow ?? cardRow;
  const end = text(source, 'endDate') || text(cardRow, 'expirationDate', 'endDate');
  const benefits = list(source['benefits'] ?? cardRow['benefits']);
  return {
    id: id(cardRow, 'id', 'cardId', 'subscriptionCardId') || id(source),
    subscriptionId: (subRow ? id(subRow, 'id', 'userSubscriptionId') : '') || id(cardRow, 'userSubscriptionId', 'subscriptionId') || null,
    cardNumber: text(cardRow, 'cardNumber', 'code', 'cardCode') || text(source, 'cardNumber', 'code'),
    // Only an image the Backend renders itself; the QR secret is never displayed or encoded here.
    qrImage: text(cardRow, 'qrImageUrl', 'qrImage', 'qrCodeImage', 'qrCodeUrl') || null,
    merchant: loc(source, 'merchant', 'merchantName', 'businessName'),
    merchantLogo: text(source, 'merchantLogo', 'merchantLogoUrl', 'logoUrl', 'logo') || null,
    plan: loc(source, 'plan', 'planName'),
    cardStatus: status(cardRow, 'active', 'cardStatusName', 'cardStatus', 'statusName', 'status') as CardStatus,
    subscriptionStatus: subRow ? (status(subRow, 'active', 'subscriptionStatusName', 'subscriptionStatus', 'statusName', 'status') as MemberCard['subscriptionStatus']) : null,
    startDate: text(source, 'startDate') || null,
    endDate: end || null,
    remainingDays: numberOrNull(source, 'remainingDays'),
    benefitsCount: number(source, 'benefitsCount') || benefits.length,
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
  const benefits = list(row['benefits'] ?? row['availableBenefits'] ?? row['periodBenefits']).map((benefit) => periodBenefit(benefit, true));
  const failed = row['success'] === false || row['isSuccess'] === false;
  const redeemed = !failed && (bool(row, 'redeemed', 'isRedeemed', false) || bool(row, 'autoRedeemed', 'redemptionRegistered', false) || !!redemptionRow);
  const selection = reason === SELECTION_REQUIRED || reasonName.replace(/[\s_-]+/g, '').toLowerCase() === 'selectionrequired';
  const outcome: ScanResult['outcome'] = readOnly
    ? 'info'
    : selection
      ? 'selectionRequired'
      : redeemed
        ? 'redeemed'
        : failed || reason !== null || !!reasonName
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
    benefits,
    redemption: redemptionRow ? redemption(redemptionRow) : null,
    redeemedBenefit: redeemedRow ? periodBenefit(redeemedRow, false) : null,
  };
}

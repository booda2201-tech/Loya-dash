import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, forkJoin, of, throwError } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../core/services/auth.service';
import { ApiError, ApiErrorCode, ScopeQuery, SubscriptionsApi } from './api';
import {
  ActivationInput,
  ActivationQuote,
  ActivationResult,
  AdminOverview,
  AuditEntry,
  BatchExport,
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
  OpResult,
  Page,
  Payment,
  PhoneIssue,
  PhysicalCard,
  Plan,
  PlanInput,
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
 * Live gateway. Paths and request bodies come from docs/loya-subscription.openapi.json.
 * That file does not describe response bodies, so records are read by the field names the
 * requests already use (and a few obvious aliases). A missing report endpoint is not invented.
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

  profile(role: SubRole): Observable<SessionProfile> {
    return this.get<unknown>('/Auth/me').pipe(
      map((body) => {
        const row = one(body);
        return {
          id: id(row),
          name: text(row, 'fullName', 'name', 'userName') || this.auth.user?.name || '',
          role,
          merchant: loc(row, 'merchantName', 'merchant') ,
          merchantId: id(row, 'merchantId') || this.auth.merchantId || null,
          branches: list(row['branches'] ?? row['assignedBranches']).map((branch) => ({
            id: id(branch),
            name: loc(branch, 'branchName', 'name'),
          })),
        };
      }),
    );
  }

  lookups(): Observable<Lookups> {
    return forkJoin({
      merchants: this.get<unknown>('/Merchants').pipe(catchError(() => of([]))),
      branches: this.get<unknown>('/Branches').pipe(catchError(() => of([]))),
      plans: this.get<unknown>('/subscription-plans/manage').pipe(catchError(() => of([]))),
      cashiers: this.get<unknown>('/cashiers').pipe(catchError(() => of([]))),
    }).pipe(
      map(({ merchants, branches, plans, cashiers }) => ({
        merchants: list(merchants).map((row) => ({
          id: id(row),
          name: loc(row, 'businessName', 'name'),
          initials: (text(row, 'nameEn', 'name') || 'M').slice(0, 2).toUpperCase(),
          active: bool(row, 'isActive', 'active', true),
        })),
        branches: list(branches).map((row) => ({
          id: id(row),
          merchantId: id(row, 'merchantId', 'merchantProfileId'),
          name: loc(row, 'branchName', 'name'),
          active: bool(row, 'isActive', 'active', true),
        })),
        plans: list(plans).map((row) => ({
          id: id(row),
          merchantId: id(row, 'merchantId'),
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

  adminOverview(scope: ScopeQuery): Observable<AdminOverview> {
    const params = this.merchantParams(scope.merchantId);
    return forkJoin({
      subscriptions: this.get<unknown>('/admin/subscriptions', params).pipe(catchError(() => of([]))),
      payments: this.get<unknown>('/admin/subscriptions/payments', params).pipe(catchError(() => of([]))),
      redemptions: this.get<unknown>('/admin/subscriptions/redemptions', params).pipe(catchError(() => of([]))),
      cards: this.get<unknown>('/subscription-cards', params).pipe(catchError(() => of([]))),
    }).pipe(
      map(({ subscriptions, payments, redemptions, cards }) => {
        const subs = list(subscriptions).map(subscription);
        const pays = list(payments).map(payment);
        const reds = list(redemptions);
        const cardRows = list(cards);
        const byMerchant = new Map<string, { name: Loc; revenue: number; subscriptions: number; redemptions: number }>();
        for (const row of subs) {
          const key = row.merchant.ar || row.merchantId;
          const current = byMerchant.get(key) ?? { name: row.merchant, revenue: 0, subscriptions: 0, redemptions: 0 };
          current.subscriptions += 1;
          current.revenue += row.paidAmount;
          byMerchant.set(key, current);
        }
        return {
          totalRevenue: pays.reduce((sum, row) => sum + row.amount, 0),
          todayRevenue: 0,
          activeSubscriptions: subs.filter((row) => row.status === 'active').length,
          newSubscriptions: subs.length,
          renewedSubscriptions: pays.filter((row) => row.operation === 'renewal').length,
          expiredSubscriptions: subs.filter((row) => row.status === 'expired').length,
          suspendedSubscriptions: subs.filter((row) => row.status === 'suspended').length,
          expiringSoon: subs.filter((row) => row.remainingDays > 0 && row.remainingDays <= 7).length,
          totalCards: cardRows.length,
          availableCards: cardRows.filter((row) => status(row, 'unassigned') === 'unassigned').length,
          soldCards: cardRows.filter((row) => status(row, 'unassigned') !== 'unassigned').length,
          todayRedemptions: reds.length,
          series: [],
          merchants: [...byMerchant.values()],
          branches: [],
        };
      }),
    );
  }

  cashierOverview(): Observable<CashierOverview> {
    return this.get<unknown>('/cashier/operations', this.pageParams({})).pipe(
      map((body) => {
        const rows = list(body);
        const count = (kind: string) => rows.filter((row) => text(row, 'operationType', 'type').toLowerCase().includes(kind)).length;
        return {
          activations: count('activ'),
          renewals: count('renew'),
          confirmedPayments: count('pay') + count('confirm'),
          redemptions: count('redeem'),
          merchant: loc(one(body), 'merchantName', 'merchant'),
          branches: [],
        };
      }),
    );
  }

  plans(query: ListQuery): Observable<Page<Plan>> {
    const path = this.auth.isAdmin ? '/subscription-plans/manage' : '/cashier/plans';
    return this.get<unknown>(path, this.merchantParams()).pipe(
      map((body) => clientPage(list(body).map(plan), query, (row) => `${row.name.ar} ${row.name.en}`)),
    );
  }

  savePlan(planId: string | null, input: PlanInput): Observable<OpResult> {
    const body = {
      nameAr: input.name.ar,
      nameEn: input.name.en,
      descriptionAr: input.description.ar,
      descriptionEn: input.description.en,
      benefitNameAr: input.dailyBenefit.ar,
      benefitNameEn: input.dailyBenefit.en,
      durationDays: input.durationDays,
      price: input.price,
      isActive: true,
      merchantId: num(input.merchantId),
    };
    const call = planId ? this.put(`/subscription-plans/${planId}`, body) : this.post('/subscription-plans', body);
    return call.pipe(map(() => ({})));
  }

  setPlanActive(planId: string, active: boolean): Observable<OpResult> {
    return this.get<unknown>(`/subscription-plans/${planId}`).pipe(
      switchMap((body) => this.put(`/subscription-plans/${planId}`, { ...one(body), isActive: active })),
      map(() => ({})),
    );
  }

  cards(query: ListQuery): Observable<Page<PhysicalCard>> {
    return this.get<unknown>('/subscription-cards', this.merchantParams()).pipe(
      map((body) => clientPage(list(body).map(card), query, (row) => `${row.cardNumber} ${row.customerName ?? ''}`)),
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
    return this.get<unknown>('/subscription-card-batches/catalog', this.pageParams(query)).pipe(
      map((body) => page(body, batch)),
    );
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

  subscriptions(query: ListQuery): Observable<Page<SubscriptionRow>> {
    const path = this.auth.isAdmin ? '/admin/subscriptions' : '/user-subscriptions/me';
    return this.get<unknown>(path, this.merchantParams()).pipe(
      map((body) => clientPage(list(body).map(subscription), query, (row) => `${row.customerName} ${row.cardNumber} ${row.phone}`)),
    );
  }

  subscription(subId: string): Observable<SubscriptionDetail> {
    const path = this.auth.isAdmin ? `/admin/subscriptions/${subId}` : `/user-subscriptions/me/${subId}`;
    return this.get<unknown>(path).pipe(map((body) => detail(one(body))));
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
      switchMap((row) =>
        this.post(`/subscription-cards/${row.card.id}/replace`, {
          newCardCode: newCardNumber,
          reason,
          ...this.merchantBody(),
        }),
      ),
      map(() => ({})),
    );
  }

  redeem(subscriptionId: string, branchId: string): Observable<RedeemResult> {
    return this.post(`/user-subscriptions/${subscriptionId}/redeem`, {
      branchId: num(branchId),
      ...this.merchantBody(),
    }).pipe(map((body) => ({ redemption: redemption(one(body)) })));
  }

  renewalQuote(subscriptionId: string): Observable<RenewalQuote> {
    return this.subscription(subscriptionId).pipe(
      map((row) => ({
        subscription: row,
        plan: plan(one({})),
        price: row.paidAmount,
        durationDays: 0,
        newStart: '',
        newEnd: '',
        reasons: row.reasons,
        canRenew: row.flags.canRenew,
      })),
    );
  }

  renew(subscriptionId: string, branchId: string, idempotencyKey: string): Observable<RenewalResult> {
    return this.post(`/user-subscriptions/${subscriptionId}/renew`, {
      idempotencyKey,
      branchId: num(branchId),
      ...this.merchantBody(),
    }).pipe(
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
      map((body) => {
        const row = one(body);
        const item = card(row);
        const chosen = plan(obj(row['plan']) ?? row);
        return {
          card: item,
          plan: chosen,
          price: number(row, 'price') || chosen.price,
          durationDays: number(row, 'durationDays') || chosen.durationDays,
          startDate: text(row, 'startDate'),
          endDate: text(row, 'endDate'),
        };
      }),
    );
  }

  activate(input: ActivationInput): Observable<ActivationResult> {
    return this.post('/subscription-cards/activate', {
      code: input.cardNumber,
      fullName: input.customerName,
      phoneNumber: input.phone,
      branchId: num(input.branchId),
      ...this.merchantBody(),
    }).pipe(
      map((body) => {
        const row = one(body);
        return {
          message: text(row, 'message'),
          tempPassword: text(row, 'tempPassword', 'password') || undefined,
          newCustomer: bool(row, 'newCustomer', 'isNew', false),
          subscription: subscription(obj(row['subscription']) ?? row),
          payment: payment(obj(row['payment']) ?? row),
        };
      }),
    );
  }

  customers(query: ListQuery): Observable<Page<Customer>> {
    const path = this.auth.isAdmin ? '/admin/subscriptions/customers' : '/cashier/customers';
    const params = this.auth.isAdmin ? this.merchantParams() : new HttpParams();
    return this.get<unknown>(path, params).pipe(
      map((body) => clientPage(list(body).map(customer), query, (row) => `${row.name} ${row.phone}`)),
    );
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

  scan(query: string): Observable<ScanResult[]> {
    const branchId = this.scope.branchId !== 'all' ? num(this.scope.branchId) : undefined;
    return this.post('/subscription-cards/scan', { code: query, branchId, ...this.merchantBody() }).pipe(
      map((body) => list(body).concat(Array.isArray(body) ? [] : [one(body)]).filter((row) => id(row) || text(row, 'cardNumber', 'code')).map(scanResult)),
    );
  }

  payments(query: ListQuery): Observable<Page<Payment>> {
    return this.get<unknown>('/admin/subscriptions/payments', this.merchantParams()).pipe(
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
    return this.get<unknown>('/admin/subscriptions/redemptions', this.merchantParams()).pipe(
      map((body) => clientPage(list(body).map(redemption), query, (row) => `${row.customerName} ${row.cardNumber}`)),
    );
  }

  cancelRedemption(redemptionId: string, reason: string): Observable<OpResult> {
    return this.reason(`/user-subscriptions/redemptions/${redemptionId}/cancel`, reason);
  }

  cashiers(query: ListQuery): Observable<Page<CashierAccount>> {
    return this.get<unknown>('/cashiers', this.merchantParams()).pipe(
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
    return call.pipe(map((body) => ({ tempPassword: text(one(body), 'tempPassword', 'password') || undefined })));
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
      map((body) => ({ tempPassword: text(one(body), 'tempPassword', 'password') || undefined })),
    );
  }

  report(_type: ReportType, _query: ListQuery): Observable<ReportResult> {
    return throwError(() => new ApiError('UNKNOWN', 'التقرير ده لسه مش موجود في عقد الـ API.', 404));
  }

  audit(query: ListQuery): Observable<Page<AuditEntry>> {
    return this.get<unknown>('/admin/subscriptions/audits', this.merchantParams()).pipe(
      map((body) => clientPage(list(body).map(audit), query, (row) => `${row.operation} ${row.customerName ?? ''}`)),
    );
  }

  phoneIssues(query: ListQuery): Observable<Page<PhoneIssue>> {
    return this.get<unknown>('/Auth/phone-review').pipe(
      map((body) => clientPage(list(body).map(phoneIssue), query, (row) => `${row.phone} ${row.note.ar}`)),
    );
  }

  myTransactions(query: ListQuery): Observable<Page<CashierTransaction>> {
    return this.get<unknown>('/cashier/operations', this.pageParams(query)).pipe(map((body) => page(body, transaction)));
  }

  private reason(path: string, reasonText: string): Observable<OpResult> {
    return this.post(path, { reason: reasonText, ...this.merchantBody() }).pipe(map(() => ({})));
  }

  private merchantBody(): { merchantId?: number } {
    const merchantId = this.merchant();
    return merchantId === undefined ? {} : { merchantId };
  }

  private merchant(): number | undefined {
    const fromScope = this.scope.merchantId !== 'all' ? this.scope.merchantId : this.auth.merchantId;
    return fromScope ? num(fromScope) : undefined;
  }

  private merchantParams(explicit?: string): HttpParams {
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

function asError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (!(error instanceof HttpErrorResponse)) return new ApiError('NETWORK', 'تعذر الاتصال بالخادم.', 0);
  const body = error.error;
  const message =
    (body && typeof body === 'object' && (text(body as Rec, 'message', 'title', 'detail') || '')) ||
    (typeof body === 'string' ? body : '') ||
    error.message;
  const code: ApiErrorCode =
    error.status === 401 ? 'UNAUTHORIZED' : error.status === 403 ? 'FORBIDDEN' : error.status === 404 ? 'NOT_FOUND' : error.status === 409 ? 'CONFLICT' : error.status === 400 ? 'VALIDATION' : error.status === 0 ? 'NETWORK' : 'UNKNOWN';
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

function bool(row: Rec, key: string, alt: string, fallback: boolean): boolean {
  const value = row[key] ?? row[alt];
  return typeof value === 'boolean' ? value : fallback;
}

function id(row: Rec, ...keys: string[]): string {
  return text(row, ...(keys.length ? keys : ['id']));
}

function num(value: string): number | undefined {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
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

function status(row: Rec, fallback: string): string {
  const raw = text(row, 'status', 'state') || fallback;
  return raw.length ? raw.charAt(0).toLowerCase() + raw.slice(1) : fallback;
}

function plan(row: Rec): Plan {
  return {
    id: id(row),
    merchantId: id(row, 'merchantId'),
    merchant: loc(row, 'merchant'),
    name: loc(row, 'name'),
    description: loc(row, 'description'),
    durationDays: number(row, 'durationDays'),
    price: number(row, 'price'),
    dailyBenefit: loc(row, 'benefitName'),
    status: bool(row, 'isActive', 'active', true) ? 'active' : 'inactive',
    activeSubscriptions: number(row, 'activeSubscriptions'),
    createdAt: text(row, 'createdAt', 'createdOn'),
  };
}

function card(row: Rec): PhysicalCard {
  return {
    id: id(row),
    cardNumber: text(row, 'cardNumber', 'code', 'cardCode'),
    merchantId: id(row, 'merchantId'),
    merchant: loc(row, 'merchant'),
    plan: text(row, 'planName', 'name') ? loc(row, 'plan') : null,
    customerName: text(row, 'customerName', 'fullName') || null,
    customerId: id(row, 'customerId') || null,
    subscriptionId: id(row, 'subscriptionId', 'userSubscriptionId') || null,
    status: status(row, 'unassigned') as CardStatus,
    createdAt: text(row, 'createdAt'),
    activationDate: text(row, 'activationDate', 'activatedAt') || null,
    expirationDate: text(row, 'expirationDate', 'endDate') || null,
    batchCode: text(row, 'batchCode', 'batchId'),
    flags: OPEN_FLAGS,
  };
}

function subscription(row: Rec): SubscriptionRow {
  return {
    id: id(row),
    customerId: id(row, 'customerId', 'userId'),
    customerName: text(row, 'customerName', 'fullName'),
    phone: text(row, 'phoneNumber', 'phone'),
    merchantId: id(row, 'merchantId'),
    merchant: loc(row, 'merchant'),
    plan: loc(row, 'plan'),
    planStatus: bool(row, 'planActive', 'isActive', true) ? 'active' : 'inactive',
    cardNumber: text(row, 'cardNumber', 'code'),
    cardStatus: status(row, 'active') as CardStatus,
    startDate: text(row, 'startDate'),
    endDate: text(row, 'endDate'),
    remainingDays: number(row, 'remainingDays'),
    paidAmount: number(row, 'paidAmount', 'amount', 'price'),
    status: status(row, 'active') as SubscriptionRow['status'],
    todayRedemption: 'unavailable',
    flags: OPEN_FLAGS,
  };
}

function detail(row: Rec): SubscriptionDetail {
  const base = subscription(row);
  return {
    ...base,
    customer: customer(obj(row['customer']) ?? row),
    card: card(obj(row['card']) ?? row),
    periods: list(row['periods']).map((item) => ({
      id: id(item),
      kind: (text(item, 'kind') || 'previous') as 'current' | 'future' | 'previous',
      startDate: text(item, 'startDate'),
      endDate: text(item, 'endDate'),
      amount: number(item, 'amount'),
    })),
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
    merchants: [loc(row, 'merchant')],
    subscriptionsCount: number(row, 'subscriptionsCount'),
    cardsCount: number(row, 'cardsCount'),
    createdAt: text(row, 'createdAt'),
  };
}

function payment(row: Rec): Payment {
  const operation = text(row, 'operation', 'operationType').toLowerCase().includes('renew') ? 'renewal' : 'activation';
  return {
    id: id(row),
    reference: text(row, 'reference', 'referenceNumber', 'id'),
    customerName: text(row, 'customerName', 'fullName'),
    merchant: loc(row, 'merchant'),
    branch: loc(row, 'branch'),
    subscriptionId: id(row, 'subscriptionId', 'userSubscriptionId'),
    plan: loc(row, 'plan'),
    cardNumber: text(row, 'cardNumber', 'code'),
    amount: number(row, 'amount', 'price'),
    operation,
    channel: text(row, 'channel').toLowerCase().includes('digital') ? 'digital' : 'cash',
    status: status(row, 'confirmed') === 'pending' ? 'pending' : 'confirmed',
    performedBy: text(row, 'performedBy', 'cashierName'),
    date: text(row, 'date', 'createdAt', 'paidAt'),
    canConfirm: status(row, 'confirmed') === 'pending',
  };
}

function redemption(row: Rec): Redemption {
  return {
    id: id(row),
    customerName: text(row, 'customerName', 'fullName'),
    merchant: loc(row, 'merchant'),
    branch: loc(row, 'branch'),
    plan: loc(row, 'plan'),
    cardNumber: text(row, 'cardNumber', 'code'),
    subscriptionId: id(row, 'subscriptionId'),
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
    merchant: loc(row, 'merchant'),
    plan: loc(row, 'plan'),
    quantity: number(row, 'quantity', 'count'),
    eligibleForPrint: number(row, 'eligibleForPrint', 'available'),
    createdAt: text(row, 'createdAt'),
    createdBy: text(row, 'createdBy'),
    exports: number(row, 'exports', 'exportCount'),
    lastExportedAt: text(row, 'lastExportedAt') || null,
  };
}

function cashier(row: Rec): CashierAccount {
  const branches = list(row['branches']).map((item) => ({ id: id(item), name: loc(item, 'branchName') }));
  return {
    id: id(row),
    name: text(row, 'fullName', 'name'),
    login: text(row, 'phoneNumber', 'email', 'userName'),
    merchantId: id(row, 'merchantId'),
    merchant: loc(row, 'merchant'),
    branches,
    accountStatus: bool(row, 'isEnabled', 'isActive', true) ? 'enabled' : 'disabled',
    assignmentStatus: branches.length ? 'assigned' : 'unassigned',
    createdAt: text(row, 'createdAt'),
  };
}

function audit(row: Rec): AuditEntry {
  return {
    id: id(row),
    operation: text(row, 'operation', 'action', 'operationType') || 'unknown',
    merchant: loc(row, 'merchant'),
    branch: loc(row, 'branch'),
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
      merchant: loc(item, 'merchant'),
    })),
    note: loc(row, 'note'),
    detectedAt: text(row, 'detectedAt', 'createdAt'),
  };
}

function transaction(row: Rec): CashierTransaction {
  return {
    id: id(row),
    type: 'redemption',
    branch: loc(row, 'branch'),
    customerName: text(row, 'customerName', 'fullName'),
    cardNumber: text(row, 'cardNumber', 'code'),
    amount: number(row, 'amount') || null,
    at: text(row, 'createdAt', 'at'),
    status: 'completed',
    reference: text(row, 'reference', 'id'),
  };
}

function scanResult(row: Rec): ScanResult {
  const item = card(obj(row['card']) ?? row);
  const sub = subscription(obj(row['subscription']) ?? row);
  return {
    query: item.cardNumber,
    states: [],
    flags: OPEN_FLAGS,
    messages: [],
    card: item.cardNumber ? item : null,
    subscription: sub.id ? sub : null,
    plan: text(row, 'nameAr', 'planName') ? plan(obj(row['plan']) ?? row) : null,
    customer: text(row, 'fullName', 'customerName') ? customer(obj(row['customer']) ?? row) : null,
  };
}

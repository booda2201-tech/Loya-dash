import { HttpClient } from '@angular/common/http';
import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, forkJoin, of } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { environment } from '../../../../environments/environment';
import { ApiError, asApiError } from '../../core/api';
import { I18nService } from '../../core/i18n.service';
import { SubScopeService } from '../../core/scope.service';

interface StoreBranch {
  id: string;
  merchantId: string;
  name: string;
  address: string;
  phone: string;
}

interface StoreCard {
  id: string;
  name: string;
  initial: string;
  categoryId: string;
  category: string;
  description: string;
  city: string;
  phone: string;
  offers: number;
  /** True or false only when the directory row includes `isActive`. Completion is not activation. */
  active: boolean | null;
  branches: StoreBranch[];
}

interface Chip {
  id: string;
  label: string;
}

type Row = Record<string, unknown>;

/** Partners directory (بابل هوب and the rest), read from the live Merchants and Branches APIs. */
@Component({
  selector: 'sx-merchants-page',
  template: `
    <div class="sx-page">
      <sx-head [title]="'nav.merchants' | t" [subtitle]="'merchants.subtitle' | t"></sx-head>

      <div class="sx-filters">
        <label class="sx-search">
          <sx-icon name="search"></sx-icon>
          <input type="search" [(ngModel)]="search" [placeholder]="'merchants.search' | t" />
        </label>
      </div>

      <nav class="sx-pills" *ngIf="chips.length" [attr.aria-label]="'nav.merchants' | t">
        <button type="button" class="sx-pill" *ngFor="let chip of chips" [class.on]="chip.id === categoryId" (click)="categoryId = chip.id">
          {{ chip.label }}
        </button>
      </nav>

      <sx-state *ngIf="error as err" [code]="err.code" [message]="err.message" [retryable]="true" (retry)="load()"></sx-state>
      <div *ngIf="loading" class="sx-skel-stack" aria-busy="true"><i class="sx-skel sx-skel-chart"></i></div>

      <section class="sx-mini-stats" *ngIf="!loading && !error && stores.length">
        <article class="sx-mini-stat is-hot">
          <b>{{ i18n.num(visible.length) }}</b>
          <span>{{ 'merchants.stores' | t }}</span>
        </article>
        <article class="sx-mini-stat">
          <b>{{ i18n.num(branchCount) }}</b>
          <span>{{ 'merchants.branches' | t }}</span>
        </article>
        <article class="sx-mini-stat" *ngIf="activeKnown">
          <b>{{ i18n.num(activeCount) }}</b>
          <span>{{ 'merchants.active' | t }}</span>
        </article>
      </section>

      <section class="sx-store-grid" *ngIf="!loading && !error && visible.length">
        <article class="card sx-store" *ngFor="let store of visible" [class.is-off]="store.active === false">
          <div class="sx-store-main">
            <header class="sx-store-id">
              <i class="sx-store-mark" aria-hidden="true">{{ store.initial }}</i>
              <div class="sx-store-title">
                <h2>{{ store.name }}</h2>
                <span class="sx-store-tag" *ngIf="store.category">{{ store.category }}</span>
              </div>
              <span class="sx-store-state" *ngIf="store.active !== null" [class.is-off]="!store.active">{{ (store.active ? 'merchants.live' : 'merchants.paused') | t }}</span>
            </header>
            <p class="sx-store-desc" *ngIf="store.description">{{ store.description }}</p>
            <nav class="sx-pair">
              <a [routerLink]="['/subscriptions/merchants', store.id]">{{ 'merchants.details' | t }}</a>
              <a *ngFor="let link of links" (click)="openScope(store.id, link.path)">{{ link.label | t }}</a>
            </nav>
            <div class="sx-store-tiles">
              <div><span>{{ 'merchants.city' | t }}</span><b>{{ store.city || '—' }}</b></div>
              <div><span>{{ 'merchants.phone' | t }}</span><b dir="ltr">{{ store.phone || '—' }}</b></div>
              <div><span>{{ 'merchants.branches' | t }}</span><b>{{ i18n.num(store.branches.length) }}</b></div>
              <div><span>{{ 'merchants.offers' | t }}</span><b>{{ store.active === false ? ('merchants.closed' | t) : i18n.num(store.offers) }}</b></div>
            </div>
          </div>
          <aside class="sx-store-branches" *ngIf="store.branches.length">
            <h3>{{ 'merchants.branches' | t }} <em>{{ i18n.num(store.branches.length) }}</em></h3>
            <ul>
              <li *ngFor="let branch of store.branches">
                <b>{{ branch.name }}</b>
                <small>{{ branch.address }}</small>
                <small dir="ltr" *ngIf="branch.phone">{{ branch.phone }}</small>
              </li>
            </ul>
          </aside>
        </article>
      </section>

      <sx-state *ngIf="!loading && !error && !visible.length" code="EMPTY" [message]="'merchants.empty' | t"></sx-state>
    </div>
  `,
})
export class MerchantsPageComponent implements OnInit {
  stores: StoreCard[] = [];
  chips: Chip[] = [];
  categoryId = 'all';
  search = '';
  loading = false;
  error: ApiError | null = null;

  readonly links = [
    { path: '/subscriptions/branches', label: 'nav.branches' },
    { path: '/subscriptions/cashiers', label: 'nav.cashiers' },
    { path: '/subscriptions/plans', label: 'nav.plans' },
    { path: '/subscriptions/subscriptions', label: 'nav.subscriptions' },
    { path: '/subscriptions/cards', label: 'nav.cards' },
    { path: '/subscriptions/reports/branchPerformance', label: 'nav.reports' },
  ];

  constructor(
    private readonly http: HttpClient,
    private readonly scope: SubScopeService,
    private readonly router: Router,
    readonly i18n: I18nService,
  ) {}

  openScope(merchantId: string, path: string): void {
    this.scope.setMerchant(merchantId);
    void this.router.navigateByUrl(path);
  }

  ngOnInit(): void {
    this.load();
  }

  get visible(): StoreCard[] {
    const term = this.search.trim().toLowerCase();
    return this.stores.filter((store) => {
      const categoryOk = this.categoryId === 'all' || store.categoryId === this.categoryId || store.category === this.categoryId;
      const haystack = `${store.name} ${store.city} ${store.branches.map((branch) => branch.name).join(' ')}`.toLowerCase();
      return categoryOk && (!term || haystack.includes(term));
    });
  }

  get branchCount(): number {
    return this.visible.reduce((sum, store) => sum + store.branches.length, 0);
  }

  get activeKnown(): boolean {
    return this.stores.some((store) => store.active !== null);
  }

  get activeCount(): number {
    return this.visible.filter((store) => store.active === true).length;
  }

  load(): void {
    this.loading = true;
    this.error = null;
    const get = (path: string) => this.http.get<unknown>(`${environment.apiUrl}${path}`).pipe(catchError(() => of([])));
    // The API has no "all branches" list: each merchant's branches come from /Branches/merchant/{id}.
    const branchesOf = (merchants: unknown): Observable<Row[][]> => {
      const ids = rows(merchants).map((row) => str(row, 'id')).filter(Boolean);
      return ids.length
        ? forkJoin(ids.map((merchantId) => get(`/Branches/merchant/${merchantId}`).pipe(map((body) => rows(body).map((row) => ({ ...row, merchantId }))))))
        : of([] as Row[][]);
    };
    forkJoin({ merchants: get('/Merchants'), cities: get('/Cities'), categories: get('/Merchants/categories') })
      .pipe(switchMap((data) => branchesOf(data.merchants).pipe(map((perMerchant) => ({ ...data, branches: perMerchant.flat() })))))
      .subscribe({
      next: ({ merchants, branches, cities, categories }) => {
        const cityName = new Map(rows(cities).map((row) => [str(row, 'id'), str(row, 'nameAr', 'name') || str(row, 'nameEn')]));
        const categoryName = new Map(rows(categories).map((row) => [str(row, 'id', 'value'), str(row, 'nameAr', 'name', 'label') || str(row, 'nameEn')]));
        const branchRows = branches.map((row) => ({
          id: str(row, 'id'),
          merchantId: str(row, 'merchantId'),
          name: str(row, 'branchNameAr', 'branchName') || str(row, 'branchNameEn'),
          address: str(row, 'addressAr', 'address') || str(row, 'addressEn'),
          phone: str(row, 'phone'),
        }));
        this.stores = rows(merchants).map((row) => {
          const id = str(row, 'id');
          const categoryId = str(row, 'category', 'categoryId');
          const name = str(row, 'businessNameAr', 'nameAr', 'name') || str(row, 'businessNameEn', 'nameEn');
          return {
            id,
            name,
            initial: name.trim().charAt(0) || 'م',
            categoryId,
            category: categoryAr(str(row, 'categoryNameAr') || categoryName.get(categoryId) || str(row, 'categoryName', 'category')),
            description: str(row, 'descriptionAr', 'description') || str(row, 'descriptionEn'),
            city: str(row, 'cityNameAr', 'cityName') || cityName.get(str(row, 'cityId')) || '',
            phone: str(row, 'phone'),
            offers: num(row, 'activeOffers', 'offersCount', 'offerCount'),
            active: typeof row['isActive'] === 'boolean' ? row['isActive'] : null,
            branches: branchRows.filter((branch) => branch.merchantId === id),
          };
        });
        const used = [...new Set(this.stores.map((store) => store.category).filter(Boolean))];
        this.chips = [{ id: 'all', label: this.i18n.t('merchants.all') }, ...used.map((label) => ({ id: label, label }))];
        this.loading = false;
      },
      error: (error) => {
        this.loading = false;
        this.error = asApiError(error);
      },
    });
  }
}

function rows(body: unknown): Row[] {
  const value = Array.isArray(body) ? body : nested(body);
  return (Array.isArray(value) ? value : value ? [value] : []).filter((row): row is Row => !!row && typeof row === 'object');
}

function nested(body: unknown): unknown {
  if (!body || typeof body !== 'object') return body;
  const row = body as Row;
  return row['data'] ?? row['result'] ?? row['value'] ?? row['items'] ?? body;
}

function num(row: Row, ...keys: string[]): number {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) return Number(value);
  }
  return 0;
}

const CATEGORY_AR: Record<string, string> = {
  cafe: 'مقاهي',
  coffee: 'مقاهي',
  restaurant: 'مطاعم',
  restaurants: 'مطاعم',
  carwash: 'مغسلة سيارات',
  beauty: 'تجميل وعناية',
  sport: 'رياضة',
  sports: 'رياضة',
  retail: 'تجزئة',
  bakery: 'مخابز',
};

function categoryAr(value: string): string {
  return CATEGORY_AR[value.trim().toLowerCase()] || value;
}

function str(row: Row, ...keys: string[]): string {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number') return String(value);
  }
  return '';
}

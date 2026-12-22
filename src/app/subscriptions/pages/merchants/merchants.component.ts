import { HttpClient } from '@angular/common/http';
import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { environment } from '../../../../environments/environment';
import { PickOption } from '../../../shared/pick/pick.component';
import { ApiError, SubscriptionsApi, asApiError } from '../../core/api';
import { DialogService } from '../../core/dialog.service';
import { I18nService } from '../../core/i18n.service';
import { imageFileError } from '../../core/marketing';
import { MerchantCreateInput } from '../../core/models';
import { SubScopeService } from '../../core/scope.service';
import { SubSessionService } from '../../core/session.service';
import { ToastService } from '../../core/toast.service';
import { ViewStyleService } from '../../ui/luxe.components';
import { MenuAction } from '../../ui/menu.component';

const BRAND_ACCENTS = [
  'linear-gradient(90deg, #E11D74 0%, #F43F5E 100%)',
  'linear-gradient(90deg, #6366F1 0%, #8B5CF6 100%)',
  'linear-gradient(90deg, #10B981 0%, #14B8A6 100%)',
  'linear-gradient(90deg, #F59E0B 0%, #FB923C 100%)',
  'linear-gradient(90deg, #0EA5E9 0%, #6366F1 100%)',
];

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
  logo: string;
  brand: '' | 'bubble' | 'forto';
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

interface MerchantForm {
  fullName: string;
  email: string;
  password: string;
  phoneNumber: string;
  nameAr: string;
  nameEn: string;
  category: string;
  cityId: string;
  phone: string;
  businessEmail: string;
  descAr: string;
  descEn: string;
  website: string;
  instagram: string;
  facebook: string;
  logoFile: File | null;
}

type Row = Record<string, unknown>;

/** Partners directory (بابل هوب and the rest), read from the live Merchants and Branches APIs. */
@Component({
  selector: 'sx-merchants-page',
  template: `
    <div class="sx-page">
      <sx-head [title]="'nav.merchants' | t" [subtitle]="'merchants.subtitle' | t">
        <button *ngIf="session.isAdmin" type="button" class="btn" (click)="openCreate()"><sx-icon name="plus"></sx-icon>{{ 'merchants.create' | t }}</button>
        <div sx-head-meta class="sx-head-pills" *ngIf="!loading && !error && stores.length">
          <span class="sx-head-pill"><sx-icon name="store"></sx-icon>{{ 'nav.merchants' | t }} <b class="sx-num">{{ i18n.num(visible.length) }}</b></span>
          <span class="sx-head-pill"><sx-icon name="mapPin"></sx-icon>{{ 'merchants.branches' | t }} <b class="sx-num">{{ i18n.num(branchCount) }}</b></span>
          <span class="sx-head-pill is-ok" *ngIf="activeKnown">{{ 'merchants.activeOf' | t: { n: i18n.num(activeCount) } }}</span>
        </div>
      </sx-head>

      <div class="sx-toolbar">
        <div class="sx-filters">
          <label class="sx-search">
            <sx-icon name="search"></sx-icon>
            <input type="search" [(ngModel)]="search" [placeholder]="'merchants.search' | t" />
          </label>
          <nav class="sx-pills" *ngIf="chips.length > 2" [attr.aria-label]="'merchants.category' | t">
            <button type="button" class="sx-pill" *ngFor="let chip of chips" [class.on]="chip.id === categoryId" (click)="categoryId = chip.id">
              {{ chip.label }}
            </button>
          </nav>
          <sx-view-style></sx-view-style>
        </div>
      </div>

      <sx-state *ngIf="error as err" [code]="err.code" [message]="err.message" [retryable]="true" (retry)="load()"></sx-state>
      <div *ngIf="loading" class="sx-skel-stack" aria-busy="true"><i class="sx-skel sx-skel-chart"></i></div>

      <section class="sx-store-grid" [attr.data-view]="view.value" *ngIf="!loading && !error && visible.length">
        <article class="card sx-store" *ngFor="let store of visible; trackBy: trackStore" [class.is-off]="store.active === false" [class.is-bubble]="store.brand === 'bubble'" [class.is-forto]="store.brand === 'forto'" [style.--brand-accent]="accentOf(store)">
          <i class="sx-store-ribbon" aria-hidden="true"></i>
          <header class="sx-store-id">
            <i class="sx-store-mark" [class.has-logo]="!!logoOf(store)">
              <img *ngIf="logoOf(store)" [src]="logoOf(store)" [alt]="store.name" (error)="hideLogo(store.id)" />
              <span *ngIf="!logoOf(store)">{{ store.initial }}</span>
            </i>
            <div class="sx-store-title">
              <h2><a [routerLink]="['/subscriptions/merchants', store.id]">{{ store.name }}</a></h2>
              <div class="sx-store-badges">
                <span class="sx-store-tag" *ngIf="store.category">{{ store.category }}</span>
                <sx-badge *ngIf="store.active !== null" kind="account" [value]="store.active ? 'enabled' : 'disabled'"></sx-badge>
              </div>
            </div>
          </header>

          <p class="sx-store-desc" *ngIf="store.description">{{ store.description }}</p>

          <dl class="sx-store-facts">
            <div><dt>{{ 'merchants.branches' | t }}</dt><dd class="sx-num">{{ i18n.num(store.branches.length) }}</dd></div>
            <div><dt>{{ 'merchants.offers' | t }}</dt><dd class="sx-num">{{ store.active === false ? ('merchants.closed' | t) : i18n.num(store.offers) }}</dd></div>
            <div><dt>{{ 'merchants.city' | t }}</dt><dd>{{ store.city || '—' }}</dd></div>
            <div><dt>{{ 'merchants.phone' | t }}</dt><dd><span dir="ltr" class="sx-num">{{ store.phone || '—' }}</span></dd></div>
          </dl>

          <div class="sx-store-chips" *ngIf="store.branches.length">
            <button type="button" class="sx-chip-row" *ngFor="let branch of store.branches" [attr.title]="branch.address || branch.name" (click)="openScope(store.id, '/subscriptions/branches')">
              <sx-icon name="mapPin"></sx-icon>
              <span>{{ branch.name }}</span>
            </button>
          </div>

          <footer class="sx-store-foot">
            <a class="btn sx-store-primary" [routerLink]="['/subscriptions/merchants', store.id]">
              <sx-icon name="store"></sx-icon>{{ 'merchants.manageMerchant' | t }}
            </a>
            <sx-menu [actions]="actionsFor(store)" (pick)="onMenu(store, $event)"></sx-menu>
          </footer>
        </article>
      </section>

      <sx-state *ngIf="!loading && !error && !visible.length" code="EMPTY" [message]="'merchants.empty' | t"></sx-state>

      <sx-modal [open]="!!form" [title]="'merchants.create' | t" size="xl" [busy]="saving" (closed)="form = null">
        <form *ngIf="form as f" id="merchant-form" class="sx-form" (ngSubmit)="save()" novalidate>
          <h3 class="sx-section-title">{{ 'merchants.account' | t }}</h3>
          <div class="sx-form-grid">
            <div class="sx-field"><label>{{ 'merchants.fullName' | t }} *</label><input class="sx-input" name="fullName" [(ngModel)]="f.fullName" [disabled]="saving" /></div>
            <div class="sx-field"><label>{{ 'customer.email' | t }} *</label><input class="sx-input" dir="ltr" name="email" [(ngModel)]="f.email" [disabled]="saving" /></div>
            <div class="sx-field"><label>{{ 'common.phone' | t }} *</label><input class="sx-input" dir="ltr" name="phoneNumber" [(ngModel)]="f.phoneNumber" [disabled]="saving" /></div>
            <div class="sx-field"><label>{{ 'login.password' | t }} *</label><input class="sx-input" type="password" name="password" [(ngModel)]="f.password" [disabled]="saving" /><p class="sx-hint">{{ 'validation.passwordRule' | t }}</p></div>
          </div>
          <h3 class="sx-section-title">{{ 'merchants.profile' | t }}</h3>
          <div class="sx-form-grid">
            <div class="sx-field"><label>{{ 'merchants.nameAr' | t }} *</label><input class="sx-input" dir="rtl" name="nameAr" [(ngModel)]="f.nameAr" [disabled]="saving" /></div>
            <div class="sx-field"><label>{{ 'merchants.nameEn' | t }} *</label><input class="sx-input" dir="ltr" name="nameEn" [(ngModel)]="f.nameEn" [disabled]="saving" /></div>
            <div class="sx-field"><label>{{ 'merchants.category' | t }} *</label><app-pick [options]="categoryOptions" name="category" [(ngModel)]="f.category" [disabled]="saving"></app-pick></div>
            <div class="sx-field"><label>{{ 'merchants.city' | t }}</label><app-pick [options]="cities" name="city" [(ngModel)]="f.cityId" [placeholder]="'common.choose' | t" [disabled]="saving"></app-pick></div>
            <div class="sx-field"><label>{{ 'merchants.phone' | t }} *</label><input class="sx-input" dir="ltr" name="phone" [(ngModel)]="f.phone" [disabled]="saving" /></div>
            <div class="sx-field"><label>{{ 'merchants.businessEmail' | t }} *</label><input class="sx-input" dir="ltr" name="businessEmail" [(ngModel)]="f.businessEmail" [disabled]="saving" /></div>
            <div class="sx-field"><label>{{ 'benefit.descAr' | t }}</label><input class="sx-input" dir="rtl" name="descAr" [(ngModel)]="f.descAr" [disabled]="saving" /></div>
            <div class="sx-field"><label>{{ 'benefit.descEn' | t }}</label><input class="sx-input" dir="ltr" name="descEn" [(ngModel)]="f.descEn" [disabled]="saving" /></div>
            <div class="sx-field"><label>Website</label><input class="sx-input" dir="ltr" name="website" [(ngModel)]="f.website" [disabled]="saving" /></div>
            <div class="sx-field"><label>Instagram</label><input class="sx-input" dir="ltr" name="instagram" [(ngModel)]="f.instagram" [disabled]="saving" /></div>
            <div class="sx-field"><label>Facebook</label><input class="sx-input" dir="ltr" name="facebook" [(ngModel)]="f.facebook" [disabled]="saving" /></div>
            <div class="sx-field">
              <label>{{ 'marketing.logo' | t }}</label>
              <sx-image-pick [file]="f.logoFile" [disabled]="saving" (fileChange)="f.logoFile = $event"></sx-image-pick>
            </div>
          </div>
          <div class="sx-banner tone-bad" *ngIf="saveError" role="alert"><span>{{ saveError }}</span></div>
        </form>
        <div sx-footer>
          <button type="button" class="btn btn-ghost" (click)="form = null" [disabled]="saving">{{ 'common.cancel' | t }}</button>
          <button type="submit" form="merchant-form" class="btn" [disabled]="saving">{{ 'common.save' | t }}</button>
        </div>
      </sx-modal>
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
  form: MerchantForm | null = null;
  saving = false;
  saveError = '';
  cities: PickOption[] = [];
  categoryOptions: PickOption[] = [];
  private readonly failedLogos = new Set<string>();

  readonly links = [
    { path: '/subscriptions/branches', label: 'nav.branches', icon: 'store' },
    { path: '/subscriptions/cashiers', label: 'nav.cashiers', icon: 'cashier' },
    { path: '/subscriptions/plans', label: 'nav.plans', icon: 'plans' },
    { path: '/subscriptions/subscriptions', label: 'nav.subscriptions', icon: 'subscriptions' },
    { path: '/subscriptions/cards', label: 'nav.cards', icon: 'card' },
    { path: '/subscriptions/reports/branchPerformance', label: 'nav.reports', icon: 'reports' },
  ];

  actionsFor(store: StoreCard): MenuAction[] {
    const links = this.links.map((link) => ({
      id: link.path,
      label: link.label,
      icon: link.icon,
    }));
    if (!this.session.isAdmin) {
      return links;
    }
    return [
      ...links,
      store.active === false
        ? { id: 'activate', label: 'merchants.activate', icon: 'play', tone: 'ok' as const }
        : { id: 'deactivate', label: 'merchants.deactivate', icon: 'pause', tone: 'warn' as const },
      { id: 'delete', label: 'merchants.delete', icon: 'xCircle', tone: 'danger' as const },
    ];
  }

  accentOf(store: StoreCard): string {
    if (store.brand === 'bubble') {
      return 'linear-gradient(90deg, #1a8fb5 0%, #f07a2a 100%)';
    }
    if (store.brand === 'forto') {
      return 'linear-gradient(90deg, #f07a12 0%, #f99621 100%)';
    }
    return BRAND_ACCENTS[0];
  }

  logoOf(store: StoreCard): string {
    return this.failedLogos.has(store.id) ? '' : store.logo;
  }

  hideLogo(id: string): void {
    this.failedLogos.add(id);
  }

  onMenu(store: StoreCard, action: MenuAction): void {
    if (action.id === 'deactivate' || action.id === 'activate') {
      void this.setActive(store, action.id === 'activate');
      return;
    }
    if (action.id === 'delete') {
      void this.remove(store);
      return;
    }
    this.openScope(store.id, action.id);
  }

  private async setActive(store: StoreCard, active: boolean): Promise<void> {
    const confirmed = await this.dialog.confirm({
      title: this.i18n.t(active ? 'merchants.activate' : 'merchants.deactivate'),
      message: this.i18n.t(active ? 'merchants.activateMsg' : 'merchants.deactivateMsg'),
      details: [{ label: this.i18n.t('common.merchant'), value: store.name }],
      tone: active ? 'default' : 'warn',
      reason: 'none',
      confirmLabel: this.i18n.t(active ? 'merchants.activate' : 'merchants.deactivate'),
      run: () => this.http.post(`${environment.apiUrl}/Merchants/${store.id}/${active ? 'activate' : 'deactivate'}`, {}),
    });
    if (!confirmed) return;
    this.toast.success(this.i18n.t(active ? 'merchants.activated' : 'merchants.deactivated'));
    this.load();
  }

  private async remove(store: StoreCard): Promise<void> {
    const removed = await this.dialog.confirm({
      title: this.i18n.t('merchants.delete'),
      message: this.i18n.t('merchants.deleteMsg'),
      details: [{ label: this.i18n.t('common.merchant'), value: store.name }],
      tone: 'danger',
      irreversible: true,
      reason: 'none',
      confirmLabel: this.i18n.t('merchants.delete'),
      run: () => this.http.delete(`${environment.apiUrl}/Merchants/${store.id}`),
    });
    if (!removed) return;
    this.toast.success(this.i18n.t('merchants.deleted'));
    this.load();
  }

  trackStore(_: number, store: StoreCard): string {
    return store.id;
  }

  constructor(
    private readonly http: HttpClient,
    private readonly api: SubscriptionsApi,
    private readonly scope: SubScopeService,
    private readonly router: Router,
    private readonly toast: ToastService,
    private readonly dialog: DialogService,
    readonly i18n: I18nService,
    readonly session: SubSessionService,
    readonly view: ViewStyleService,
  ) {}

  openScope(merchantId: string, path: string): void {
    this.scope.setMerchant(merchantId);
    void this.router.navigateByUrl(path);
  }

  ngOnInit(): void {
    this.categoryOptions = [1, 2, 3, 4, 5, 6, 7].map((id) => ({ value: String(id), label: this.i18n.t('merchants.cat.' + id) }));
    this.load();
  }

  openCreate(): void {
    this.saveError = '';
    this.form = {
      fullName: '',
      email: '',
      password: '',
      phoneNumber: '',
      nameAr: '',
      nameEn: '',
      category: '1',
      cityId: '',
      phone: '',
      businessEmail: '',
      descAr: '',
      descEn: '',
      website: '',
      instagram: '',
      facebook: '',
      logoFile: null,
    };
    this.http.get<unknown>(`${environment.apiUrl}/Cities`).subscribe({
      next: (body) => {
        const rows = Array.isArray(body) ? body : [];
        this.cities = rows
          .filter((row): row is Record<string, unknown> => !!row && typeof row === 'object')
          .map((row) => ({
            value: String(row['id'] ?? ''),
            label: String(row['nameAr'] || row['name'] || row['nameEn'] || ''),
          }))
          .filter((row) => row.value);
      },
      error: () => (this.cities = []),
    });
  }

  save(): void {
    const f = this.form;
    if (!f || this.saving) return;
    if (!f.fullName.trim() || !f.email.trim() || !f.password || !f.phoneNumber.trim() || !f.nameAr.trim() || !f.nameEn.trim() || !f.phone.trim() || !f.businessEmail.trim()) {
      this.saveError = this.i18n.t('validation.required');
      return;
    }
    if (f.password.length < 6 || !/[A-Z]/.test(f.password) || !/[a-z]/.test(f.password) || !/\d/.test(f.password)) {
      this.saveError = this.i18n.t('validation.passwordRule');
      return;
    }
    if (f.logoFile) {
      const fileError = imageFileError(f.logoFile);
      if (fileError) {
        this.saveError = this.i18n.t(fileError === 'size' ? 'validation.imageSize' : 'validation.imageFile');
        return;
      }
    }
    const input: MerchantCreateInput = {
      fullName: f.fullName.trim(),
      email: f.email.trim(),
      password: f.password,
      phoneNumber: f.phoneNumber.trim(),
      businessName: { ar: f.nameAr.trim(), en: f.nameEn.trim() },
      category: Number(f.category) || 1,
      description: { ar: f.descAr.trim(), en: f.descEn.trim() },
      phone: f.phone.trim(),
      businessEmail: f.businessEmail.trim(),
      website: f.website.trim() || null,
      instagram: f.instagram.trim() || null,
      facebook: f.facebook.trim() || null,
      cityId: f.cityId || null,
      logoFile: f.logoFile,
    };
    this.saving = true;
    this.saveError = '';
    this.api.createMerchant(input).subscribe({
      next: () => {
        this.saving = false;
        this.form = null;
        this.toast.success(this.i18n.t('merchants.created'));
        this.load();
      },
      error: (error: unknown) => {
        this.saving = false;
        this.saveError = asApiError(error).message;
      },
    });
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
    const merchants = this.http.get<unknown>(`${environment.apiUrl}/Merchants/manage`).pipe(catchError(() => get('/Merchants')));
    forkJoin({ merchants, cities: get('/Cities'), categories: get('/Merchants/categories') })
      .subscribe({
      next: ({ merchants, cities, categories }) => {
        const cityName = new Map(rows(cities).map((row) => [str(row, 'id'), str(row, 'nameAr', 'name') || str(row, 'nameEn')]));
        const categoryName = new Map(rows(categories).map((row) => [str(row, 'id', 'value'), str(row, 'nameAr', 'name', 'label') || str(row, 'nameEn')]));
        this.stores = rows(merchants).map((row) => {
          const id = str(row, 'id');
          const categoryId = str(row, 'category', 'categoryId');
          const name = str(row, 'businessNameAr', 'nameAr', 'name') || str(row, 'businessNameEn', 'nameEn');
          const brand = brandOf(name, str(row, 'businessNameEn', 'nameEn'));
          const branches = rows(row['branches']).map((branch) => ({
            id: str(branch, 'id'),
            merchantId: id,
            name: str(branch, 'branchNameAr', 'branchName') || str(branch, 'branchNameEn'),
            address: str(branch, 'addressAr', 'address') || str(branch, 'addressEn'),
            phone: str(branch, 'phone'),
          }));
          return {
            id,
            name,
            initial: name.trim().charAt(0) || 'م',
            logo: logoOf(brand, str(row, 'logoUrl')),
            brand,
            categoryId,
            category: categoryAr(str(row, 'categoryNameAr') || categoryName.get(categoryId) || str(row, 'categoryName', 'category')),
            description: str(row, 'descriptionAr', 'description') || str(row, 'descriptionEn'),
            city: str(row, 'cityNameAr', 'cityName') || cityName.get(str(row, 'cityId')) || '',
            phone: str(row, 'phone'),
            offers: num(row, 'activeOffers', 'offersCount', 'offerCount'),
            active: typeof row['isActive'] === 'boolean' ? row['isActive'] : null,
            branches,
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

function brandOf(...names: string[]): '' | 'bubble' | 'forto' {
  const text = names.join(' ').toLowerCase();
  if (text.includes('بابل') || text.includes('bubble')) {
    return 'bubble';
  }
  if (text.includes('فورتو') || text.includes('forto')) {
    return 'forto';
  }
  return '';
}

function logoOf(brand: '' | 'bubble' | 'forto', apiLogo: string): string {
  if (brand === 'bubble') {
    return 'assets/merchants/bubble-hope-logo.png';
  }
  if (brand === 'forto') {
    return 'assets/merchants/forto-logo.jpg?v=castle';
  }
  return apiLogo;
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

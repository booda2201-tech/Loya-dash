import { HttpClient } from '@angular/common/http';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { PickOption } from '../../../shared/pick/pick.component';
import { environment } from '../../../../environments/environment';
import { SubscriptionsApi, asApiError } from '../../core/api';
import { I18nService } from '../../core/i18n.service';
import { imageFileError } from '../../core/marketing';
import { Loader } from '../../core/loader';
import { MerchantProfile, MerchantProfileInput } from '../../core/models';
import { SubSessionService } from '../../core/session.service';
import { ToastService } from '../../core/toast.service';

const CATEGORIES: PickOption[] = [
  { value: '1', label: 'مقهى' },
  { value: '2', label: 'مطعم' },
  { value: '3', label: 'مغسلة سيارات' },
  { value: '4', label: 'صالون' },
  { value: '5', label: 'جيم' },
  { value: '6', label: 'تجزئة' },
  { value: '7', label: 'مخبز' },
];

@Component({
  selector: 'sx-merchant-detail-page',
  template: `
    <div class="sx-page">
      <a class="sx-back" routerLink="/subscriptions/merchants"><sx-icon [name]="i18n.isRtl ? 'chevronEnd' : 'chevronStart'"></sx-icon>{{ 'nav.merchants' | t }}</a>
      <sx-head [title]="'merchants.details' | t" [subtitle]="'merchants.adminReadOnly' | t"></sx-head>
      <sx-state *ngIf="loader.error as err" [code]="err.code" [message]="err.message" [retryable]="true" (retry)="load()"></sx-state>
      <div *ngIf="!loader.data && !loader.error" class="sx-skel-stack"><i class="sx-skel sx-skel-title"></i><i class="sx-skel sx-skel-chart"></i></div>
      <article class="sx-merchant-dossier" *ngIf="loader.data as m">
        <header class="sx-merchant-hero" [class.has-cover]="coverOk && !!coverOf(m)">
          <img *ngIf="coverOk && coverOf(m)" class="sx-merchant-cover" [src]="coverOf(m)" alt="" (error)="coverOk = false" />
          <div class="sx-merchant-hero-body">
            <img *ngIf="logoOk && logoOf(m)" class="sx-merchant-logo" [src]="logoOf(m)" [alt]="nameOf(m)" (error)="logoOk = false" />
            <i *ngIf="!logoOk || !logoOf(m)" class="sx-merchant-logo is-fallback" aria-hidden="true">{{ initialOf(m) }}</i>
            <div class="sx-merchant-copy">
              <div class="sx-merchant-tags">
                <span *ngIf="m.categoryName">{{ m.categoryName }}</span>
                <span *ngIf="cityOf(m)"><sx-icon name="mapPin"></sx-icon>{{ cityOf(m) }}</span>
              </div>
              <h2>{{ nameOf(m) }}</h2>
              <p *ngIf="descOf(m)">{{ descOf(m) }}</p>
            </div>
          </div>
        </header>

        <div class="sx-merchant-facts">
          <div class="sx-merchant-fact">
            <span class="sx-nav-ico"><sx-icon name="phone"></sx-icon></span>
            <div>
              <small>{{ 'common.phone' | t }}</small>
              <strong dir="ltr">{{ m.phone || '—' }}</strong>
            </div>
          </div>
          <div class="sx-merchant-fact">
            <span class="sx-nav-ico"><sx-icon name="inbox"></sx-icon></span>
            <div>
              <small>{{ 'customer.email' | t }}</small>
              <strong dir="ltr">{{ m.businessEmail || '—' }}</strong>
            </div>
          </div>
          <div class="sx-merchant-fact">
            <span class="sx-nav-ico"><sx-icon name="mapPin"></sx-icon></span>
            <div>
              <small>{{ 'merchants.city' | t }}</small>
              <strong>{{ cityOf(m) || '—' }}</strong>
            </div>
          </div>
        </div>

        <div class="sx-merchant-links" *ngIf="m.website || m.instagram || m.facebook || m.application">
          <a *ngIf="m.website" class="sx-merchant-link" [href]="hrefOf(m.website)" target="_blank" rel="noopener noreferrer">
            <span class="sx-nav-ico"><sx-icon name="globe"></sx-icon></span>
            <span>
              <small>Website</small>
              <strong dir="ltr">{{ m.website }}</strong>
            </span>
          </a>
          <a *ngIf="m.instagram" class="sx-merchant-link" [href]="hrefOf(m.instagram)" target="_blank" rel="noopener noreferrer">
            <span class="sx-nav-ico"><sx-icon name="camera"></sx-icon></span>
            <span>
              <small>Instagram</small>
              <strong dir="ltr">{{ m.instagram }}</strong>
            </span>
          </a>
          <a *ngIf="m.facebook" class="sx-merchant-link" [href]="hrefOf(m.facebook)" target="_blank" rel="noopener noreferrer">
            <span class="sx-nav-ico"><sx-icon name="globe"></sx-icon></span>
            <span>
              <small>Facebook</small>
              <strong dir="ltr">{{ m.facebook }}</strong>
            </span>
          </a>
          <a *ngIf="m.application" class="sx-merchant-link" [href]="hrefOf(m.application)" target="_blank" rel="noopener noreferrer">
            <span class="sx-nav-ico"><sx-icon name="digital"></sx-icon></span>
            <span>
              <small>App</small>
              <strong dir="ltr">{{ m.application }}</strong>
            </span>
          </a>
        </div>
      </article>
    </div>
  `,
})
export class MerchantDetailPageComponent implements OnInit, OnDestroy {
  readonly loader = new Loader<MerchantProfile>();
  logoOk = true;
  coverOk = true;
  private id = '';

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly route: ActivatedRoute,
    readonly i18n: I18nService,
  ) {}

  ngOnInit(): void {
    this.id = this.route.snapshot.paramMap.get('id') ?? '';
    this.load();
  }

  ngOnDestroy(): void {
    this.loader.destroy();
  }

  load(): void {
    this.logoOk = true;
    this.coverOk = true;
    this.loader.run(this.api.merchantById(this.id));
  }

  nameOf(merchant: MerchantProfile): string {
    return this.i18n.loc(merchant.businessName);
  }

  initialOf(merchant: MerchantProfile): string {
    return this.nameOf(merchant).trim().slice(0, 2) || 'م';
  }

  cityOf(merchant: MerchantProfile): string {
    const city = this.i18n.loc(merchant.cityName);
    return city === '—' ? '' : city;
  }

  descOf(merchant: MerchantProfile): string {
    const description = this.i18n.loc(merchant.description);
    return description === '—' ? '' : description;
  }

  hrefOf(url: string): string {
    return /^https?:\/\//i.test(url) ? url : `https://${url}`;
  }

  logoOf(merchant: MerchantProfile): string {
    const name = `${merchant.businessName.ar} ${merchant.businessName.en}`.toLowerCase();
    if (name.includes('بابل') || name.includes('bubble')) {
      return 'assets/merchants/bubble-hope-logo.png';
    }
    if (name.includes('فورتو') || name.includes('forto')) {
      return 'assets/merchants/forto-logo.jpg?v=castle';
    }
    return merchant.logoUrl ?? '';
  }

  coverOf(merchant: MerchantProfile): string {
    const name = `${merchant.businessName.ar} ${merchant.businessName.en}`.toLowerCase();
    if (name.includes('بابل') || name.includes('bubble')) {
      return 'assets/merchants/bubble-hope-cover.jpg';
    }
    if (name.includes('فورتو') || name.includes('forto')) {
      return 'assets/merchants/forto-cover.jpg';
    }
    return merchant.coverImageUrl ?? '';
  }
}

@Component({
  selector: 'sx-merchant-profile-page',
  template: `
    <div class="sx-page">
      <sx-head [title]="'merchants.profile' | t" [subtitle]="'merchants.profileHint' | t"></sx-head>
      <sx-state *ngIf="!session.isMerchant" code="FORBIDDEN"></sx-state>
      <ng-container *ngIf="session.isMerchant">
        <sx-state *ngIf="loader.error as err" [code]="err.code" [message]="err.message" [retryable]="true" (retry)="load()"></sx-state>
        <div *ngIf="!loader.data && !loader.error && !creating" class="sx-skel-stack"><i class="sx-skel sx-skel-chart"></i></div>
        <form class="card sx-panel sx-form" *ngIf="form" (ngSubmit)="save()" novalidate>
          <div class="sx-form-grid">
            <div class="sx-field"><label>{{ 'benefit.nameAr' | t }} *</label><input class="sx-input" dir="rtl" name="nameAr" [(ngModel)]="form.businessName.ar" /></div>
            <div class="sx-field"><label>{{ 'benefit.nameEn' | t }} *</label><input class="sx-input" dir="ltr" name="nameEn" [(ngModel)]="form.businessName.en" /></div>
            <div class="sx-field"><label>{{ 'merchants.category' | t }} *</label><app-pick [options]="categories" name="category" [(ngModel)]="category"></app-pick></div>
            <div class="sx-field"><label>{{ 'merchants.city' | t }}</label><app-pick [options]="cities" name="city" [(ngModel)]="cityId" [placeholder]="'common.choose' | t"></app-pick></div>
            <div class="sx-field"><label>{{ 'common.phone' | t }} *</label><input class="sx-input" dir="ltr" name="phone" [(ngModel)]="form.phone" /></div>
            <div class="sx-field"><label>{{ 'customer.email' | t }} *</label><input class="sx-input" dir="ltr" name="email" [(ngModel)]="form.businessEmail" /></div>
            <div class="sx-field"><label>{{ 'benefit.descAr' | t }}</label><input class="sx-input" dir="rtl" name="descAr" [(ngModel)]="form.description.ar" /></div>
            <div class="sx-field"><label>{{ 'benefit.descEn' | t }}</label><input class="sx-input" dir="ltr" name="descEn" [(ngModel)]="form.description.en" /></div>
            <div class="sx-field"><label>Website</label><input class="sx-input" dir="ltr" name="website" [(ngModel)]="form.website" /></div>
            <div class="sx-field"><label>Instagram</label><input class="sx-input" dir="ltr" name="instagram" [(ngModel)]="form.instagram" /></div>
            <div class="sx-field"><label>Facebook</label><input class="sx-input" dir="ltr" name="facebook" [(ngModel)]="form.facebook" /></div>
            <div class="sx-field">
              <label>{{ 'marketing.logo' | t }}</label>
              <sx-image-pick [url]="clearLogo ? '' : form.logoUrl" [file]="logoFile" (fileChange)="onLogo($event)" (cleared)="onClearLogo()"></sx-image-pick>
            </div>
            <div class="sx-field" *ngIf="form.coverImageUrl">
              <label>{{ 'marketing.cover' | t }}</label>
              <sx-image-preview [url]="form.coverImageUrl"></sx-image-preview>
            </div>
          </div>
          <div class="sx-banner tone-bad" *ngIf="saveError"><span>{{ saveError }}</span></div>
          <div class="sx-banner tone-ok" *ngIf="saved">{{ 'merchants.saved' | t }}</div>
          <button type="submit" class="btn" [disabled]="saving">{{ 'common.save' | t }}</button>
        </form>
      </ng-container>
    </div>
  `,
})
export class MerchantProfilePageComponent implements OnInit, OnDestroy {
  readonly loader = new Loader<MerchantProfile>();
  form: MerchantProfileInput | null = null;
  categories = CATEGORIES;
  cities: PickOption[] = [];
  category = '1';
  cityId = '';
  creating = false;
  saving = false;
  saved = false;
  saveError = '';
  logoFile: File | null = null;
  clearLogo = false;

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly http: HttpClient,
    readonly session: SubSessionService,
    readonly i18n: I18nService,
    private readonly toast: ToastService,
  ) {}

  ngOnInit(): void {
    this.categories = CATEGORIES.map((item) => ({ value: item.value, label: this.i18n.t('merchants.cat.' + item.value) }));
    if (!this.session.isMerchant) return;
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
    this.load();
  }

  ngOnDestroy(): void {
    this.loader.destroy();
  }

  load(): void {
    this.creating = false;
    this.api.myMerchantProfile().subscribe({
      next: (profile) => {
        this.loader.data = profile;
        this.loader.error = null;
        this.fill(profile);
      },
      error: (error: unknown) => {
        const err = asApiError(error);
        if (err.code === 'NOT_FOUND') {
          this.creating = true;
          this.loader.error = null;
          this.fill({
            id: '',
            businessName: { ar: '', en: '' },
            category: 1,
            categoryName: '',
            logoUrl: null,
            coverImageUrl: null,
            description: { ar: '', en: '' },
            phone: '',
            businessEmail: '',
            website: null,
            application: null,
            instagram: null,
            facebook: null,
            cityId: null,
            cityName: { ar: '', en: '' },
            isCompleted: false,
          });
          return;
        }
        this.loader.error = err;
      },
    });
  }

  save(): void {
    if (!this.form || this.saving) return;
    if (!this.form.businessName.ar.trim() || !this.form.businessName.en.trim() || !this.form.phone.trim() || !this.form.businessEmail.trim()) {
      this.saveError = this.i18n.t('validation.required');
      return;
    }
    if (this.logoFile) {
      const fileError = imageFileError(this.logoFile);
      if (fileError) {
        this.saveError = this.i18n.t(fileError === 'size' ? 'validation.imageSize' : 'validation.imageFile');
        return;
      }
    }
    this.saving = true;
    this.saved = false;
    this.saveError = '';
    this.api
      .saveMerchantProfile(
        {
          ...this.form,
          category: Number(this.category) || 1,
          cityId: this.cityId || null,
          logoUrl: this.clearLogo ? null : this.form.logoUrl?.trim() || null,
          coverImageUrl: this.form.coverImageUrl?.trim() || null,
          logoFile: this.logoFile,
          clearLogo: this.clearLogo,
          website: this.form.website?.trim() || null,
          instagram: this.form.instagram?.trim() || null,
          facebook: this.form.facebook?.trim() || null,
        },
        this.creating,
      )
      .subscribe({
        next: () => {
          this.saving = false;
          this.saved = true;
          this.creating = false;
          this.logoFile = null;
          this.clearLogo = false;
          this.toast.success(this.i18n.t('merchants.saved'));
          this.load();
        },
        error: (error: unknown) => {
          this.saving = false;
          this.saveError = asApiError(error).message;
        },
      });
  }

  private fill(profile: MerchantProfile): void {
    this.form = {
      businessName: { ...profile.businessName },
      category: profile.category ?? 1,
      logoUrl: profile.logoUrl,
      coverImageUrl: profile.coverImageUrl,
      description: { ...profile.description },
      phone: profile.phone,
      businessEmail: profile.businessEmail,
      website: profile.website,
      application: profile.application,
      instagram: profile.instagram,
      facebook: profile.facebook,
      cityId: profile.cityId,
    };
    this.category = String(profile.category ?? 1);
    this.cityId = profile.cityId ?? '';
    this.logoFile = null;
    this.clearLogo = false;
  }

  onLogo(file: File | null): void {
    this.logoFile = file;
    if (file) this.clearLogo = false;
  }

  onClearLogo(): void {
    this.logoFile = null;
    this.clearLogo = !!this.form?.logoUrl;
  }
}

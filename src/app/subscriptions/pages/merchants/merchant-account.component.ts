import { HttpClient } from '@angular/common/http';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { PickOption } from '../../../shared/pick/pick.component';
import { environment } from '../../../../environments/environment';
import { SubscriptionsApi, asApiError } from '../../core/api';
import { I18nService } from '../../core/i18n.service';
import { Loader } from '../../core/loader';
import { MerchantProfile, MerchantProfileInput } from '../../core/models';
import { SubSessionService } from '../../core/session.service';
import { ToastService } from '../../core/toast.service';

const CATEGORIES: PickOption[] = [
  { value: '1', label: 'Cafe' },
  { value: '2', label: 'Restaurant' },
  { value: '3', label: 'CarWash' },
  { value: '4', label: 'Salon' },
  { value: '5', label: 'Gym' },
  { value: '6', label: 'Retail' },
  { value: '7', label: 'Bakery' },
];

@Component({
  selector: 'sx-merchant-detail-page',
  template: `
    <div class="sx-page">
      <a class="sx-back" routerLink="/subscriptions/merchants"><sx-icon [name]="i18n.isRtl ? 'chevronEnd' : 'chevronStart'"></sx-icon>{{ 'nav.merchants' | t }}</a>
      <sx-head [title]="'merchants.details' | t" [subtitle]="'merchants.adminReadOnly' | t"></sx-head>
      <sx-state *ngIf="loader.error as err" [code]="err.code" [message]="err.message" [retryable]="true" (retry)="load()"></sx-state>
      <div *ngIf="!loader.data && !loader.error" class="sx-skel-stack"><i class="sx-skel sx-skel-title"></i><i class="sx-skel sx-skel-chart"></i></div>
      <article class="card sx-panel" *ngIf="loader.data as m">
        <dl class="sx-kv is-grid">
          <div><dt>{{ 'common.name' | t }}</dt><dd>{{ m.businessName | loc }}</dd></div>
          <div><dt>{{ 'merchants.category' | t }}</dt><dd>{{ m.categoryName || '—' }}</dd></div>
          <div><dt>{{ 'merchants.city' | t }}</dt><dd>{{ (m.cityName | loc) || '—' }}</dd></div>
          <div><dt>{{ 'common.phone' | t }}</dt><dd dir="ltr">{{ m.phone || '—' }}</dd></div>
          <div><dt>{{ 'customer.email' | t }}</dt><dd dir="ltr">{{ m.businessEmail || '—' }}</dd></div>
          <div><dt>{{ 'common.description' | t }}</dt><dd>{{ (m.description | loc) || '—' }}</dd></div>
          <div><dt>Website</dt><dd dir="ltr">{{ m.website || '—' }}</dd></div>
          <div><dt>Instagram</dt><dd dir="ltr">{{ m.instagram || '—' }}</dd></div>
          <div><dt>Facebook</dt><dd dir="ltr">{{ m.facebook || '—' }}</dd></div>
        </dl>
      </article>
    </div>
  `,
})
export class MerchantDetailPageComponent implements OnInit, OnDestroy {
  readonly loader = new Loader<MerchantProfile>();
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
    this.loader.run(this.api.merchantById(this.id));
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
            <div class="sx-field"><label>Logo URL</label><input class="sx-input" dir="ltr" name="logo" [(ngModel)]="form.logoUrl" /></div>
            <div class="sx-field"><label>Cover URL</label><input class="sx-input" dir="ltr" name="cover" [(ngModel)]="form.coverImageUrl" /></div>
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

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly http: HttpClient,
    readonly session: SubSessionService,
    readonly i18n: I18nService,
    private readonly toast: ToastService,
  ) {}

  ngOnInit(): void {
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
    if ((this.form.logoUrl && !/^https:\/\//i.test(this.form.logoUrl)) || (this.form.coverImageUrl && !/^https:\/\//i.test(this.form.coverImageUrl))) {
      this.saveError = this.i18n.t('validation.imageUrl');
      return;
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
          logoUrl: this.form.logoUrl?.trim() || null,
          coverImageUrl: this.form.coverImageUrl?.trim() || null,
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
  }
}

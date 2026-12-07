import { Component, OnInit } from '@angular/core';
import { forkJoin } from 'rxjs';
import { apiMessage, emptyMerchant } from '../../core/api/loya';
import { pageMetaFor } from '../../core/config/navigation';
import { Branch, City, Merchant, MerchantCategory, PageMeta } from '../../core/models';
import { AuthService } from '../../core/services/auth.service';
import { BranchesService } from '../../core/services/branches.service';
import { CitiesService } from '../../core/services/cities.service';
import { MerchantsService } from '../../core/services/merchants.service';
import { ScopeService } from '../../core/services/scope.service';
import { PickOption } from '../../shared/pick/pick.component';

interface CategoryChip {
  id: string;
  label: string;
}

@Component({
  selector: 'app-merchants',
  templateUrl: './merchants.component.html',
  styleUrls: ['./merchants.component.scss'],
})
export class MerchantsComponent implements OnInit {
  partners: Merchant[] = [];
  cities: City[] = [];
  branches: Branch[] = [];
  catalog: MerchantCategory[] = [];
  categoryChips: CategoryChip[] = [];
  activeCategoryId = '';
  activeCategoryLabel = 'الكل';
  meta: PageMeta = pageMetaFor('/merchants', null);
  profile = emptyMerchant();
  profileSaving = false;
  profileError = '';
  saving = false;
  formError = '';
  draft: Partial<Branch> = {
    name: '',
    nameEn: '',
    address: '',
    phone: '',
    cityId: '',
    isActive: true,
  };

  constructor(
    readonly auth: AuthService,
    private readonly scope: ScopeService,
    private readonly merchantsApi: MerchantsService,
    private readonly citiesApi: CitiesService,
    private readonly branchesApi: BranchesService,
  ) {}

  ngOnInit(): void {
    this.meta = pageMetaFor('/merchants', this.auth.user?.role ?? null);
    this.reload();
  }

  get visible(): Merchant[] {
    if (!this.activeCategoryId && this.activeCategoryLabel === 'الكل') {
      return this.partners;
    }
    return this.partners.filter((item) => this.matchesCategory(item));
  }

  get activeCount(): number {
    return this.partners.filter((item) => item.isActive).length;
  }

  get cityOptions(): PickOption[] {
    return this.cities.map((city) => ({
      value: city.id,
      label: city.nameAr,
      hint: city.name,
    }));
  }

  get categoryOptions(): PickOption[] {
    return this.catalog.map((item) => ({
      value: item.id,
      label: item.label,
      hint: item.name,
    }));
  }

  get hasProfile(): boolean {
    return !!this.profile.id && this.profile.id !== '0';
  }

  selectCategory(chip: CategoryChip): void {
    this.activeCategoryId = String(chip.id ?? '');
    this.activeCategoryLabel = chip.label;
  }

  isCategoryOn(chip: CategoryChip): boolean {
    return this.activeCategoryLabel === chip.label;
  }

  trackChip(_index: number, chip: CategoryChip): string {
    return `${chip.id}-${chip.label}`;
  }

  cityName(cityId: string): string {
    return this.cities.find((city) => city.id === cityId)?.nameAr ?? cityId;
  }

  storeBranches(merchantId: string): Branch[] {
    return this.branches.filter((item) => item.merchantId === merchantId);
  }

  saveProfile(): void {
    if (!this.profile.nameAr.trim() || !this.profile.name.trim()) {
      this.profileError = 'اسم المتجر بالعربي والإنجليزي مطلوب.';
      return;
    }
    this.profileSaving = true;
    this.profileError = '';
    const request = this.hasProfile
      ? this.merchantsApi.updateProfile(this.profile)
      : this.merchantsApi.createProfile(this.profile);
    request.subscribe({
      next: (row) => {
        this.profileSaving = false;
        this.profile = { ...this.profile, ...row };
        if (row.id) {
          this.auth.attachMerchantId(row.id);
        }
        this.reload();
      },
      error: (err) => {
        this.profileSaving = false;
        this.profileError = apiMessage(err, 'تعذر حفظ ملف المتجر.');
      },
    });
  }

  addBranch(): void {
    if (!this.hasProfile) {
      this.formError = 'أنشئ ملف المتجر أولاً.';
      return;
    }
    if (!this.draft.name) {
      this.formError = 'اسم الفرع مطلوب.';
      return;
    }
    this.saving = true;
    this.formError = '';
    this.branchesApi
      .create({
        ...this.draft,
        merchantId: this.profile.id || this.auth.merchantId,
      })
      .subscribe({
        next: (branch) => {
          this.branches = [...this.branches, branch];
          this.draft = { name: '', nameEn: '', address: '', phone: '', cityId: this.draft.cityId, isActive: true };
          this.saving = false;
        },
        error: (err) => {
          this.saving = false;
          this.formError = apiMessage(err, 'تعذر حفظ الفرع. راجع البيانات وحاول مرة أخرى.');
        },
      });
  }

  removeBranch(branch: Branch): void {
    this.branchesApi.remove(branch.id).subscribe({
      next: () => {
        this.branches = this.branches.filter((item) => item.id !== branch.id);
      },
    });
  }

  private withCategory(merchant: Merchant, catalog: MerchantCategory[]): Merchant {
    const byId = catalog.find(
      (item) => item.id && item.id !== '0' && String(item.id) === String(merchant.categoryId) && merchant.categoryId !== '0',
    );
    if (byId) {
      return { ...merchant, category: byId.label, categoryId: byId.id };
    }
    const needle = (merchant.category || '').trim().toLowerCase();
    const byName = catalog.find(
      (item) => item.label.toLowerCase() === needle || item.name.toLowerCase() === needle,
    );
    if (byName) {
      return { ...merchant, category: byName.label, categoryId: byName.id };
    }
    return merchant;
  }

  private matchesCategory(merchant: Merchant): boolean {
    const selectedId = String(this.activeCategoryId ?? '');
    const selectedLabel = this.activeCategoryLabel.trim().toLowerCase();
    if (merchant.category && merchant.category.trim().toLowerCase() === selectedLabel) {
      return true;
    }
    if (selectedId && selectedId !== '0' && String(merchant.categoryId) === selectedId) {
      return true;
    }
    const selected = this.catalog.find(
      (item) => String(item.id) === selectedId || item.label === this.activeCategoryLabel,
    );
    if (!selected) {
      return false;
    }
    const haystack = [merchant.category, merchant.categoryId, selectedId].map((value) =>
      String(value || '')
        .trim()
        .toLowerCase(),
    );
    return haystack.includes(selected.label.toLowerCase()) || haystack.includes(selected.name.toLowerCase());
  }

  private syncChips(): void {
    this.categoryChips = this.auth.isMerchant
      ? []
      : [{ id: '', label: 'الكل' }, ...this.catalog.map((item) => ({ id: String(item.id ?? ''), label: item.label }))];
  }

  private reload(): void {
    forkJoin({
      merchants: this.merchantsApi.list(),
      cities: this.citiesApi.list(),
      branches: this.branchesApi.list(),
      catalog: this.merchantsApi.catalog(),
    }).subscribe(({ merchants, cities, branches, catalog }) => {
      this.catalog = catalog.map((item) => ({ ...item, id: String(item.id ?? '') }));
      this.partners = this.scope.merchants(merchants).map((item) => this.withCategory(item, this.catalog));
      this.cities = cities;
      this.branches = this.scope.branches(branches);
      this.syncChips();
      if (!this.draft.cityId && cities[0]) {
        this.draft.cityId = cities[0].id;
      }
      if (this.auth.isMerchant) {
        const mine = this.partners[0];
        if (mine?.id) {
          this.profile = { ...emptyMerchant(), ...mine };
        } else if (!this.profile.id) {
          this.profile = {
            ...this.profile,
            cityId: this.profile.cityId || cities[0]?.id || '',
            categoryId: this.profile.categoryId || catalog[0]?.id || '',
          };
        }
      }
    });
  }
}

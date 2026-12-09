import { Injectable } from '@angular/core';
import { Observable, of } from 'rxjs';
import { shareReplay, tap } from 'rxjs/operators';
import { SubscriptionsApi } from './api';
import { Branch, Lookups, Merchant, PlanRef, StaffRef } from './models';
import { PickOption } from '../../shared/pick/pick.component';
import { I18nService } from './i18n.service';

/** Reference data for filters and pickers (merchants, branches, plans, staff). Loaded once per session. */
@Injectable()
export class SubLookupsService {
  data: Lookups = { merchants: [], branches: [], plans: [], staff: [] };
  private stream$: Observable<Lookups> | null = null;

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly i18n: I18nService,
  ) {}

  load(): Observable<Lookups> {
    if (!this.stream$) {
      this.stream$ = this.api.lookups().pipe(
        tap((data) => (this.data = data)),
        shareReplay(1),
      );
    }
    return this.stream$;
  }

  reset(): void {
    this.stream$ = null;
    this.data = { merchants: [], branches: [], plans: [], staff: [] };
  }

  merchant(id: string): Merchant | undefined {
    return this.data.merchants.find((item) => item.id === id);
  }

  branchesOf(merchantId: string): Branch[] {
    return merchantId === 'all' ? this.data.branches : this.data.branches.filter((item) => item.merchantId === merchantId);
  }

  plansOf(merchantId: string): PlanRef[] {
    return merchantId === 'all' ? this.data.plans : this.data.plans.filter((item) => item.merchantId === merchantId);
  }

  staffOf(merchantId: string): StaffRef[] {
    return merchantId === 'all' ? this.data.staff : this.data.staff.filter((item) => item.merchantId === merchantId);
  }

  merchantOptions(withAll: boolean): PickOption[] {
    const rows = this.data.merchants.map((item) => ({ value: item.id, label: this.i18n.loc(item.name) }));
    return withAll ? [{ value: 'all', label: this.i18n.t('scope.allMerchants') }, ...rows] : rows;
  }

  branchOptions(merchantId: string, withAll: boolean): PickOption[] {
    const rows = this.branchesOf(merchantId).map((item) => ({
      value: item.id,
      label: this.i18n.loc(item.name),
      hint: merchantId === 'all' ? this.i18n.loc(this.merchant(item.merchantId)?.name) : undefined,
    }));
    return withAll ? [{ value: 'all', label: this.i18n.t('scope.allBranches') }, ...rows] : rows;
  }

  planOptions(merchantId: string, withAll: boolean): PickOption[] {
    const rows = this.plansOf(merchantId).map((item) => ({ value: item.id, label: this.i18n.loc(item.name) }));
    return withAll ? [{ value: 'all', label: this.i18n.t('common.allPlans') }, ...rows] : rows;
  }

  staffOptions(merchantId: string, withAll: boolean): PickOption[] {
    const rows = this.staffOf(merchantId).map((item) => ({ value: item.id, label: item.name }));
    return withAll ? [{ value: 'all', label: this.i18n.t('common.allStaff') }, ...rows] : rows;
  }

  ready(): Observable<Lookups> {
    return this.data.merchants.length ? of(this.data) : this.load();
  }
}

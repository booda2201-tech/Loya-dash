import { Injectable } from '@angular/core';
import { Observable, Subject } from 'rxjs';
import { cairoDate, addDays } from './dates';
import { ScopeQuery } from './api';
import { SessionProfile } from './models';

export type RangePreset = 'today' | '7d' | '30d' | 'month' | 'custom';

const BRANCH_KEY = 'loya-sub-branch';

/**
 * Global filters: merchant (Super Admin), branch and date range. Pages subscribe to `changes$`
 * and reload; operations that need a Merchant Context read `merchantId` and refuse 'all'.
 */
@Injectable()
export class SubScopeService {
  merchantId = 'all';
  branchId = 'all';
  preset: RangePreset = '30d';
  from = addDays(cairoDate(), -29);
  to = cairoDate();

  private readonly subject = new Subject<void>();
  readonly changes$: Observable<void> = this.subject.asObservable();

  /** Cashiers are pinned to their own merchant and to the branches assigned to them. */
  private lockedMerchant: string | null = null;

  get merchantLocked(): boolean {
    return this.lockedMerchant !== null;
  }

  get hasMerchant(): boolean {
    return this.merchantId !== 'all';
  }

  init(profile: SessionProfile): void {
    if (profile.role === 'cashier' && profile.merchantId) {
      this.lockedMerchant = profile.merchantId;
      this.merchantId = profile.merchantId;
      const saved = localStorage.getItem(BRANCH_KEY);
      this.branchId = profile.branches.some((branch) => branch.id === saved)
        ? (saved as string)
        : (profile.branches[0]?.id ?? 'all');
    } else if (profile.role === 'merchant' && profile.merchantId) {
      // A merchant sees all of its own branches; it can narrow down to one but never leave its merchant.
      this.lockedMerchant = profile.merchantId;
      this.merchantId = profile.merchantId;
      this.branchId = 'all';
    } else {
      this.lockedMerchant = null;
      this.merchantId = 'all';
      this.branchId = 'all';
    }
    this.setPreset('30d', false);
  }

  setMerchant(id: string): void {
    if (this.lockedMerchant || id === this.merchantId) {
      return;
    }
    this.merchantId = id;
    this.branchId = 'all';
    this.subject.next();
  }

  setBranch(id: string): void {
    if (id === this.branchId) {
      return;
    }
    this.branchId = id;
    if (this.lockedMerchant) {
      localStorage.setItem(BRANCH_KEY, id);
    }
    this.subject.next();
  }

  setPreset(preset: RangePreset, notify = true): void {
    const today = cairoDate();
    this.preset = preset;
    if (preset === 'today') {
      this.from = today;
      this.to = today;
    } else if (preset === '7d') {
      this.from = addDays(today, -6);
      this.to = today;
    } else if (preset === '30d') {
      this.from = addDays(today, -29);
      this.to = today;
    } else if (preset === 'month') {
      this.from = `${today.slice(0, 8)}01`;
      this.to = today;
    }
    if (notify) {
      this.subject.next();
    }
  }

  setRange(from: string, to: string): void {
    this.preset = 'custom';
    this.from = from;
    this.to = to < from ? from : to;
    this.subject.next();
  }

  query(): ScopeQuery {
    return {
      merchantId: this.merchantId === 'all' ? undefined : this.merchantId,
      branchId: this.branchId === 'all' ? undefined : this.branchId,
      from: this.from,
      to: this.to,
    };
  }
}

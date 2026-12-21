import { Injectable } from '@angular/core';
import { Observable, Subject } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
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
  /** When set, a branch id outside this list is never sent. */
  private allowedBranchIds: string[] = [];
  private ownerId = '';

  constructor(private readonly auth: AuthService) {
    this.auth.user$.subscribe((user) => {
      const next = user?.id ?? '';
      if (this.ownerId && this.ownerId !== next) {
        this.clear();
      }
    });
  }

  get merchantLocked(): boolean {
    return this.lockedMerchant !== null;
  }

  get hasMerchant(): boolean {
    return this.merchantId !== 'all';
  }

  init(profile: SessionProfile): void {
    this.ownerId = profile.id;
    if (profile.role === 'cashier') {
      this.lockedMerchant = profile.merchantId ?? '';
      this.merchantId = profile.merchantId || 'all';
      this.allowedBranchIds = profile.branches.map((branch) => branch.id);
      const saved = this.readBranch(profile.id);
      if (this.allowedBranchIds.length === 1) {
        this.branchId = this.allowedBranchIds[0];
        this.writeBranch(profile.id, this.branchId);
      } else if (saved && this.allowedBranchIds.includes(saved)) {
        this.branchId = saved;
      } else {
        this.branchId = 'all';
        this.dropBranch(profile.id);
      }
    } else if (profile.role === 'merchant' && profile.merchantId) {
      // A merchant sees all of its own branches; it can narrow down to one but never leave its merchant.
      this.lockedMerchant = profile.merchantId;
      this.merchantId = profile.merchantId;
      this.allowedBranchIds = [];
      this.branchId = 'all';
    } else {
      this.lockedMerchant = null;
      this.allowedBranchIds = [];
      this.merchantId = 'all';
      this.branchId = 'all';
    }
    this.setPreset('30d', false);
  }

  clear(): void {
    this.lockedMerchant = null;
    this.allowedBranchIds = [];
    this.ownerId = '';
    this.merchantId = 'all';
    this.branchId = 'all';
    this.dropStoredBranches();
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
    if (this.allowedBranchIds.length && id !== 'all' && !this.allowedBranchIds.includes(id)) {
      return;
    }
    if (id === this.branchId) {
      return;
    }
    this.branchId = id;
    if (this.ownerId && this.allowedBranchIds.length) {
      if (id === 'all') this.dropBranch(this.ownerId);
      else this.writeBranch(this.ownerId, id);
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
      branchId: this.resolvedBranch(),
      from: this.from,
      to: this.to,
    };
  }

  private resolvedBranch(): string | undefined {
    if (this.allowedBranchIds.length) {
      return this.allowedBranchIds.includes(this.branchId) ? this.branchId : undefined;
    }
    return this.branchId === 'all' ? undefined : this.branchId;
  }

  private readBranch(userId: string): string | null {
    const saved = localStorage.getItem(`${BRANCH_KEY}:${userId}`);
    return saved && saved !== 'all' ? saved : null;
  }

  private writeBranch(userId: string, branchId: string): void {
    localStorage.setItem(`${BRANCH_KEY}:${userId}`, branchId);
  }

  private dropBranch(userId: string): void {
    localStorage.removeItem(`${BRANCH_KEY}:${userId}`);
  }

  private dropStoredBranches(): void {
    const keys: string[] = [];
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index);
      if (key === BRANCH_KEY || key?.startsWith(`${BRANCH_KEY}:`)) keys.push(key);
    }
    keys.forEach((key) => localStorage.removeItem(key));
  }
}

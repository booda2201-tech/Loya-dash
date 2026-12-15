import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { map, tap } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../core/services/auth.service';
import { ApiError, SubscriptionsApi } from './api';
import { SubRole, SessionProfile } from './models';
import { Permission, ROLE_PERMISSIONS } from './permissions';

const ROLE_KEY = 'loya-sub-role';
export const PREVIEW_ROLES: SubRole[] = ['superAdmin', 'merchant', 'cashier', 'customer'];

/**
 * Who is using the module and what the UI may show.
 *
 * With the mock on, the role is a preview switch. With the mock off, the role is the backend
 * role from the token (`Admin`, `Merchant`, `Cashier`, `User`). An unrecognized role is refused.
 */
@Injectable()
export class SubSessionService {
  profile: SessionProfile | null = null;
  /** Set when the session could not be loaded. The shell shows it instead of leaving the page blank. */
  bootError: ApiError | null = null;

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly auth: AuthService,
  ) {}

  get isPreview(): boolean {
    return environment.subscriptionMock;
  }

  get role(): SubRole {
    if (this.isPreview) {
      const saved = localStorage.getItem(ROLE_KEY) as SubRole | null;
      return saved && PREVIEW_ROLES.includes(saved) ? saved : 'superAdmin';
    }
    if (this.auth.isAdmin) {
      return 'superAdmin';
    }
    if (this.auth.isMerchant) {
      return 'merchant';
    }
    if (this.auth.isCashier) {
      return 'cashier';
    }
    if (this.auth.isCustomer) {
      return 'customer';
    }
    return 'customer';
  }

  /** Platform Super Admin (sees every merchant). */
  get isAdmin(): boolean {
    return this.role === 'superAdmin';
  }

  get isMerchant(): boolean {
    return this.role === 'merchant';
  }

  /** Super Admin or merchant: the management dashboard. */
  get isManager(): boolean {
    return this.role === 'superAdmin' || this.role === 'merchant';
  }

  get isCashier(): boolean {
    return this.role === 'cashier';
  }

  get isCustomer(): boolean {
    return this.role === 'customer';
  }

  get allowed(): boolean {
    if (this.isPreview) {
      return true;
    }
    return this.auth.isLoggedIn && (this.auth.isAdmin || this.auth.isMerchant || this.auth.isCashier || this.auth.isCustomer);
  }

  can(...permissions: Permission[]): boolean {
    const granted = ROLE_PERMISSIONS[this.role];
    return permissions.length === 0 || permissions.some((permission) => granted.includes(permission));
  }

  load(): Observable<SessionProfile> {
    return this.api.profile(this.role).pipe(tap((profile) => {
      this.profile = profile;
      this.bootError = null;
    }));
  }

  ensure(): Observable<boolean> {
    if (this.profile && this.profile.role === this.role) {
      return new Observable((observer) => {
        observer.next(true);
        observer.complete();
      });
    }
    return this.load().pipe(map(() => true));
  }

  preview(role: SubRole): void {
    localStorage.setItem(ROLE_KEY, role);
    this.profile = null;
  }
}

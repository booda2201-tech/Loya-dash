import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { BehaviorSubject, Observable, of, throwError } from 'rxjs';
import { catchError, map, switchMap, tap } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import {
  ApiMerchant,
  TOKEN_KEY,
  asId,
  claim,
  decodeJwt,
  extractToken,
  initialsFrom,
  roleFromAuth,
  unwrapOne,
} from '../api/loya';
import { clearAttempts } from '../../subscriptions/core/attempt-key';
import { AuthUser, Role } from '../models';

const LEGACY_KEYS = ['loya-session', 'loya-atelier-theme', 'loya-sidebar-collapsed'];

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly userSubject = new BehaviorSubject<AuthUser | null>(null);
  readonly user$ = this.userSubject.asObservable();

  constructor(
    private readonly router: Router,
    private readonly http: HttpClient,
  ) {}

  get user(): AuthUser | null {
    return this.userSubject.value;
  }

  get isLoggedIn(): boolean {
    return !!this.user;
  }

  get isAdmin(): boolean {
    return this.user?.role === 'admin';
  }

  get isMerchant(): boolean {
    return this.user?.role === 'merchant';
  }

  get isCashier(): boolean {
    return this.user?.role === 'cashier';
  }

  get isCustomer(): boolean {
    return this.user?.role === 'customer';
  }

  get merchantId(): string | undefined {
    return this.user?.merchantId;
  }

  get roleLabel(): string {
    if (this.isMerchant) {
      return 'شريك';
    }
    if (this.isAdmin) {
      return 'مدير';
    }
    if (this.isCashier) {
      return 'كاشير';
    }
    if (this.isCustomer) {
      return 'عميل';
    }
    return '';
  }

  hasRole(...roles: Role[]): boolean {
    return !!this.user && roles.includes(this.user.role);
  }

  restore(): Observable<void> {
    this.dropLegacyStorage();
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token) {
      return of(undefined);
    }
    return this.hydrateFromToken(token).pipe(
      tap((user) => this.setSession(user)),
      catchError(() => {
        this.clear();
        return of(undefined);
      }),
      map(() => undefined),
    );
  }

  login(emailOrPhone: string, password: string): Observable<AuthUser> {
    const identity = emailOrPhone.trim();
    return this.http.post<unknown>(`${environment.apiUrl}/Auth/login`, { emailOrPhone: identity, password }).pipe(
      switchMap((payload) => this.sessionFromAuth(payload)),
      tap((user) => this.enter(user)),
    );
  }

  register(input: {
    fullName: string;
    email: string;
    password: string;
    phoneNumber: string;
  }): Observable<AuthUser> {
    // Public registration creates a customer only. Merchant accounts are not self-assigned.
    return this.http
      .post<unknown>(`${environment.apiUrl}/Auth/register`, {
        fullName: input.fullName,
        email: input.email,
        password: input.password,
        phoneNumber: input.phoneNumber,
        role: 'User',
      })
      .pipe(
        switchMap((payload) => {
          if (extractToken(payload)) {
            return this.sessionFromAuth(payload);
          }
          return this.http
            .post<unknown>(`${environment.apiUrl}/Auth/login`, {
              emailOrPhone: input.email,
              password: input.password,
            })
            .pipe(switchMap((loginPayload) => this.sessionFromAuth(loginPayload)));
        }),
        tap((user) => this.enter(user)),
      );
  }

  forgotPassword(email: string): Observable<string> {
    return this.http
      .post<unknown>(`${environment.apiUrl}/Auth/forgot-password`, {
        email: email.trim(),
        resetBaseUrl: window.location.origin,
      })
      .pipe(
        map((payload) => {
          const row = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
          const message = typeof row['message'] === 'string' ? row['message'].trim() : '';
          return message || 'إذا كان البريد مسجلاً، هيوصلك رابط إعادة التعيين.';
        }),
      );
  }

  resetPassword(email: string, token: string, newPassword: string): Observable<void> {
    return this.http
      .post<unknown>(`${environment.apiUrl}/Auth/reset-password`, {
        email: email.trim(),
        token: token.trim(),
        newPassword,
      })
      .pipe(
        map((payload) => {
          const denied = authFailure(payload);
          if (denied) {
            throw new Error(denied);
          }
        }),
      );
  }

  enter(user: AuthUser): void {
    this.setSession(user);
    void this.router.navigateByUrl('/');
  }

  expire(): void {
    this.clear();
    void this.router.navigateByUrl('/login');
  }

  attachMerchantId(id: string): void {
    const user = this.user;
    if (!user || !id) {
      return;
    }
    this.setSession({ ...user, merchantId: id });
  }

  logout(): void {
    this.clear();
    void this.router.navigateByUrl('/login');
  }

  private sessionFromAuth(payload: unknown): Observable<AuthUser> {
    const denied = authFailure(payload);
    if (denied) {
      return throwError(() => new Error(denied));
    }
    const token = extractToken(payload);
    if (!token) {
      return throwError(() => new Error('no-token'));
    }
    localStorage.setItem(TOKEN_KEY, token);
    return this.hydrateFromToken(token);
  }

  private hydrateFromToken(token: string): Observable<AuthUser> {
    return this.http.get<unknown>(`${environment.apiUrl}/Auth/me`).pipe(
      map((profile) => this.fromProfile(profile, token)),
      catchError((error: HttpErrorResponse) => {
        if (error.status === 401) {
          return throwError(() => error);
        }
        return of(this.fromProfile({}, token));
      }),
      switchMap((user) => {
        if (!user || user.role === 'user') {
          this.clear();
          return throwError(() => new Error('unknown-role'));
        }
        return this.withMerchant(user);
      }),
    );
  }

  private withMerchant(user: AuthUser): Observable<AuthUser> {
    if (user.role !== 'merchant' || user.merchantId) {
      return of(user);
    }
    return this.http.get<unknown>(`${environment.apiUrl}/Merchants/me`).pipe(
      map((profile) => {
        const row = unwrapOne<ApiMerchant>(profile);
        return { ...user, merchantId: asId(row?.id) || user.merchantId };
      }),
    );
  }

  private fromProfile(profile: unknown, token: string): AuthUser | null {
    const raw = unwrapOne<unknown>(profile);
    const source =
      raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
    const nested = source['user'] ?? source['profile'] ?? source;
    const bag =
      nested && typeof nested === 'object' && !Array.isArray(nested)
        ? (nested as Record<string, unknown>)
        : {};
    const jwt = decodeJwt(token);
    const role = roleFromAuth(bag, jwt);
    if (!role || role === 'user') {
      return null;
    }
    const name = String(
      claim(bag, 'name', 'fullName', 'userName', 'displayName') ??
        claim(jwt, 'unique_name', 'name', 'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/name') ??
        'مستخدم لويا',
    );
    const email = String(
      claim(bag, 'email') ??
        claim(jwt, 'email', 'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress') ??
        '',
    );
    const id = asId(
      claim(bag, 'id', 'userId') ??
        claim(jwt, 'sub', 'nameid', 'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/nameidentifier') ??
        email,
    );
    const merchantId = asId(
      claim(bag, 'merchantId', 'merchantProfileId') ?? claim(jwt, 'merchantId'),
    );
    return {
      id,
      name,
      email,
      role,
      avatarInitials: initialsFrom(name),
      merchantId: merchantId || undefined,
    };
  }

  private setSession(user: AuthUser): void {
    this.userSubject.next(user);
  }

  private clear(): void {
    localStorage.removeItem(TOKEN_KEY);
    this.dropLegacyStorage();
    this.dropBranchStorage();
    clearAttempts();
    this.userSubject.next(null);
  }

  private dropBranchStorage(): void {
    const keys: string[] = [];
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index);
      if (key === 'loya-sub-branch' || key?.startsWith('loya-sub-branch:')) keys.push(key);
    }
    keys.forEach((key) => localStorage.removeItem(key));
  }

  private dropLegacyStorage(): void {
    LEGACY_KEYS.forEach((key) => localStorage.removeItem(key));
  }
}

function authFailure(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') {
    return null;
  }
  const row = payload as Record<string, unknown>;
  if (row['succeeded'] !== false) {
    return null;
  }
  const errors = row['errors'];
  if (Array.isArray(errors)) {
    const text = errors.filter((item) => typeof item === 'string' && item.trim()).join(' ');
    if (text) {
      return text;
    }
  }
  return 'تعذر الدخول. تأكد من البريد أو رقم الهاتف وكلمة المرور.';
}

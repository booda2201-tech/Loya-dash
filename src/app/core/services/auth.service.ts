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
import { NAV_ITEMS } from '../config/navigation';
import { AuthUser, NavItem, Role } from '../models';

const LEGACY_KEYS = ['loya-session', 'loya-atelier-theme', 'loya-sidebar-collapsed'];

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly userSubject = new BehaviorSubject<AuthUser | null>(null);
  readonly user$ = this.userSubject.asObservable();
  navItems: NavItem[] = [];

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

  login(emailOrPhone: string, password: string, fallbackRole?: Role): Observable<AuthUser> {
    const identity = emailOrPhone.trim();
    const phone = /^[+0-9]{8,}$/.test(identity.replace(/\s/g, ''));
    const body: Record<string, string> = {
      emailOrPhone: identity,
      password,
      userName: identity,
    };
    if (phone) {
      body['phoneNumber'] = identity.replace(/\s/g, '');
    } else {
      body['email'] = identity;
    }
    return this.http.post<unknown>(`${environment.apiUrl}/Auth/login`, body).pipe(
      switchMap((payload) => this.sessionFromAuth(payload, fallbackRole)),
      tap((user) => this.enter(user)),
    );
  }

  register(input: {
    fullName: string;
    email: string;
    password: string;
    phoneNumber: string;
    role: Role;
  }): Observable<AuthUser> {
    const role = input.role === 'merchant' ? 'Merchant' : 'Admin';
    return this.http
      .post<unknown>(`${environment.apiUrl}/Auth/register`, {
        fullName: input.fullName,
        email: input.email,
        password: input.password,
        phoneNumber: input.phoneNumber,
        role,
      })
      .pipe(
        switchMap((payload) => {
          if (extractToken(payload)) {
            return this.sessionFromAuth(payload, input.role);
          }
          return this.http
            .post<unknown>(`${environment.apiUrl}/Auth/login`, {
              emailOrPhone: input.email,
              password: input.password,
              email: input.email,
              userName: input.email,
            })
            .pipe(switchMap((loginPayload) => this.sessionFromAuth(loginPayload, input.role)));
        }),
        tap((user) => this.enter(user)),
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

  private sessionFromAuth(payload: unknown, fallbackRole?: Role): Observable<AuthUser> {
    const token = extractToken(payload);
    if (!token) {
      throw new Error('no-token');
    }
    localStorage.setItem(TOKEN_KEY, token);
    return this.hydrateFromToken(token, fallbackRole);
  }

  private hydrateFromToken(token: string, fallbackRole?: Role): Observable<AuthUser> {
    return this.http.get<unknown>(`${environment.apiUrl}/Auth/me`).pipe(
      map((profile) => this.fromProfile(profile, token)),
      catchError((error: HttpErrorResponse) => {
        if (error.status === 401) {
          return throwError(() => error);
        }
        return of(this.fromProfile({}, token));
      }),
      switchMap((user) => this.inferRole(user, fallbackRole)),
      switchMap((user) => this.withMerchant(user)),
    );
  }

  private inferRole(user: AuthUser, fallbackRole?: Role): Observable<AuthUser> {
    if (user.role === 'admin' || user.role === 'merchant') {
      return of(user);
    }
    if (fallbackRole === 'admin' || fallbackRole === 'merchant') {
      return of({ ...user, role: fallbackRole });
    }
    return this.http.get<unknown>(`${environment.apiUrl}/Merchants/me`).pipe(
      map((profile) => {
        const row = unwrapOne<ApiMerchant>(profile);
        if (row && row.id != null && String(row.id) !== '' && String(row.id) !== '0') {
          return { ...user, role: 'merchant' as Role, merchantId: asId(row.id) };
        }
        return { ...user, role: 'admin' as Role };
      }),
      catchError(() => of({ ...user, role: 'admin' as Role })),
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
      catchError(() => of(user)),
    );
  }

  private fromProfile(profile: unknown, token: string): AuthUser {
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
    this.navItems = this.buildNav(user);
  }

  private clear(): void {
    localStorage.removeItem(TOKEN_KEY);
    this.dropLegacyStorage();
    this.userSubject.next(null);
    this.navItems = [];
  }

  private dropLegacyStorage(): void {
    LEGACY_KEYS.forEach((key) => localStorage.removeItem(key));
  }

  private buildNav(user: AuthUser | null): NavItem[] {
    const role = user?.role;
    if (!role) {
      return [];
    }
    return NAV_ITEMS.filter((item) => item.roles.includes(role)).map((item) => ({
      ...item,
      label: role === 'merchant' && item.merchantLabel ? item.merchantLabel : item.label,
    }));
  }
}

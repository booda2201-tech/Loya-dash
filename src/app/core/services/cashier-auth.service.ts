import { Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { Observable } from 'rxjs';
import { map, tap } from 'rxjs/operators';
import { CASHIER_NAME_KEY, CASHIER_TOKEN_KEY } from '../config/cashier';
import { CashierService } from './cashier.service';

/** The cashier's own session. It never touches the Loya dashboard login (`AuthService`). */
@Injectable({ providedIn: 'root' })
export class CashierAuthService {
  constructor(
    private readonly api: CashierService,
    private readonly router: Router,
  ) {}

  get signedIn(): boolean {
    return !!localStorage.getItem(CASHIER_TOKEN_KEY);
  }

  get name(): string {
    return localStorage.getItem(CASHIER_NAME_KEY) ?? '';
  }

  login(username: string, password: string): Observable<void> {
    return this.api.login(username.trim(), password).pipe(
      tap((session) => {
        localStorage.setItem(CASHIER_TOKEN_KEY, session.token);
        localStorage.setItem(CASHIER_NAME_KEY, session.name);
      }),
      map(() => undefined),
    );
  }

  logout(): void {
    localStorage.removeItem(CASHIER_TOKEN_KEY);
    localStorage.removeItem(CASHIER_NAME_KEY);
    void this.router.navigateByUrl('/cashier/login');
  }
}

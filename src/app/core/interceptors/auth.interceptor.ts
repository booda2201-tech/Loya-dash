import { Injectable, Injector } from '@angular/core';
import {
  HttpErrorResponse,
  HttpEvent,
  HttpHandler,
  HttpInterceptor,
  HttpRequest,
} from '@angular/common/http';
import { Observable, throwError } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { TOKEN_KEY } from '../api/loya';
import { CASHIER_TOKEN_KEY } from '../config/cashier';
import { AuthService } from '../services/auth.service';
import { CashierAuthService } from '../services/cashier-auth.service';

@Injectable()
export class AuthInterceptor implements HttpInterceptor {
  constructor(private readonly injector: Injector) {}

  intercept(req: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
    // The cashier has its own token; its requests never carry the dashboard one.
    const cashierBase = `${environment.apiUrl}/Cashier`;
    const isCashier = req.url.startsWith(cashierBase);
    const isCashierLogin = req.url === `${cashierBase}/login`;
    const token = localStorage.getItem(isCashier ? CASHIER_TOKEN_KEY : TOKEN_KEY);
    const isApi = req.url.startsWith(environment.apiUrl) || req.url.includes('/api/');
    const authReq =
      token && isApi && !isCashierLogin && !req.url.includes('/Auth/login') && !req.url.includes('/Auth/register')
        ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
        : req;

    return next.handle(authReq).pipe(
      catchError((error: HttpErrorResponse) => {
        if (isCashier && !isCashierLogin && error.status === 401) {
          this.injector.get(CashierAuthService).logout();
        } else {
          const auth = this.injector.get(AuthService);
          const sessionDead = error.status === 401 && isApi && req.url.includes('/Auth/me') && auth.isLoggedIn;
          if (sessionDead) {
            auth.expire();
          }
        }
        return throwError(() => error);
      }),
    );
  }
}

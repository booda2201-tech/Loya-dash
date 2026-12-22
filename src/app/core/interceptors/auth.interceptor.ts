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
import { AuthService } from '../services/auth.service';

@Injectable()
export class AuthInterceptor implements HttpInterceptor {
  constructor(private readonly injector: Injector) {}

  intercept(req: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
    const token = localStorage.getItem(TOKEN_KEY);
    const isApi = req.url.startsWith(environment.apiUrl) || req.url.includes('/api/');
    const preset = req.headers.has('Authorization');
    const authReq =
      !preset && token && isApi && !req.url.includes('/Auth/login') && !req.url.includes('/Auth/register')
        ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
        : req;

    return next.handle(authReq).pipe(
      catchError((error: HttpErrorResponse) => {
        const auth = this.injector.get(AuthService);
        const signingIn = req.url.includes('/Auth/login') || req.url.includes('/Auth/register');
        const usedSession = !preset || req.headers.get('Authorization') === `Bearer ${token}`;
        const sessionDead = error.status === 401 && isApi && !signingIn && auth.isLoggedIn && usedSession;
        if (sessionDead) {
          auth.expire();
        }
        return throwError(() => error);
      }),
    );
  }
}

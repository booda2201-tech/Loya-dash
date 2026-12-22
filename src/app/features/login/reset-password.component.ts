import { Component, OnInit } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute } from '@angular/router';
import { apiMessage } from '../../core/api/loya';
import { AuthService } from '../../core/services/auth.service';
import { ThemeService } from '../../core/services/theme.service';
import { I18nService } from '../../subscriptions/core/i18n.service';

@Component({
  selector: 'app-reset-password',
  template: `
    <section class="gate" [attr.dir]="i18n.dir" [attr.lang]="i18n.lang">
      <div class="shell card">
        <aside class="brand-pane">
          <span class="logo-plate" *ngIf="logoOk">
            <img class="logo" src="assets/brand/loya-logo.png" alt="Loya" (error)="logoOk = false" />
          </span>
          <h2>{{ label('brand.name') }}</h2>
          <p class="lead">{{ label('login.brandLead') }}</p>
          <i class="orb o1" aria-hidden="true"></i>
          <i class="orb o2" aria-hidden="true"></i>
        </aside>
        <div class="form-pane">
          <header>
            <span class="logo-plate" *ngIf="logoOk">
              <img class="form-logo" src="assets/brand/loya-logo.png" alt="Loya" (error)="logoOk = false" />
            </span>
            <h1>{{ label('login.resetTitle') }}</h1>
            <p>{{ label('login.resetLead') }}</p>
          </header>
          <form (ngSubmit)="submit()" *ngIf="!done">
            <label>
              {{ label('login.password') }}
              <input type="password" name="password" [(ngModel)]="password" autocomplete="new-password" required />
            </label>
            <label>
              {{ label('login.confirmPassword') }}
              <input type="password" name="confirm" [(ngModel)]="confirm" autocomplete="new-password" required />
            </label>
            <p class="err" *ngIf="error">{{ error }}</p>
            <button type="submit" class="btn" [disabled]="busy || !token || !email">
              {{ busy ? label('login.working') : label('login.resetSubmit') }}
            </button>
            <a class="text-link" routerLink="/login">{{ label('login.backToSignIn') }}</a>
          </form>
          <div *ngIf="done">
            <p class="ok">{{ label('login.resetDone') }}</p>
            <a class="text-link" routerLink="/login">{{ label('login.backToSignIn') }}</a>
          </div>
          <div class="gate-tools">
            <button type="button" class="theme-btn" (click)="i18n.toggle()">
              {{ i18n.lang === 'ar' ? 'English' : 'العربية' }}
            </button>
            <button type="button" class="theme-btn" (click)="theme.toggle($event)">
              {{ label(theme.theme === 'dark' ? 'login.light' : 'login.dark') }}
            </button>
          </div>
        </div>
      </div>
    </section>
  `,
  styleUrls: ['./login.component.scss'],
})
export class ResetPasswordComponent implements OnInit {
  email = '';
  token = '';
  password = '';
  confirm = '';
  busy = false;
  done = false;
  error = '';
  logoOk = true;

  constructor(
    private readonly auth: AuthService,
    private readonly route: ActivatedRoute,
    readonly theme: ThemeService,
    readonly i18n: I18nService,
  ) {}

  ngOnInit(): void {
    this.i18n.apply();
    this.email = this.route.snapshot.queryParamMap.get('email')?.trim() ?? '';
    this.token = this.route.snapshot.queryParamMap.get('token')?.trim() ?? '';
    if (!this.email || !this.token) {
      this.error = this.i18n.t('login.resetInvalid');
    }
  }

  label(key: string): string {
    return this.i18n.t(key);
  }

  submit(): void {
    if (this.busy) return;
    if (!this.email || !this.token) {
      this.error = this.i18n.t('login.resetInvalid');
      return;
    }
    if (!this.password || !this.confirm) {
      this.error = this.i18n.t('validation.required');
      return;
    }
    if (this.password !== this.confirm) {
      this.error = this.i18n.t('login.passwordMismatch');
      return;
    }
    if (this.password.length < 6 || !/[0-9]/.test(this.password) || !/[a-z]/.test(this.password) || !/[A-Z]/.test(this.password)) {
      this.error = this.i18n.t('validation.passwordRule');
      return;
    }
    this.error = '';
    this.busy = true;
    this.auth.resetPassword(this.email, this.token, this.password).subscribe({
      next: () => {
        this.busy = false;
        this.done = true;
      },
      error: (err: unknown) => {
        this.busy = false;
        this.error = this.failure(err);
      },
    });
  }

  private failure(err: unknown): string {
    if (err instanceof HttpErrorResponse) {
      if (err.status === 0 || err.status === 502 || err.status === 503 || err.status === 504) {
        return this.i18n.t('login.serverUnavailable');
      }
      const body = err.error;
      if (body && typeof body === 'object') {
        const errors = (body as { errors?: unknown }).errors;
        if (Array.isArray(errors)) {
          const text = errors.filter((item) => typeof item === 'string' && item.trim()).join(' ');
          if (text) return text;
        }
      }
      return apiMessage(err, this.i18n.t('login.resetFailed'));
    }
    const direct = err instanceof Error ? err.message : '';
    return direct || this.i18n.t('login.resetFailed');
  }
}

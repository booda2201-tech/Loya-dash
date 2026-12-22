import { Component, OnInit } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { apiMessage } from '../../core/api/loya';
import { AuthService } from '../../core/services/auth.service';
import { ThemeService } from '../../core/services/theme.service';
import { I18nService } from '../../subscriptions/core/i18n.service';

@Component({
  selector: 'app-forgot-password',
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
            <h1>{{ label('login.forgotTitle') }}</h1>
            <p>{{ label('login.forgotLead') }}</p>
          </header>
          <form (ngSubmit)="submit()">
            <label>
              {{ label('login.email') }}
              <input name="email" [(ngModel)]="email" autocomplete="email" required />
            </label>
            <p class="err" *ngIf="error">{{ error }}</p>
            <p class="ok" *ngIf="sent">{{ sent }}</p>
            <button type="submit" class="btn" [disabled]="busy">
              {{ busy ? label('login.working') : label('login.forgotSubmit') }}
            </button>
            <a class="text-link" routerLink="/login">{{ label('login.backToSignIn') }}</a>
          </form>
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
export class ForgotPasswordComponent implements OnInit {
  email = '';
  busy = false;
  error = '';
  sent = '';
  logoOk = true;

  constructor(
    private readonly auth: AuthService,
    readonly theme: ThemeService,
    readonly i18n: I18nService,
  ) {}

  ngOnInit(): void {
    this.i18n.apply();
  }

  label(key: string): string {
    return this.i18n.t(key);
  }

  submit(): void {
    if (this.busy) return;
    if (!this.email.trim() || !this.email.includes('@')) {
      this.error = this.i18n.t('validation.required');
      this.sent = '';
      return;
    }
    this.error = '';
    this.sent = '';
    this.busy = true;
    this.auth.forgotPassword(this.email).subscribe({
      next: (message) => {
        this.busy = false;
        this.sent = message || this.i18n.t('login.forgotSent');
      },
      error: (err: unknown) => {
        this.busy = false;
        this.error = this.failure(err);
      },
    });
  }

  private failure(err: unknown): string {
    if (err instanceof HttpErrorResponse) {
      if (err.status === 0 || err.status === 502 || err.status === 504) {
        return this.i18n.t('login.serverUnavailable');
      }
      const body = err.error;
      if (body && typeof body === 'object' && typeof (body as { message?: unknown }).message === 'string') {
        const message = ((body as { message: string }).message || '').trim();
        if (message) return message;
      }
      return apiMessage(err, this.i18n.t('login.forgotFailed'));
    }
    return this.i18n.t('login.forgotFailed');
  }
}

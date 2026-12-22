import { Component, OnInit } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { apiMessage } from '../../core/api/loya';
import { AuthService } from '../../core/services/auth.service';
import { ThemeService } from '../../core/services/theme.service';
import { I18nService } from '../../subscriptions/core/i18n.service';
@Component({
  selector: 'app-login',
  templateUrl: './login.component.html',
  styleUrls: ['./login.component.scss'],
})
export class LoginComponent implements OnInit {
  mode: 'login' | 'register' = 'login';
  fullName = '';
  email = '';
  phoneNumber = '';
  password = '';
  busy = false;
  error = '';
  logoOk = true;

  constructor(
    readonly auth: AuthService,
    readonly theme: ThemeService,
    readonly i18n: I18nService,
  ) {}

  ngOnInit(): void {
    this.i18n.apply();
  }

  label(key: string): string {
    return this.i18n.t(key);
  }

  toggleLanguage(): void {
    this.i18n.toggle();
  }

  submit(): void {
    if (this.busy) return;
    const missing = !this.email.trim() || !this.password || (this.mode === 'register' && (!this.fullName.trim() || !this.phoneNumber.trim()));
    if (missing) {
      this.error = this.i18n.t('validation.required');
      return;
    }
    this.error = '';
    this.busy = true;
    const request =
      this.mode === 'register'
        ? this.auth.register({
            fullName: this.fullName.trim(),
            email: this.email.trim(),
            password: this.password,
            phoneNumber: this.phoneNumber.trim(),
          })
        : this.auth.login(this.email.trim(), this.password);

    request.subscribe({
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
      return apiMessage(err, this.i18n.t(this.mode === 'register' ? 'login.registerFailed' : 'login.loginFailed'));
    }
    const direct = err instanceof Error ? err.message : '';
    if (direct === 'unknown-role') return this.i18n.t('login.unknownRole');
    if (direct && direct !== 'no-token') return direct;
    return this.i18n.t(this.mode === 'register' ? 'login.registerFailed' : 'login.loginFailed');
  }
}

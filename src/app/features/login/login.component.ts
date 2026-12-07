import { Component } from '@angular/core';
import { apiMessage } from '../../core/api/loya';
import { Role } from '../../core/models';
import { AuthService } from '../../core/services/auth.service';
import { ThemeService } from '../../core/services/theme.service';
import { PickOption } from '../../shared/pick/pick.component';

@Component({
  selector: 'app-login',
  templateUrl: './login.component.html',
  styleUrls: ['./login.component.scss'],
})
export class LoginComponent {
  mode: 'login' | 'register' = 'login';
  fullName = '';
  email = '';
  phoneNumber = '';
  password = '';
  role: Role = 'admin';
  readonly roleOptions: PickOption[] = [
    { value: 'admin', label: 'أدمن', hint: 'صلاحيات كاملة للوحة' },
    { value: 'merchant', label: 'شريك', hint: 'إدارة متجر واحد' },
  ];
  busy = false;
  error = '';

  constructor(
    readonly auth: AuthService,
    readonly theme: ThemeService,
  ) {}

  submit(): void {
    this.error = '';
    this.busy = true;
    const request =
      this.mode === 'register'
        ? this.auth.register({
            fullName: this.fullName.trim(),
            email: this.email.trim(),
            password: this.password,
            phoneNumber: this.phoneNumber.trim(),
            role: this.role,
          })
        : this.auth.login(this.email.trim(), this.password);

    request.subscribe({
      error: (err) => {
        this.busy = false;
        this.error = apiMessage(
          err,
          this.mode === 'register'
            ? 'تعذر إنشاء الحساب. جرب بريدًا آخر أو راجع البيانات.'
            : 'تعذر الدخول. تأكد من البريد أو رقم الهاتف وكلمة المرور.',
        );
      },
    });
  }
}

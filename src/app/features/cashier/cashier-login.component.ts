import { Component } from '@angular/core';
import { Router } from '@angular/router';
import { apiMessage } from '../../core/api/loya';
import { CashierAuthService } from '../../core/services/cashier-auth.service';
import { ThemeService } from '../../core/services/theme.service';

@Component({
  selector: 'app-cashier-login',
  templateUrl: './cashier-login.component.html',
  styleUrls: ['./cashier-login.component.scss'],
})
export class CashierLoginComponent {
  username = '';
  password = '';
  busy = false;
  error = '';

  constructor(
    private readonly auth: CashierAuthService,
    private readonly router: Router,
    readonly theme: ThemeService,
  ) {}

  submit(): void {
    if (this.busy) {
      return;
    }

    this.busy = true;
    this.error = '';
    this.auth.login(this.username, this.password).subscribe({
      next: () => void this.router.navigateByUrl('/cashier'),
      error: (err) => {
        this.busy = false;
        this.error = apiMessage(err, 'تعذّر تسجيل الدخول. جرّب تاني.');
      },
    });
  }
}

import { Component } from '@angular/core';
import { CashierAuthService } from '../../core/services/cashier-auth.service';
import { ThemeService } from '../../core/services/theme.service';

/** Standalone frame for the cashier: no dashboard sidebar or header. */
@Component({
  selector: 'app-cashier-shell',
  templateUrl: './cashier-shell.component.html',
  styleUrls: ['./cashier-shell.component.scss'],
})
export class CashierShellComponent {
  constructor(
    readonly auth: CashierAuthService,
    readonly theme: ThemeService,
  ) {}
}

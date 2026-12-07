import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { CashierAuthService } from '../services/cashier-auth.service';

export const cashierGuard: CanActivateFn = () =>
  inject(CashierAuthService).signedIn || inject(Router).parseUrl('/cashier/login');

export const cashierGuestGuard: CanActivateFn = () =>
  inject(CashierAuthService).signedIn ? inject(Router).parseUrl('/cashier') : true;

import { NgModule } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterModule, Routes } from '@angular/router';
import { cashierGuard, cashierGuestGuard } from '../../core/guards/cashier.guard';
import { LayoutModule } from '../../core/layout/layout.module';
import { SharedModule } from '../../shared/shared.module';
import { CashierLoginComponent } from './cashier-login.component';
import { CashierShellComponent } from './cashier-shell.component';
import { CashierComponent } from './cashier.component';

const routes: Routes = [
  { path: 'login', component: CashierLoginComponent, canActivate: [cashierGuestGuard] },
  {
    path: '',
    component: CashierShellComponent,
    canActivate: [cashierGuard],
    children: [{ path: '', component: CashierComponent }],
  },
];

@NgModule({
  declarations: [CashierComponent, CashierShellComponent, CashierLoginComponent],
  imports: [SharedModule, FormsModule, LayoutModule, RouterModule.forChild(routes)],
})
export class CashierModule {}

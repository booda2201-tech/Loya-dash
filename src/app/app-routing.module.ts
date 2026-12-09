import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { AuthGuard } from './core/guards/auth.guard';
import { GuestGuard } from './core/guards/guest.guard';
import { RoleGuard } from './core/guards/role.guard';
import { LayoutComponent } from './core/layout/layout.component';

const routes: Routes = [
  {
    path: 'login',
    canActivate: [GuestGuard],
    loadChildren: () => import('./features/login/login.module').then((m) => m.LoginModule),
  },
  {
    // Standalone: own login, own frame, outside the dashboard layout and its AuthGuard.
    path: 'cashier',
    loadChildren: () => import('./features/cashier/cashier.module').then((m) => m.CashierModule),
  },
  {
    // Subscription Module: own shell (Super Admin + Cashier), outside the dashboard layout.
    path: 'subscriptions',
    loadChildren: () => import('./subscriptions/subscriptions.module').then((m) => m.SubscriptionsModule),
  },
  {
    path: '',
    component: LayoutComponent,
    canActivate: [AuthGuard],
    children: [
      {
        path: '',
        loadChildren: () => import('./features/dashboard/dashboard.module').then((m) => m.DashboardModule),
      },
      {
        path: 'merchants',
        loadChildren: () => import('./features/merchants/merchants.module').then((m) => m.MerchantsModule),
      },
      {
        path: 'loyalty',
        loadChildren: () => import('./features/loyalty/loyalty.module').then((m) => m.LoyaltyModule),
      },
      {
        path: 'cities',
        canActivate: [RoleGuard],
        data: { roles: ['admin'] },
        loadChildren: () => import('./features/cities/cities.module').then((m) => m.CitiesModule),
      },
      {
        path: 'communities',
        canActivate: [RoleGuard],
        data: { roles: ['admin'] },
        loadChildren: () => import('./features/communities/communities.module').then((m) => m.CommunitiesModule),
      },
      {
        path: 'users',
        loadChildren: () => import('./features/users/users.module').then((m) => m.UsersModule),
      },
      {
        path: 'settings',
        loadChildren: () => import('./features/settings/settings.module').then((m) => m.SettingsModule),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];

@NgModule({
  imports: [RouterModule.forRoot(routes)],
  exports: [RouterModule],
})
export class AppRoutingModule {}

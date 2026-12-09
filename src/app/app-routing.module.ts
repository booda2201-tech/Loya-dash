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
    // The Subscription Module is the main app: its own shell (Super Admin + Cashier), outside the platform layout.
    path: 'subscriptions',
    loadChildren: () => import('./subscriptions/subscriptions.module').then((m) => m.SubscriptionsModule),
  },
  { path: '', pathMatch: 'full', redirectTo: 'subscriptions' },
  {
    // Platform administration kept next to the Subscription Module.
    path: '',
    component: LayoutComponent,
    canActivate: [AuthGuard],
    children: [
      {
        path: 'merchants',
        loadChildren: () => import('./features/merchants/merchants.module').then((m) => m.MerchantsModule),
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
  { path: '**', redirectTo: 'subscriptions' },
];

@NgModule({
  imports: [RouterModule.forRoot(routes)],
  exports: [RouterModule],
})
export class AppRoutingModule {}

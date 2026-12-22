import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';

const routes: Routes = [
  {
    path: 'login',
    loadChildren: () => import('./features/login/login.module').then((m) => m.LoginModule),
  },
  {
    // The Subscription Module is the whole app: its own shell for Super Admin and Cashier.
    path: 'subscriptions',
    loadChildren: () => import('./subscriptions/subscriptions.module').then((m) => m.SubscriptionsModule),
  },
  { path: '', pathMatch: 'full', redirectTo: 'subscriptions' },
  { path: '**', redirectTo: 'subscriptions' },
];

@NgModule({
  imports: [RouterModule.forRoot(routes)],
  exports: [RouterModule],
})
export class AppRoutingModule {}

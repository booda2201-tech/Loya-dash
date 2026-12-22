import { NgModule } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterModule, Routes } from '@angular/router';
import { SharedModule } from '../../shared/shared.module';
import { GuestGuard } from '../../core/guards/guest.guard';
import { ForgotPasswordComponent } from './forgot-password.component';
import { LoginComponent } from './login.component';
import { ResetPasswordComponent } from './reset-password.component';

const routes: Routes = [
  { path: 'forgot', component: ForgotPasswordComponent, canActivate: [GuestGuard] },
  { path: 'reset', component: ResetPasswordComponent },
  { path: '', component: LoginComponent, canActivate: [GuestGuard] },
];

@NgModule({
  declarations: [LoginComponent, ForgotPasswordComponent, ResetPasswordComponent],
  imports: [SharedModule, FormsModule, RouterModule.forChild(routes)],
})
export class LoginModule {}

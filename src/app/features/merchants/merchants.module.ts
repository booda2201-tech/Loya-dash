import { NgModule } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterModule, Routes } from '@angular/router';
import { LayoutModule } from '../../core/layout/layout.module';
import { SharedModule } from '../../shared/shared.module';
import { MerchantsComponent } from './merchants.component';

const routes: Routes = [{ path: '', component: MerchantsComponent }];

@NgModule({
  declarations: [MerchantsComponent],
  imports: [SharedModule, FormsModule, LayoutModule, RouterModule.forChild(routes)],
})
export class MerchantsModule {}

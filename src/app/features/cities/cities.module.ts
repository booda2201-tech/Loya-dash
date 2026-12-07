import { NgModule } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterModule, Routes } from '@angular/router';
import { LayoutModule } from '../../core/layout/layout.module';
import { SharedModule } from '../../shared/shared.module';
import { CitiesComponent } from './cities.component';

const routes: Routes = [{ path: '', component: CitiesComponent }];

@NgModule({
  declarations: [CitiesComponent],
  imports: [SharedModule, FormsModule, LayoutModule, RouterModule.forChild(routes)],
})
export class CitiesModule {}

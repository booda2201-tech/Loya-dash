import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { LayoutModule } from '../../core/layout/layout.module';
import { SharedModule } from '../../shared/shared.module';
import { CommunitiesComponent } from './communities.component';

const routes: Routes = [{ path: '', component: CommunitiesComponent }];

@NgModule({
  declarations: [CommunitiesComponent],
  imports: [SharedModule, LayoutModule, RouterModule.forChild(routes)],
})
export class CommunitiesModule {}

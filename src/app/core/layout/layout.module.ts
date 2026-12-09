import { NgModule } from '@angular/core';
import { SharedModule } from '../../shared/shared.module';
import { ModulePageComponent } from '../../shared/module-page/module-page.component';
import { HeaderComponent } from './header/header.component';
import { IconComponent } from './icon/icon.component';
import { LayoutComponent } from './layout.component';
import { LoyaMarkComponent } from './loya-mark/loya-mark.component';
import { PageHeaderComponent } from './page-header/page-header.component';
import { SidebarComponent } from './sidebar/sidebar.component';
@NgModule({
  declarations: [
    LayoutComponent,
    SidebarComponent,
    HeaderComponent,
    PageHeaderComponent,
    LoyaMarkComponent,
    IconComponent,
    ModulePageComponent,
  ],
  imports: [SharedModule],
  exports: [
    LayoutComponent,
    PageHeaderComponent,
    IconComponent,
    ModulePageComponent,
    LoyaMarkComponent,
  ],
})
export class LayoutModule {}


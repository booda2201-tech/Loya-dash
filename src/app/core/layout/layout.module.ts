import { NgModule } from '@angular/core';
import { SharedModule } from '../../shared/shared.module';
import { ModulePageComponent } from '../../shared/module-page/module-page.component';
import { HeaderComponent } from './header/header.component';
import { IconComponent } from './icon/icon.component';
import { LayoutComponent } from './layout.component';
import { LoyaMarkComponent } from './loya-mark/loya-mark.component';
import { PageHeaderComponent } from './page-header/page-header.component';
import { SidebarComponent } from './sidebar/sidebar.component';
import { StampSheetComponent } from './stamp-sheet/stamp-sheet.component';

@NgModule({
  declarations: [
    LayoutComponent,
    SidebarComponent,
    HeaderComponent,
    PageHeaderComponent,
    LoyaMarkComponent,
    IconComponent,
    ModulePageComponent,
    StampSheetComponent,
  ],
  imports: [SharedModule],
  exports: [
    LayoutComponent,
    PageHeaderComponent,
    IconComponent,
    ModulePageComponent,
    StampSheetComponent,
    LoyaMarkComponent,
  ],
})
export class LayoutModule {}


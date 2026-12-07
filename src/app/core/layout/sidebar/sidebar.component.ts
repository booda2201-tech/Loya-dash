import { Component } from '@angular/core';
import { NavItem } from '../../models';
import { AuthService } from '../../services/auth.service';
import { SidebarService } from '../../services/sidebar.service';

@Component({
  selector: 'app-sidebar',
  templateUrl: './sidebar.component.html',
  styleUrls: ['./sidebar.component.scss'],
})
export class SidebarComponent {
  constructor(
    readonly sidebar: SidebarService,
    readonly auth: AuthService,
  ) {}

  get mainItems(): NavItem[] {
    return this.auth.navItems.filter((item) => item.path !== '/settings');
  }

  get settingsItem(): NavItem | undefined {
    return this.auth.navItems.find((item) => item.path === '/settings');
  }

  trackByPath(_index: number, item: NavItem): string {
    return item.path;
  }

  close(): void {
    this.sidebar.setMobileOpen(false);
  }
}

import { Component } from '@angular/core';
import { pageMetaFor } from '../../core/config/navigation';
import { AuthService } from '../../core/services/auth.service';
import { ThemeService } from '../../core/services/theme.service';

@Component({
  selector: 'app-settings',
  templateUrl: './settings.component.html',
  styleUrls: ['./settings.component.scss'],
})
export class SettingsComponent {
  readonly meta = pageMetaFor('/settings', this.auth.user?.role ?? null);

  constructor(
    readonly theme: ThemeService,
    readonly auth: AuthService,
  ) {}
}

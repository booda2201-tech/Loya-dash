import { Component, DestroyRef, OnDestroy, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs/operators';
import { PickOption } from '../../shared/pick/pick.component';
import { AuthService } from '../../core/services/auth.service';
import { SidebarService } from '../../core/services/sidebar.service';
import { ThemeService } from '../../core/services/theme.service';
import { asApiError } from '../core/api';
import { I18nService } from '../core/i18n.service';
import { SubLookupsService } from '../core/lookups.service';
import { SubRole } from '../core/models';
import { SubScopeService } from '../core/scope.service';
import { SubSessionService } from '../core/session.service';
import { NavGroup, navFor } from './nav';

@Component({
  selector: 'sx-shell',
  templateUrl: './shell.component.html',
})
export class SubShellComponent implements OnInit, OnDestroy {
  groups: NavGroup[] = [];
  titleKey = 'nav.overview';
  merchantOptions: PickOption[] = [];
  branchOptions: PickOption[] = [];
  refDataError = '';
  /** Hides the routed page for a tick so it is rebuilt after a language or role change. */
  rebuilding = false;
  switching = false;

  constructor(
    readonly i18n: I18nService,
    readonly session: SubSessionService,
    readonly scope: SubScopeService,
    readonly sidebar: SidebarService,
    readonly theme: ThemeService,
    private readonly lookups: SubLookupsService,
    private readonly auth: AuthService,
    private readonly router: Router,
    private readonly route: ActivatedRoute,
    destroyRef: DestroyRef,
  ) {
    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(destroyRef),
      )
      .subscribe(() => {
        this.readTitle();
        this.sidebar.setMobileOpen(false);
      });
  }

  get profileName(): string {
    return this.session.profile?.name ?? '';
  }

  get initials(): string {
    return this.profileName.trim().slice(0, 2).toUpperCase();
  }

  get cashierMerchant(): string {
    return this.i18n.loc(this.session.profile?.merchant);
  }

  get singleBranch(): string {
    const branches = this.session.profile?.branches ?? [];
    return branches.length === 1 ? this.i18n.loc(branches[0].name) : '';
  }

  ngOnInit(): void {
    this.i18n.apply();
    this.groups = navFor(this.session.role);
    this.readTitle();
    this.loadReference();
  }

  ngOnDestroy(): void {
    this.i18n.release();
  }

  toggleLang(): void {
    this.i18n.toggle();
    this.buildOptions();
    this.rebuild();
  }

  async flipTheme(event: MouseEvent): Promise<void> {
    await this.theme.toggle(event);
  }

  switchRole(role: SubRole): void {
    if (role === this.session.role || this.switching) {
      return;
    }
    this.switching = true;
    this.session.preview(role);
    this.lookups.reset();
    this.session.load().subscribe({
      next: (profile) => {
        this.scope.init(profile);
        this.groups = navFor(role);
        this.loadReference();
        this.rebuilding = true;
        // Two change-detection passes are needed so the outlet is really torn down and rebuilt for the new role.
        void this.router.navigateByUrl('/subscriptions').then(() => {
          setTimeout(() => {
            this.rebuilding = false;
            this.switching = false;
          });
        });
      },
      error: () => (this.switching = false),
    });
  }

  setBranch(id: string): void {
    this.scope.setBranch(id);
  }

  leave(): void {
    if (this.auth.isLoggedIn) {
      void this.router.navigateByUrl('/');
      return;
    }
    void this.router.navigateByUrl('/login');
  }

  trackGroup(_: number, group: NavGroup): string {
    return group.label;
  }

  retryReference(): void {
    this.loadReference();
  }

  private rebuild(): void {
    this.rebuilding = true;
    this.groups = navFor(this.session.role);
    setTimeout(() => (this.rebuilding = false));
  }

  private loadReference(): void {
    this.refDataError = '';
    this.lookups.load().subscribe({
      next: () => this.buildOptions(),
      error: (error: unknown) => {
        this.refDataError = asApiError(error).message;
        this.lookups.reset();
      },
    });
  }

  private buildOptions(): void {
    this.merchantOptions = this.lookups.merchantOptions(true);
    this.branchOptions = this.lookups.branchOptions('all', false);
  }

  private readTitle(): void {
    let node = this.route.snapshot;
    while (node.firstChild) {
      node = node.firstChild;
    }
    const data = node.data;
    this.titleKey =
      (this.session.isCashier ? (data['cashierTitle'] as string | undefined) : undefined) ?? (data['title'] as string | undefined) ?? 'nav.overview';
  }
}

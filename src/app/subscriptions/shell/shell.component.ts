import { Location } from '@angular/common';
import { Component, DestroyRef, HostListener, NgZone, OnDestroy, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs/operators';
import { PickOption } from '../../shared/pick/pick.component';
import { AuthService } from '../../core/services/auth.service';
import { SidebarService } from '../../core/services/sidebar.service';
import { ThemeService } from '../../core/services/theme.service';
import { clearAttempts } from '../core/attempt-key';
import { SubscriptionsApi, asApiError } from '../core/api';
import { ToastService } from '../core/toast.service';
import { I18nService } from '../core/i18n.service';
import { SubLookupsService } from '../core/lookups.service';
import { PendingCountService } from '../core/pending-count.service';
import { SubRole } from '../core/models';
import { SubScopeService } from '../core/scope.service';
import { PREVIEW_ROLES, SubSessionService } from '../core/session.service';
import { MobileNav, NavGroup, NavSection, mobileNavFor, navFor, sectionOf, sectionsFor } from './nav';

@Component({
  selector: 'sx-shell',
  templateUrl: './shell.component.html',
})
export class SubShellComponent implements OnInit, OnDestroy {
  readonly previewRoles = PREVIEW_ROLES;
  groups: NavGroup[] = [];
  /** Management sidebar: seven sections, their pages shown as tabs above the page. */
  sections: NavSection[] = [];
  activeSection: NavSection | null = null;
  titleKey = 'nav.overview';
  merchantOptions: PickOption[] = [];
  branchOptions: PickOption[] = [];
  refDataError = '';
  /** Hides the routed page for a tick so it is rebuilt after a language or role change. */
  rebuilding = false;
  switching = false;
  /** Wordmark at assets/brand/loya-logo.png. Hidden if that file fails to load. */
  logoOk = true;
  accountOpen = false;
  passwordOpen = false;
  currentPassword = '';
  newPassword = '';
  passwordSaving = false;
  passwordError = '';
  passwordSaved = false;

  // ── Mobile app shell (< 768px): editorial header, floating dock, scan orb and the "More" drawer ──
  mobile: MobileNav = { tabs: [], scan: null, roots: [] };
  moreOpen = false;
  /** True once the page has scrolled past the large title: the header collapses into a compact glass bar. */
  scrolled = false;
  showBack = false;
  /** Navigations since the shell opened: more than one means there is an in-app page to go back to. */
  private navigations = 0;

  constructor(
    readonly i18n: I18nService,
    readonly session: SubSessionService,
    readonly scope: SubScopeService,
    readonly sidebar: SidebarService,
    readonly theme: ThemeService,
    private readonly lookups: SubLookupsService,
    readonly pending: PendingCountService,
    private readonly auth: AuthService,
    private readonly api: SubscriptionsApi,
    private readonly toast: ToastService,
    private readonly router: Router,
    private readonly route: ActivatedRoute,
    private readonly location: Location,
    private readonly zone: NgZone,
    destroyRef: DestroyRef,
  ) {
    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(destroyRef),
      )
      .subscribe(() => {
        this.navigations++;
        this.readTitle();
        this.readBack();
        this.readSection();
        this.sidebar.setMobileOpen(false);
        this.setMore(false);
        this.pending.refresh();
        if (this.isPhone) {
          window.scrollTo(0, 0);
        }
      });
  }

  /** True from tablet width up. The cashier and the customer share the floating management shell there; phones keep their own dock and scan orb. */
  desk = !window.matchMedia('(max-width: 767.98px)').matches;

  /** The customer keeps its own tablet layout, so it joins the floating shell from 1024px. */
  wide = window.matchMedia('(min-width: 1024px)').matches;

  private readonly deskQuery = window.matchMedia('(max-width: 767.98px)');
  private readonly wideQuery = window.matchMedia('(min-width: 1024px)');
  private readonly onDeskChange = (): void => {
    this.zone.run(() => {
      this.desk = !this.deskQuery.matches;
      this.wide = this.wideQuery.matches;
    });
  };

  get isManagement(): boolean {
    return this.session.isAdmin || this.session.isMerchant || (this.session.isCashier && this.desk) || (this.session.isCustomer && this.wide);
  }

  /** Collapsed rail hides labels. The tablet and phone drawer always shows them. */
  get showNavLabel(): boolean {
    return !this.sidebar.collapsed || this.sidebar.mobileOpen;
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

  get hasCashierMerchant(): boolean {
    const merchant = this.session.profile?.merchant;
    return !!(merchant && (merchant.ar.trim() || merchant.en.trim()));
  }

  get singleBranch(): string {
    const branches = this.session.profile?.branches ?? [];
    return branches.length === 1 ? this.i18n.loc(branches[0].name) : '';
  }

  ngOnInit(): void {
    this.i18n.apply();
    this.buildNav();
    this.readTitle();
    this.readBack();
    this.pending.refresh();
    if (!this.session.bootError) {
      this.loadReference();
    }
    // Scroll events fire constantly: listen outside Angular and only re-enter the zone when the state flips.
    this.zone.runOutsideAngular(() => window.addEventListener('scroll', this.onScroll, { passive: true }));
    this.onScroll();
    this.deskQuery.addEventListener('change', this.onDeskChange);
    this.wideQuery.addEventListener('change', this.onDeskChange);
  }

  ngOnDestroy(): void {
    window.removeEventListener('scroll', this.onScroll);
    this.deskQuery.removeEventListener('change', this.onDeskChange);
    this.wideQuery.removeEventListener('change', this.onDeskChange);
    this.setMore(false);
    this.i18n.release();
  }

  private get isPhone(): boolean {
    return window.matchMedia('(max-width: 767.98px)').matches;
  }

  private readonly onScroll = (): void => {
    const scrolled = window.scrollY > 56;
    if (scrolled !== this.scrolled) {
      this.zone.run(() => (this.scrolled = scrolled));
    }
  };

  setMore(open: boolean): void {
    this.moreOpen = open;
    // The page behind the sheet must not scroll while it is open.
    document.documentElement.classList.toggle('sx-no-scroll', open);
  }

  @HostListener('document:keydown.escape')
  closeMore(): void {
    this.accountOpen = false;
    if (this.moreOpen) {
      this.setMore(false);
    }
  }

  @HostListener('document:click', ['$event'])
  closeAccount(event: MouseEvent): void {
    const target = event.target as HTMLElement | null;
    if (!target?.closest('.sx-account')) {
      this.accountOpen = false;
    }
  }

  /** Back arrow of the mobile app bar: the previous in-app page, or the parent list when the page was opened directly. */
  goBack(): void {
    if (this.navigations > 1) {
      this.location.back();
      return;
    }
    const parent = this.router.url.split(/[?#]/)[0].split('/').filter(Boolean).slice(0, -1);
    void this.router.navigateByUrl(parent.length > 1 ? '/' + parent.join('/') : '/subscriptions');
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
        this.buildNav(role);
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
    this.session.clear();
    this.scope.clear();
    this.lookups.reset();
    clearAttempts();
    if (this.auth.isLoggedIn) {
      this.auth.logout();
      return;
    }
    void this.router.navigateByUrl('/login');
  }

  trackGroup(_: number, group: NavGroup): string {
    return group.label;
  }

  retryBoot(): void {
    this.session.bootError = null;
    this.session.profile = null;
    this.session.ensure().subscribe({
      next: () => {
        if (this.session.profile) {
          this.scope.init(this.session.profile);
        }
        this.loadReference();
      },
      error: (error: unknown) => {
        this.session.profile = null;
        this.session.bootError = asApiError(error);
      },
    });
  }

  retryReference(): void {
    this.loadReference();
  }

  private rebuild(): void {
    this.rebuilding = true;
    this.buildNav();
    setTimeout(() => (this.rebuilding = false));
  }

  private buildNav(role: SubRole = this.session.role): void {
    this.groups = navFor(role);
    this.sections = sectionsFor(role);
    this.mobile = mobileNavFor(role);
    this.readBack();
    this.readSection();
  }

  trackSection(_: number, section: NavSection): string {
    return section.key;
  }

  /** First page of a section: the sidebar entry opens it. */
  sectionLink(section: NavSection): string[] {
    const path = section.tabs[0]?.path ?? '';
    return path ? ['/subscriptions', path] : ['/subscriptions'];
  }

  private readSection(): void {
    this.activeSection = sectionOf(this.sections, this.router.url);
  }

  private loadReference(): void {
    this.refDataError = '';
    // The customer app needs no merchant reference data (and has no access to it).
    if (this.session.isCustomer) {
      return;
    }
    this.lookups.load().subscribe({
      next: () => this.buildOptions(),
      error: (error: unknown) => {
        this.refDataError = asApiError(error).message;
        this.lookups.reset();
      },
    });
  }

  openPassword(): void {
    this.accountOpen = false;
    this.passwordOpen = true;
    this.passwordError = '';
    this.passwordSaved = false;
    this.currentPassword = '';
    this.newPassword = '';
  }

  savePassword(): void {
    if (this.passwordSaving) return;
    if (!this.currentPassword || !this.newPassword) {
      this.passwordError = this.i18n.t('validation.required');
      return;
    }
    this.passwordSaving = true;
    this.passwordError = '';
    this.api.changePassword(this.currentPassword, this.newPassword).subscribe({
      next: () => {
        this.passwordSaving = false;
        this.passwordSaved = true;
        this.currentPassword = '';
        this.newPassword = '';
        this.toast.success(this.i18n.t('account.passwordSaved'));
      },
      error: (error: unknown) => {
        this.passwordSaving = false;
        this.passwordError = asApiError(error).message;
      },
    });
  }

  private buildOptions(): void {
    this.merchantOptions = this.lookups.merchantOptions(true);
    this.branchOptions = this.lookups.branchOptions('all', this.session.isMerchant);
  }

  /** A back arrow is shown on detail pages and on pages reached from the "More" sheet, not on the tab roots. */
  private readBack(): void {
    const segments = this.router.url.split(/[?#]/)[0].split('/').filter(Boolean).slice(1);
    this.showBack = segments.length > 1 || (segments.length === 1 && !this.mobile.roots.includes(segments[0]));
  }

  private readTitle(): void {
    let node = this.route.snapshot;
    while (node.firstChild) {
      node = node.firstChild;
    }
    const data = node.data;
    const roleTitle = this.session.isCashier ? data['cashierTitle'] : this.session.isCustomer ? data['customerTitle'] : undefined;
    this.titleKey = (roleTitle as string | undefined) ?? (data['title'] as string | undefined) ?? 'nav.overview';
  }
}

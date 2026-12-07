import { Component, DestroyRef, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { gsap } from 'gsap';
import { filter } from 'rxjs/operators';
import { pageMetaFor } from '../../config/navigation';
import { PageMeta } from '../../models';
import { AuthService } from '../../services/auth.service';
import { SidebarService } from '../../services/sidebar.service';
import { ThemeService } from '../../services/theme.service';

@Component({
  selector: 'app-header',
  templateUrl: './header.component.html',
  styleUrls: ['./header.component.scss'],
})
export class HeaderComponent implements OnInit {
  meta: PageMeta = pageMetaFor('/', null);
  searchHint = 'ابحث في المتاجر والمستخدمين...';
  private themeSpin?: gsap.core.Timeline;

  constructor(
    readonly sidebar: SidebarService,
    readonly theme: ThemeService,
    readonly auth: AuthService,
    private readonly router: Router,
    destroyRef: DestroyRef,
  ) {
    destroyRef.onDestroy(() => this.themeSpin?.kill());
    this.searchHint = this.auth.isMerchant ? 'ابحث في برامجك وعملائك...' : 'ابحث في المتاجر والمستخدمين...';
    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(destroyRef),
      )
      .subscribe((event) => {
        this.meta = pageMetaFor(event.urlAfterRedirects.split('?')[0], this.auth.user?.role ?? null);
      });
  }

  ngOnInit(): void {
    this.meta = pageMetaFor(this.router.url.split('?')[0], this.auth.user?.role ?? null);
  }

  async flipTheme(event: MouseEvent): Promise<void> {
    const btn = event.currentTarget as HTMLElement;
    const spark = btn.querySelector('.theme-spark');
    this.themeSpin?.kill();
    gsap.set(btn, { transformOrigin: '50% 50%' });
    await this.theme.toggle(event);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    this.themeSpin = gsap.timeline({ defaults: { overwrite: 'auto' } });
    this.themeSpin.fromTo(
      btn,
      { scale: 0.78, rotation: -32 },
      { scale: 1, rotation: 0, duration: 0.52, ease: 'back.out(1.8)' },
    );
    if (spark) {
      this.themeSpin.fromTo(
        spark,
        { scale: 0.55, autoAlpha: 0.7 },
        { scale: 1.85, autoAlpha: 0, duration: 0.48, ease: 'power2.out' },
        0,
      );
    }
  }
}

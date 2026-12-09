import { ApplicationRef, Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { ThemeMode } from '../models';

const THEME_KEY = 'loya-theme';

export type ThemePoint = { x: number; y: number };

interface ViewTransition {
  ready: Promise<void>;
  finished: Promise<void>;
}

@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly themeSubject = new BehaviorSubject<ThemeMode>(this.preferred());
  readonly theme$ = this.themeSubject.asObservable();
  private busy = false;

  constructor(private readonly app: ApplicationRef) {
    this.paint(this.themeSubject.value);
  }

  get theme(): ThemeMode {
    return this.themeSubject.value;
  }

  setTheme(theme: ThemeMode, origin?: Event | ThemePoint): Promise<void> {
    if (theme === this.theme) {
      return Promise.resolve();
    }
    return this.switchTo(theme, this.pointOf(origin));
  }

  toggle(origin?: Event | ThemePoint): Promise<void> {
    return this.setTheme(this.theme === 'dark' ? 'light' : 'dark', origin);
  }

  private pointOf(origin?: Event | ThemePoint): ThemePoint | undefined {
    if (!origin) {
      return undefined;
    }
    if (origin instanceof MouseEvent || (origin instanceof Event && 'clientX' in origin)) {
      const event = origin as MouseEvent;
      return { x: event.clientX, y: event.clientY };
    }
    if ('x' in origin && 'y' in origin) {
      return origin;
    }
    return undefined;
  }

  private preferred(): ThemeMode {
    // Light is the default; the OS preference is ignored on purpose. Only an explicit choice switches to dark.
    try {
      return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  }

  private paint(theme: ThemeMode): void {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    // Direction and language are owned by index.html (Arabic) and, inside /subscriptions, by its I18nService.
    const root = document.documentElement;
    if (!root.hasAttribute('dir')) {
      root.setAttribute('dir', 'rtl');
    }
    if (!root.hasAttribute('lang')) {
      root.setAttribute('lang', 'ar');
    }
  }

  private commit(theme: ThemeMode): void {
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Private mode: the choice just will not survive a reload.
    }
    this.themeSubject.next(theme);
    this.paint(theme);
    this.app.tick();
  }

  private async switchTo(theme: ThemeMode, origin?: ThemePoint): Promise<void> {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const doc = document as Document & {
      startViewTransition?: (update: () => void) => ViewTransition;
    };

    if (this.busy) {
      return;
    }

    if (reduce || !origin || !doc.startViewTransition) {
      this.commit(theme);
      return;
    }

    this.busy = true;
    try {
      const transition = doc.startViewTransition(() => this.commit(theme));
      await transition.ready;
      const { x, y } = origin;
      const radius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y),
      );
      const anim = document.documentElement.animate(
        {
          clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`],
        },
        {
          duration: 680,
          easing: 'cubic-bezier(0.65, 0, 0.35, 1)',
          pseudoElement: '::view-transition-new(root)',
        },
      );
      await Promise.all([anim.finished.catch(() => undefined), transition.finished.catch(() => undefined)]);
    } catch {
      this.commit(theme);
    } finally {
      this.busy = false;
    }
  }
}

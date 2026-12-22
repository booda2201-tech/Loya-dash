import { AfterViewInit, Directive, ElementRef, Input, NgZone, OnChanges, OnDestroy } from '@angular/core';

const NUMBER = /[\d٠-٩][\d٠-٩,٬.٫]*/;
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

function reducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Counts the first number inside an already formatted value ("1,250 ج.م", "68%") up from its previous value.
 * The surrounding text, digit set, grouping and decimals of the final string are kept, so formatting stays with I18nService.
 */
@Directive({ selector: '[sxCountUp]' })
export class CountUpDirective implements OnChanges, OnDestroy {
  @Input('sxCountUp') value: string | number | null | undefined = '';
  @Input() countUpMs = 500;

  private frame = 0;
  private current = 0;

  constructor(
    private readonly host: ElementRef<HTMLElement>,
    private readonly zone: NgZone,
  ) {}

  ngOnChanges(): void {
    cancelAnimationFrame(this.frame);
    const text = this.value == null ? '' : String(this.value);
    const el = this.host.nativeElement;
    const match = NUMBER.exec(text);
    if (!match || reducedMotion()) {
      this.paint(el, text);
      this.current = match ? this.parse(match[0]).value : 0;
      return;
    }
    const raw = match[0];
    const { value: target, decimals } = this.parse(raw);
    const arabic = /[٠-٩]/.test(raw);
    const group = raw.includes('٬') ? '٬' : raw.includes(',') ? ',' : '';
    const point = raw.includes('٫') ? '٫' : '.';
    const before = text.slice(0, match.index);
    const after = text.slice(match.index + raw.length);
    const from = this.current;
    this.current = target;
    if (from === target) {
      this.paint(el, text);
      return;
    }
    const format = (n: number): string => {
      const [int, dec] = n.toFixed(decimals).split('.');
      const grouped = group ? int.replace(/\B(?=(\d{3})+(?!\d))/g, group) : int;
      const out = dec ? `${grouped}${point}${dec}` : grouped;
      return arabic ? out.replace(/\d/g, (d) => ARABIC_DIGITS[+d]) : out;
    };
    const start = performance.now();
    const duration = Math.max(120, this.countUpMs);
    this.zone.runOutsideAngular(() => {
      const step = (now: number) => {
        const t = Math.min(1, (now - start) / duration);
        const eased = 1 - Math.pow(1 - t, 3);
        if (t >= 1) {
          this.paint(el, text);
          return;
        }
        this.paint(el, before + format(from + (target - from) * eased) + after);
        this.frame = requestAnimationFrame(step);
      };
      this.frame = requestAnimationFrame(step);
    });
  }

  /** Draws the text; a unit after the number (a currency, for example) gets its own span so it can be styled smaller. */
  private paint(el: HTMLElement, text: string): void {
    const match = NUMBER.exec(text);
    const unit = match ? text.slice(match.index + match[0].length).trim() : '';
    if (!match || !unit || match.index > 0) {
      el.textContent = text;
      return;
    }
    const span = document.createElement('span');
    span.className = 'sx-unit';
    span.textContent = unit;
    el.replaceChildren(document.createTextNode(match[0]), span);
  }

  ngOnDestroy(): void {
    cancelAnimationFrame(this.frame);
  }

  private parse(raw: string): { value: number; decimals: number } {
    const latin = raw.replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d))).replace(/[,٬]/g, '').replace('٫', '.');
    const value = parseFloat(latin);
    const dot = latin.indexOf('.');
    return { value: Number.isFinite(value) ? value : 0, decimals: dot >= 0 ? latin.length - dot - 1 : 0 };
  }
}

/**
 * Slides one shared highlight under the active item of a pill group (`.is-active`, `.is-on` or `.on`),
 * instead of each pill fading on its own. The indicator is positioned with transform only.
 */
@Directive({ selector: '[sxSlide]' })
export class SlideIndicatorDirective implements AfterViewInit, OnDestroy {
  private mutations?: MutationObserver;
  private resize?: ResizeObserver;
  private frame = 0;

  constructor(
    private readonly host: ElementRef<HTMLElement>,
    private readonly zone: NgZone,
  ) {}

  ngAfterViewInit(): void {
    this.zone.runOutsideAngular(() => {
      const el = this.host.nativeElement;
      this.mutations = new MutationObserver(() => this.schedule());
      this.mutations.observe(el, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
      if (typeof ResizeObserver !== 'undefined') {
        this.resize = new ResizeObserver(() => this.schedule());
        this.resize.observe(el);
      }
      this.schedule();
      document.fonts?.ready.then(() => this.schedule());
    });
  }

  ngOnDestroy(): void {
    cancelAnimationFrame(this.frame);
    this.mutations?.disconnect();
    this.resize?.disconnect();
  }

  private schedule(): void {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => this.place());
  }

  private place(): void {
    const el = this.host.nativeElement;
    const active = el.querySelector<HTMLElement>(':scope > .is-active, :scope > .is-on, :scope > .on, :scope > * > .is-active, :scope > * > .is-on');
    if (!active || !active.offsetWidth) {
      if (el.classList.contains('has-slide')) el.classList.remove('has-slide');
      return;
    }
    el.style.setProperty('--slide-x', `${active.offsetLeft}px`);
    el.style.setProperty('--slide-y', `${active.offsetTop}px`);
    el.style.setProperty('--slide-w', `${active.offsetWidth}px`);
    el.style.setProperty('--slide-h', `${active.offsetHeight}px`);
    if (!el.classList.contains('has-slide')) {
      el.classList.add('has-slide');
      // First placement jumps into position; later ones glide.
      requestAnimationFrame(() => el.classList.add('is-sliding'));
    }
  }
}

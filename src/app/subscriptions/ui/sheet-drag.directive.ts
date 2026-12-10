import { Directive, ElementRef, NgZone, OnDestroy, OnInit } from '@angular/core';

const PHONE = '(max-width: 767.98px)';
const SPRING = 'cubic-bezier(0.22, 1.2, 0.36, 1)';

/**
 * Makes a bottom drawer draggable by its handle (the `.sx-grip`) and its header, like a native sheet:
 * it follows the finger, flicks away when pulled far or fast enough, and springs back otherwise.
 *
 * Dismissing never bypasses the owner's own logic: the directive "taps" the backdrop that sits right before the
 * drawer, so a modal that is busy (`dismiss()` refuses) simply springs back. Does nothing above 768px.
 */
@Directive({ selector: '[sxSheetDrag]' })
export class SheetDragDirective implements OnInit, OnDestroy {
  private startY = 0;
  private startT = 0;
  private dy = 0;
  private active = false;

  constructor(
    private readonly host: ElementRef<HTMLElement>,
    private readonly zone: NgZone,
  ) {}

  ngOnInit(): void {
    this.zone.runOutsideAngular(() => this.host.nativeElement.addEventListener('pointerdown', this.down));
  }

  ngOnDestroy(): void {
    const el = this.host.nativeElement;
    el.removeEventListener('pointerdown', this.down);
    el.removeEventListener('pointermove', this.move);
    el.removeEventListener('pointerup', this.up);
    el.removeEventListener('pointercancel', this.up);
  }

  private readonly down = (event: PointerEvent): void => {
    if (!window.matchMedia(PHONE).matches || (event.pointerType === 'mouse' && event.button !== 0)) {
      return;
    }
    const target = event.target as HTMLElement;
    const handle = target.closest('.sx-grip, .sx-modal > header, .sx-sheet-head');
    if (!handle || !this.host.nativeElement.contains(handle) || target.closest('button, a, input, textarea')) {
      return;
    }
    const el = this.host.nativeElement;
    this.active = true;
    this.startY = event.clientY;
    this.startT = event.timeStamp;
    this.dy = 0;
    el.style.transition = 'none';
    el.setPointerCapture(event.pointerId);
    el.addEventListener('pointermove', this.move);
    el.addEventListener('pointerup', this.up);
    el.addEventListener('pointercancel', this.up);
  };

  private readonly move = (event: PointerEvent): void => {
    if (!this.active) {
      return;
    }
    const raw = event.clientY - this.startY;
    // Pulling up is resisted, pulling down follows the finger one to one.
    this.dy = raw < 0 ? raw * 0.12 : raw;
    this.host.nativeElement.style.transform = `translateY(${this.dy}px)`;
  };

  private readonly up = (event: PointerEvent): void => {
    if (!this.active) {
      return;
    }
    this.active = false;
    const el = this.host.nativeElement;
    el.removeEventListener('pointermove', this.move);
    el.removeEventListener('pointerup', this.up);
    el.removeEventListener('pointercancel', this.up);
    const velocity = this.dy / Math.max(1, event.timeStamp - this.startT);
    if (event.type === 'pointerup' && (this.dy > el.offsetHeight * 0.28 || (this.dy > 40 && velocity > 0.6))) {
      this.dismiss();
    } else {
      this.settle();
    }
  };

  private dismiss(): void {
    const el = this.host.nativeElement;
    el.style.transition = 'transform 0.22s ease-in';
    el.style.transform = 'translateY(110%)';
    window.setTimeout(() => {
      (el.previousElementSibling as HTMLElement | null)?.click();
      // If the owner refused to close (e.g. a modal that is saving), the drawer comes back.
      window.setTimeout(() => el.isConnected && this.settle(), 80);
    }, 200);
  }

  private settle(): void {
    const el = this.host.nativeElement;
    el.style.transition = `transform 0.5s ${SPRING}`;
    el.style.transform = '';
  }
}

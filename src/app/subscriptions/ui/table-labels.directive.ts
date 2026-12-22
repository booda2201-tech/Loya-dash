import { AfterViewInit, Directive, ElementRef, NgZone, OnDestroy } from '@angular/core';

/**
 * Copies each header's text onto the cells below it as `data-label`.
 * On phones the stylesheet turns table rows into stacked cards and prints that label in front of every value,
 * so every `table.sx-table` gets readable cards without each page having to label its own cells.
 * Cells that already carry a `data-label` (set by `sx-table`) are left alone.
 * Cells holding only a zero get `is-zero`. Long plain text gets `is-long` so it wraps instead of stretching the table.
 */
@Directive({ selector: 'table.sx-table' })
export class TableLabelsDirective implements AfterViewInit, OnDestroy {
  private observer?: MutationObserver;
  private resizer?: ResizeObserver;

  constructor(
    private readonly host: ElementRef<HTMLTableElement>,
    private readonly zone: NgZone,
  ) {}

  ngAfterViewInit(): void {
    this.label();
    // Rows arrive and change after the first render (paging, filters, tab switches), so keep watching.
    this.zone.runOutsideAngular(() => {
      this.observer = new MutationObserver(() => this.label());
      this.observer.observe(this.host.nativeElement, { childList: true, subtree: true, characterData: true });
      const scroller = this.host.nativeElement.closest<HTMLElement>('.sx-scroll');
      if (scroller && typeof ResizeObserver !== 'undefined') {
        this.resizer = new ResizeObserver(() => this.tighten());
        this.resizer.observe(scroller);
      }
    });
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
    this.resizer?.disconnect();
  }

  /** A table that is only slightly too wide gets tighter cell padding instead of a scrollbar. */
  private tighten(): void {
    const table = this.host.nativeElement;
    const scroller = table.closest<HTMLElement>('.sx-scroll');
    if (!scroller) return;
    table.classList.remove('is-tight');
    if (scroller.scrollWidth - scroller.clientWidth > 1) {
      table.classList.add('is-tight');
    }
  }

  private label(): void {
    const table = this.host.nativeElement;
    const headers = Array.from(table.tHead?.rows[0]?.cells ?? []).map((cell) => (cell.textContent ?? '').trim());
    if (!headers.length) {
      return;
    }
    this.tighten();
    table.querySelectorAll('tbody > tr').forEach((row) => {
      Array.from(row.children).forEach((cell, index) => {
        if (headers[index] && !cell.hasAttribute('data-label')) {
          cell.setAttribute('data-label', headers[index]);
        }
        const long = isLong(cell);
        if (long !== cell.classList.contains('is-long')) {
          cell.classList.toggle('is-long', long);
        }
        const zero = isZero(cell);
        if (zero !== cell.classList.contains('is-zero')) {
          cell.classList.toggle('is-zero', zero);
        }
      });
    });
  }
}

/** A cell that only says "0" (optionally with a currency or %) is faded so real figures stand out. */
function isZero(cell: Element): boolean {
  if (cell.querySelector('code, button, a, input, sx-badge')) {
    return false;
  }
  const text = (cell.textContent ?? '').trim();
  if (!text || text.length > 16) {
    return false;
  }
  const digits = text.replace(/[^\d٠-٩]/g, '');
  return digits.length > 0 && /^[0٠]+$/.test(digits) && !/[a-z]{4,}/i.test(text);
}

/** Free text (descriptions, notes, addresses) is allowed to wrap; names, dates, codes and badges stay on one line. */
function isLong(cell: Element): boolean {
  if (cell.querySelector('code, button, a, input, sx-badge, sx-ident, sx-menu, .sx-value-pill')) {
    return false;
  }
  const text = (cell.textContent ?? '').trim();
  return text.length > 32 && /\s/.test(text);
}

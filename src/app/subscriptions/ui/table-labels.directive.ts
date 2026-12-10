import { AfterViewInit, Directive, ElementRef, NgZone, OnDestroy } from '@angular/core';

/**
 * Copies each header's text onto the cells below it as `data-label`.
 * On phones the stylesheet turns table rows into stacked cards and prints that label in front of every value,
 * so every `table.sx-table` gets readable cards without each page having to label its own cells.
 * Cells that already carry a `data-label` (set by `sx-table`) are left alone.
 */
@Directive({ selector: 'table.sx-table' })
export class TableLabelsDirective implements AfterViewInit, OnDestroy {
  private observer?: MutationObserver;

  constructor(
    private readonly host: ElementRef<HTMLTableElement>,
    private readonly zone: NgZone,
  ) {}

  ngAfterViewInit(): void {
    this.label();
    // Rows arrive and change after the first render (paging, filters, tab switches), so keep watching.
    this.zone.runOutsideAngular(() => {
      this.observer = new MutationObserver(() => this.label());
      this.observer.observe(this.host.nativeElement, { childList: true, subtree: true });
    });
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
  }

  private label(): void {
    const table = this.host.nativeElement;
    const headers = Array.from(table.tHead?.rows[0]?.cells ?? []).map((cell) => (cell.textContent ?? '').trim());
    if (!headers.length) {
      return;
    }
    table.querySelectorAll('tbody > tr').forEach((row) => {
      Array.from(row.children).forEach((cell, index) => {
        if (headers[index] && !cell.hasAttribute('data-label')) {
          cell.setAttribute('data-label', headers[index]);
        }
      });
    });
  }
}

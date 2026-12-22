import { AfterViewInit, ChangeDetectorRef, Component, ContentChild, DoCheck, ElementRef, EventEmitter, Input, NgZone, OnDestroy, Output, TemplateRef, ViewChild } from '@angular/core';
import { I18nService } from '../core/i18n.service';
import { PagedList } from '../core/paged-list';
import { PickOption } from '../../shared/pick/pick.component';
import { ToggleCol } from './luxe.components';

export interface TableCol {
  key: string;
  label: string;
  align?: 'start' | 'end' | 'center';
  /** Folds under the first column sooner than other columns when the table runs out of room (lg first, then md). */
  hide?: 'md' | 'lg';
  /** Never folds into the first column's detail line. */
  keep?: boolean;
  nowrap?: boolean;
}

/**
 * Server-driven table: skeleton while loading, empty / filtered-empty / error states, pagination.
 * Cells and row actions are supplied by the page as templates, so every list looks and behaves the same.
 */
@Component({
  selector: 'sx-table',
  template: `
    <div class="sx-table-card card" [class.is-busy]="list.loading && list.items.length > 0" [class.has-cards]="!!cardTpl && !!cellTpl" [class.is-cards]="!!cardTpl && !cellTpl">
      <p class="sx-list-note" *ngIf="note">{{ note }}</p>
      <div class="sx-table-tools sx-desk" *ngIf="toggleable.length && cellTpl && !list.error && !list.empty">
        <sx-col-toggle [cols]="toggleable" [hidden]="hidden" (hiddenChange)="setHidden($event)"></sx-col-toggle>
      </div>
      <!-- Desktop table. A #card template, when also supplied, is the compact phone layout. -->
      <div #scroller class="sx-scroll sx-desk" *ngIf="cellTpl && !list.error && !list.empty">
        <table class="sx-table">
          <thead>
            <tr>
              <th *ngFor="let col of shown" [ngClass]="classes(col)">{{ col.label }}</th>
              <th *ngIf="actionsTpl" class="col-actions">{{ 'common.actions' | t }}</th>
            </tr>
          </thead>
          <tbody *ngIf="list.loading && !list.items.length">
            <tr *ngFor="let row of skeletonRows" class="sx-skel-row" aria-hidden="true">
              <td *ngFor="let col of shown" [ngClass]="classes(col)"><i class="sx-skel"></i></td>
              <td *ngIf="actionsTpl" class="col-actions"><i class="sx-skel sx-skel-short"></i></td>
            </tr>
          </tbody>
          <tbody *ngFor="let row of list.items; trackBy: track" class="sx-rowgroup" [class.has-fold]="folded.length > 0" [class.is-selected]="clickable && selected === row">
            <tr class="sx-main" [class.is-clickable]="clickable" [class.is-selected]="clickable && selected === row" (click)="clickable && rowClick.emit(row)">
              <td *ngFor="let col of shown" [ngClass]="classes(col)" [attr.data-label]="col.label">
                <ng-container [ngTemplateOutlet]="cellTpl" [ngTemplateOutletContext]="{ $implicit: row, col: col }"></ng-container>
              </td>
              <td *ngIf="actionsTpl" class="col-actions" (click)="$event.stopPropagation()">
                <ng-container [ngTemplateOutlet]="actionsTpl" [ngTemplateOutletContext]="{ $implicit: row }"></ng-container>
              </td>
            </tr>
            <tr class="sx-fold-row" *ngIf="folded.length" [class.is-clickable]="clickable" (click)="clickable && rowClick.emit(row)">
              <td [attr.colspan]="shown.length + (actionsTpl ? 1 : 0)" data-label="">
                <dl class="sx-fold">
                  <div class="sx-fold-item" *ngFor="let extra of folded">
                    <dt>{{ extra.label }}</dt>
                    <dd><ng-container [ngTemplateOutlet]="cellTpl" [ngTemplateOutletContext]="{ $implicit: row, col: extra }"></ng-container></dd>
                  </div>
                </dl>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="sx-cards sx-hand" *ngIf="cardTpl && !list.error && !list.empty">
        <ng-container *ngIf="list.loading && !list.items.length">
          <div class="sx-card-skel" *ngFor="let row of skeletonCards" aria-hidden="true">
            <i class="sx-skel"></i><i class="sx-skel"></i><i class="sx-skel sx-skel-short"></i>
          </div>
        </ng-container>
        <ng-container *ngFor="let row of list.items; trackBy: track">
          <ng-container [ngTemplateOutlet]="cardTpl" [ngTemplateOutletContext]="{ $implicit: row }"></ng-container>
        </ng-container>
      </div>

      <sx-state *ngIf="list.error as err" [code]="err.code" [message]="err.message" [retryable]="true" (retry)="list.reload()"></sx-state>

      <sx-state *ngIf="list.empty" [code]="list.filtered ? 'EMPTY_FILTERED' : 'EMPTY'">
        <button *ngIf="list.filtered" type="button" class="btn btn-ghost" (click)="list.clear()">{{ 'common.clearFilters' | t }}</button>
      </sx-state>

      <footer class="sx-pager" *ngIf="!list.error && list.total > 0">
        <span class="sx-pager-info">{{ 'pager.showing' | t: { from: from, to: to, total: i18n.num(list.total) } }}</span>
        <div class="sx-pager-size">
          <app-pick [options]="sizes" [ngModel]="'' + list.pageSize" (ngModelChange)="list.setPageSize(+$event)" [placeholder]="'pager.size' | t"></app-pick>
        </div>
        <nav class="sx-pager-nav" [attr.aria-label]="'pager.nav' | t">
          <button type="button" class="btn btn-icon" [disabled]="list.page <= 1 || list.loading" (click)="list.goTo(list.page - 1)" [attr.aria-label]="'pager.prev' | t">
            <sx-icon [name]="i18n.isRtl ? 'chevronEnd' : 'chevronStart'"></sx-icon>
          </button>
          <span class="sx-pager-page">{{ 'pager.page' | t: { page: list.page, pages: list.pages } }}</span>
          <button type="button" class="btn btn-icon" [disabled]="list.page >= list.pages || list.loading" (click)="list.goTo(list.page + 1)" [attr.aria-label]="'pager.next' | t">
            <sx-icon [name]="i18n.isRtl ? 'chevronStart' : 'chevronEnd'"></sx-icon>
          </button>
        </nav>
      </footer>
    </div>
  `,
})
export class DataTableComponent implements AfterViewInit, DoCheck, OnDestroy {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  @Input({ required: true }) list!: PagedList<any>;
  @Input({ required: true }) cols!: TableCol[];
  @Input() clickable = false;
  /** Row currently open in a detail drawer; it stays lit while the drawer is open. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  @Input() selected: any = null;
  /** Shown above the rows when the loaded set is not a complete server total. */
  @Input() note = '';
  /** Offers a "Columns" toggle for every column but the first. Defaults to on for tables with five or more columns. */
  @Input() columnToggle: boolean | null = null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  @Output() rowClick = new EventEmitter<any>();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  @ContentChild('cell') cellTpl?: TemplateRef<any>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  @ContentChild('actions') actionsTpl?: TemplateRef<any>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  @ContentChild('card') cardTpl?: TemplateRef<any>;

  readonly skeletonRows = [1, 2, 3, 4, 5, 6];
  readonly skeletonCards = [1, 2, 3, 4];
  readonly sizes: PickOption[] = ['12', '24', '48'].map((value) => ({ value, label: value }));

  hidden: string[] = [];
  private hiddenKey = '';
  /** Columns that did not fit and are listed under the first column instead. */
  private foldKeys: string[] = [];
  private shownFor: { cols: TableCol[] | null; hidden: string[] | null; fold: string[] | null } = { cols: null, hidden: null, fold: null };
  private shownCache: TableCol[] = [];
  private foldedCache: TableCol[] = [];
  private scroller?: HTMLElement;
  private resizer?: ResizeObserver;
  private lastWidth = 0;
  private signature = '';
  private itemsRef: unknown = null;
  private pending = false;
  private destroyed = false;
  private toggleFor: { cols: TableCol[] | null; on: boolean | null } = { cols: null, on: null };
  private toggleCache: ToggleCol[] = [];

  @ViewChild('scroller') set scrollerRef(ref: ElementRef<HTMLElement> | undefined) {
    const el = ref?.nativeElement;
    if (el === this.scroller) return;
    this.resizer?.disconnect();
    this.scroller = el;
    if (el && typeof ResizeObserver !== 'undefined') {
      this.zone.runOutsideAngular(() => {
        this.resizer = new ResizeObserver(() => {
          const width = Math.round(el.clientWidth);
          if (width !== this.lastWidth) {
            this.lastWidth = width;
            this.fit();
          }
        });
        this.resizer.observe(el);
      });
    }
  }

  constructor(readonly i18n: I18nService, private readonly zone: NgZone, private readonly cdr: ChangeDetectorRef) {}

  ngAfterViewInit(): void {
    // Web fonts change text widths after the first paint.
    document.fonts?.ready.then(() => this.schedule());
  }

  ngDoCheck(): void {
    const signature = `||`;
    if (signature !== this.signature || this.itemsRef !== this.list.items) {
      this.signature = signature;
      this.itemsRef = this.list.items;
      this.schedule();
    }
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.resizer?.disconnect();
  }

  get toggleable(): ToggleCol[] {
    if (this.toggleFor.cols !== this.cols || this.toggleFor.on !== this.columnToggle) {
      this.toggleFor = { cols: this.cols, on: this.columnToggle };
      const on = this.columnToggle ?? this.cols.length >= 5;
      this.toggleCache = on ? this.cols.slice(1).filter((col) => col.key !== 'pick').map((col) => ({ key: col.key, label: col.label })) : [];
    }
    return this.toggleCache;
  }

  get shown(): TableCol[] {
    this.sync();
    return this.shownCache;
  }

  get folded(): TableCol[] {
    this.sync();
    return this.foldedCache;
  }

  private sync(): void {
    const key = this.storageKey();
    if (key !== this.hiddenKey) {
      this.hiddenKey = key;
      this.hidden = readHidden(key);
    }
    if (this.shownFor.cols !== this.cols || this.shownFor.hidden !== this.hidden || this.shownFor.fold !== this.foldKeys) {
      this.shownFor = { cols: this.cols, hidden: this.hidden, fold: this.foldKeys };
      const live = this.hidden.length ? this.cols.filter((col) => !this.hidden.includes(col.key)) : this.cols;
      this.shownCache = this.foldKeys.length ? live.filter((col) => !this.foldKeys.includes(col.key)) : live;
      this.foldedCache = this.foldKeys.length ? live.filter((col) => this.foldKeys.includes(col.key)) : [];
    }
  }

  /** Re-measures after the next render (data, paging, column toggles). */
  private schedule(): void {
    if (this.pending) return;
    this.pending = true;
    Promise.resolve().then(() => {
      this.pending = false;
      this.fit();
    });
  }

  /**
   * Fits the table to its container without a horizontal scrollbar: columns that do not fit are folded into a
   * detail line under the first column, widest (and lowest priority) first, so every value stays visible.
   */
  private fit(): void {
    const scroller = this.scroller;
    if (this.destroyed || !scroller || !this.cellTpl || !this.list.items.length) return;
    this.foldKeys = [];
    this.cdr.detectChanges();
    for (let guard = this.cols.length; guard > 0 && scroller.scrollWidth - scroller.clientWidth > 1; guard--) {
      const next = this.widest(scroller);
      if (!next) break;
      this.foldKeys = [...this.foldKeys, next];
      this.cdr.detectChanges();
    }
  }

  private widest(scroller: HTMLElement): string | null {
    const heads = Array.from(scroller.querySelectorAll('thead th'));
    const rank = (col: TableCol) => (col.hide === 'lg' ? 0 : col.hide === 'md' ? 1 : 2);
    let bestKey: string | null = null;
    let bestRank = 3;
    let bestWidth = -1;
    const cols = this.shown;
    for (let index = 1; index < cols.length; index++) {
      const col = cols[index];
      if (col.keep || col.key === 'pick' || col.key === 'status') continue;
      const width = heads[index]?.getBoundingClientRect().width ?? 0;
      const r = rank(col);
      if (r < bestRank || (r === bestRank && width > bestWidth)) {
        bestKey = col.key;
        bestRank = r;
        bestWidth = width;
      }
    }
    return bestKey;
  }

  setHidden(keys: string[]): void {
    // At least one switchable column stays visible.
    if (keys.length >= this.toggleable.length) return;
    this.hidden = keys;
    this.schedule();
    try {
      localStorage.setItem(this.storageKey(), JSON.stringify(keys));
    } catch {
      /* storage unavailable: the choice lasts for this view only */
    }
  }

  get from(): string {
    return this.i18n.num((this.list.page - 1) * this.list.pageSize + 1);
  }

  get to(): string {
    return this.i18n.num(Math.min(this.list.total, this.list.page * this.list.pageSize));
  }

  classes(col: TableCol): string[] {
    return [`align-${col.align ?? 'start'}`, col.nowrap ? 'nowrap' : ''].filter(Boolean);
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  track(index: number, row: any): unknown {
    return row?.id ?? index;
  }

  private storageKey(): string {
    return `sx-cols:${this.cols.map((col) => col.key).join('|')}`;
  }
}

function readHidden(key: string): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

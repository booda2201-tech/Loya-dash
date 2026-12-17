import { Component, ContentChild, EventEmitter, Input, Output, TemplateRef } from '@angular/core';
import { I18nService } from '../core/i18n.service';
import { PagedList } from '../core/paged-list';
import { PickOption } from '../../shared/pick/pick.component';

export interface TableCol {
  key: string;
  label: string;
  align?: 'start' | 'end' | 'center';
  /** Hidden below this breakpoint to keep small screens readable. */
  hide?: 'md' | 'lg';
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
      <!-- Desktop table. A #card template, when also supplied, is the compact phone layout. -->
      <div class="sx-scroll sx-desk" *ngIf="cellTpl && !list.error && !list.empty">
        <table class="sx-table">
          <thead>
            <tr>
              <th *ngFor="let col of cols" [ngClass]="classes(col)">{{ col.label }}</th>
              <th *ngIf="actionsTpl" class="col-actions">{{ 'common.actions' | t }}</th>
            </tr>
          </thead>
          <tbody *ngIf="list.loading && !list.items.length">
            <tr *ngFor="let row of skeletonRows" class="sx-skel-row" aria-hidden="true">
              <td *ngFor="let col of cols" [ngClass]="classes(col)"><i class="sx-skel"></i></td>
              <td *ngIf="actionsTpl" class="col-actions"><i class="sx-skel sx-skel-short"></i></td>
            </tr>
          </tbody>
          <tbody *ngIf="list.items.length">
            <tr *ngFor="let row of list.items; trackBy: track" [class.is-clickable]="clickable" (click)="clickable && rowClick.emit(row)">
              <td *ngFor="let col of cols" [ngClass]="classes(col)" [attr.data-label]="col.label">
                <ng-container [ngTemplateOutlet]="cellTpl" [ngTemplateOutletContext]="{ $implicit: row, col: col }"></ng-container>
              </td>
              <td *ngIf="actionsTpl" class="col-actions" (click)="$event.stopPropagation()">
                <ng-container [ngTemplateOutlet]="actionsTpl" [ngTemplateOutletContext]="{ $implicit: row }"></ng-container>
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
export class DataTableComponent {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  @Input({ required: true }) list!: PagedList<any>;
  @Input({ required: true }) cols!: TableCol[];
  @Input() clickable = false;
  /** Shown above the rows when the loaded set is not a complete server total. */
  @Input() note = '';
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

  constructor(readonly i18n: I18nService) {}

  get from(): string {
    return this.i18n.num((this.list.page - 1) * this.list.pageSize + 1);
  }

  get to(): string {
    return this.i18n.num(Math.min(this.list.total, this.list.page * this.list.pageSize));
  }

  classes(col: TableCol): string[] {
    return [`align-${col.align ?? 'start'}`, col.hide ? `hide-${col.hide}` : '', col.nowrap ? 'nowrap' : ''].filter(Boolean);
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  track(index: number, row: any): unknown {
    return row?.id ?? index;
  }
}

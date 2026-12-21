import { Component, DestroyRef, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { PickOption } from '../../../shared/pick/pick.component';
import { SubscriptionsApi, asApiError } from '../../core/api';
import { DialogService } from '../../core/dialog.service';
import { ActionDef, ActionId, SubActionRunner } from '../../core/actions';
import { MenuAction } from '../../ui/menu.component';
import { I18nService } from '../../core/i18n.service';
import { SubLookupsService } from '../../core/lookups.service';
import { BatchExport, CardStatus, InventoryCard, InventoryPlan, PhysicalCard } from '../../core/models';
import { exportFormats } from '../batches/batches.component';
import { ToastService } from '../../core/toast.service';
import { PagedList } from '../../core/paged-list';
import { SubScopeService } from '../../core/scope.service';
import { TableCol } from '../../ui/table.component';

const STATUSES: CardStatus[] = ['unassigned', 'active', 'expired', 'disabled', 'blocked', 'replaced', 'revoked'];

@Component({
  selector: 'sx-cards-page',
  template: `
    <div class="sx-page page-teal">
      <sx-head [title]="'cards.title' | t" [subtitle]="'cards.subtitle' | t" icon="card" [count]="list.total ? (list.total | snum) : ''"></sx-head>

      <div class="sx-toolbar card"><div class="sx-filters">
        <label class="sx-search">
          <sx-icon name="search"></sx-icon>
          <input type="search" [(ngModel)]="list.search" (ngModelChange)="list.onSearch()" [placeholder]="'cards.search' | t" />
        </label>
        <div class="sx-field is-inline"><app-pick [options]="planOptions" [ngModel]="list.filters['planId']" (ngModelChange)="list.setFilter('planId', $event)" [placeholder]="'common.plan' | t"></app-pick></div>
        <div class="sx-field is-inline"><app-pick [options]="statusOptions" [ngModel]="list.filters['status']" (ngModelChange)="list.setFilter('status', $event)" [placeholder]="'common.status' | t"></app-pick></div>
        <div class="sx-field is-inline"><app-pick [options]="stockOptions" [ngModel]="stockFilter" (ngModelChange)="setStock($event)" [placeholder]="'cards.stockFilter' | t"></app-pick></div>
      </div></div>

      <section class="sx-table-card card" *ngIf="stock.length">
        <div class="sx-scroll">
          <table class="sx-table">
            <thead>
              <tr>
                <th>{{ 'common.plan' | t }}</th>
                <th>{{ 'common.status' | t }}</th>
                <th>{{ 'cards.availableCount' | t }}</th>
                <th>{{ 'cards.digitalAssigned' | t }}</th>
                <th>{{ 'cards.physicalAssigned' | t }}</th>
                <th>{{ 'cards.pendingDemand' | t }}</th>
                <th>{{ 'plans.lowStock' | t }}</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let plan of stock">
                <td>{{ plan.name | loc }}</td>
                <td>{{ ('cards.stock.' + (plan.stockStatus || 'InStock')) | t }}</td>
                <td>{{ plan.availableCards | snum }}</td>
                <td>{{ plan.assignedDigital | snum }}</td>
                <td>{{ plan.assignedPhysical | snum }}</td>
                <td>{{ plan.pendingRequests | snum }}<small class="sx-sub" *ngIf="plan.pendingWithoutStock">{{ 'cards.pendingShort' | t }}: {{ plan.pendingWithoutStock | snum }}</small><small class="sx-sub" *ngIf="plan.hasPotentialShortage">{{ 'cards.shortage' | t }}</small></td>
                <td>{{ plan.lowStockThreshold | snum }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <div class="sx-banner tone-info"><sx-icon name="shield"></sx-icon><span>{{ 'cards.secretNote' | t }}</span></div>

      <section class="card sx-panel">
        <div class="sx-panel-head"><h2>{{ 'cards.inventoryCatalog' | t }}</h2></div>
        <div class="sx-filters">
          <div class="sx-field is-inline"><app-pick [options]="assignmentOptions" [ngModel]="inventory.filters['assignmentType']" (ngModelChange)="inventory.setFilter('assignmentType', $event)" [placeholder]="'cards.assignment.all' | t"></app-pick></div>
        </div>
        <sx-table [list]="inventory" [cols]="inventoryCols">
          <ng-template #cell let-row let-col="col">
            <ng-container [ngSwitch]="col.key">
              <span *ngSwitchCase="'number'" dir="ltr">{{ row.cardNumber || '—' }}</span>
              <sx-badge *ngSwitchCase="'status'" kind="card" [value]="row.status"></sx-badge>
              <span *ngSwitchCase="'assignment'">{{ row.assignment ? (('cards.assignment.' + row.assignment) | t) : '—' }}</span>
              <span *ngSwitchCase="'created'">{{ row.createdAt | sdate }}</span>
            </ng-container>
          </ng-template>
        </sx-table>
      </section>

      <div class="sx-action-row" *ngIf="selectedIds.length">
        <button type="button" class="btn" (click)="exportSelected()">{{ 'cards.exportSelected' | t }} ({{ selectedIds.length | snum }})</button>
      </div>

      <sx-table [list]="list" [cols]="cols" [clickable]="true" (rowClick)="open($event)">
        <ng-template #cell let-row let-col="col">
          <ng-container [ngSwitch]="col.key">
            <span *ngSwitchCase="'pick'"><input type="checkbox" [checked]="selectedIds.includes(row.id)" (click)="$event.stopPropagation()" (change)="toggleSelect(row.id)" /></span>
            <span *ngSwitchCase="'number'" dir="ltr">{{ row.cardNumber || '—' }}</span>
            <span *ngSwitchCase="'plan'">{{ row.plan | loc }}</span>
            <span *ngSwitchCase="'assignment'">{{ row.assignment ? (('cards.assignment.' + row.assignment) | t) : '—' }}</span>
            <span *ngSwitchCase="'customer'">{{ row.customerName || (row.customerId || row.subscriptionId ? '—' : ('cards.noCustomer' | t)) }}</span>
            <sx-badge *ngSwitchCase="'status'" kind="card" [value]="row.status"></sx-badge>
            <ng-container *ngSwitchCase="'dates'">
              <ng-container *ngIf="row.activationDate || row.expirationDate; else noDates">{{ row.activationDate | sdate }} – {{ row.expirationDate | sdate }}</ng-container>
              <ng-template #noDates>—</ng-template>
            </ng-container>
          </ng-container>
        </ng-template>
        <ng-template #actions let-row>
          <button type="button" class="btn btn-icon" [attr.aria-label]="'common.view' | t" (click)="open(row)"><sx-icon name="eye"></sx-icon></button>
          <sx-menu [actions]="row.flags | actions: 'card'" (pick)="run($event, row)"></sx-menu>
        </ng-template>
        <ng-template #card let-row>
          <article class="sx-rec is-click has-menu" tabindex="0" (click)="open(row)" (keydown.enter)="open(row)">
            <div class="sx-plastic" [class.is-quiet]="isQuiet(row)">
              <header>
                <span>{{ row.plan | loc }}</span>
                <sx-icon name="card"></sx-icon>
              </header>
              <code>{{ row.cardNumber }}</code>
            </div>
            <div class="sx-rec-top">
              <div class="sx-rec-title">
                <b *ngIf="row.customerName">{{ row.customerName }}</b>
                <b *ngIf="!row.customerName && (row.customerId || row.subscriptionId)" class="sx-muted">—</b>
                <b *ngIf="!row.customerName && !row.customerId && !row.subscriptionId" class="sx-muted">{{ 'cards.noCustomer' | t }}</b>
                <small>{{ row.merchant | loc }}</small>
              </div>
              <sx-badge class="sx-rec-end" kind="card" [value]="row.status"></sx-badge>
            </div>
            <dl class="sx-rec-facts">
              <div><dt>{{ 'cards.assignment' | t }}</dt><dd>{{ row.assignment ? (('cards.assignment.' + row.assignment) | t) : '—' }}</dd></div>
              <div><dt>{{ 'cards.batch' | t }}</dt><dd><code class="sx-code">{{ row.batchCode }}</code></dd></div>
              <div>
                <dt>{{ 'cards.validity' | t }}</dt>
                <dd *ngIf="row.activationDate || row.expirationDate; else none">{{ row.activationDate | sdate }} – {{ row.expirationDate | sdate }}</dd>
                <ng-template #none><dd class="sx-muted">—</dd></ng-template>
              </div>
            </dl>
            <footer class="sx-rec-foot">
              <span>{{ 'common.created' | t }}: {{ row.createdAt | sdate }}</span>
              <div class="sx-row-actions" (click)="$event.stopPropagation()" (keydown.enter)="$event.stopPropagation()">
                <sx-menu [actions]="row.flags | actions: 'card'" (pick)="run($event, row)"></sx-menu>
              </div>
            </footer>
          </article>
        </ng-template>
      </sx-table>

      <sx-modal [open]="!!detail" [title]="detail?.cardNumber || ''" size="md" (closed)="detail = null">
        <ng-container *ngIf="detail as card">
          <div class="sx-detail-head">
            <sx-badge kind="card" [value]="card.status"></sx-badge>
            <span>{{ card.merchant | loc }}</span>
          </div>
          <dl class="sx-kv is-grid">
            <div><dt>{{ 'common.cardNumber' | t }}</dt><dd><code class="sx-code">{{ card.cardNumber }}</code></dd></div>
            <div><dt>{{ 'common.plan' | t }}</dt><dd>{{ card.plan | loc }}</dd></div>
            <div><dt>{{ 'common.customer' | t }}</dt><dd>{{ card.customerName || '—' }}</dd></div>
            <div><dt>{{ 'cards.assignment' | t }}</dt><dd>{{ card.assignment ? (('cards.assignment.' + card.assignment) | t) : '—' }}</dd></div>
            <div><dt>{{ 'cards.batch' | t }}</dt><dd>{{ card.batchCode }}</dd></div>
            <div><dt>{{ 'common.created' | t }}</dt><dd>{{ card.createdAt | sdate }}</dd></div>
            <div><dt>{{ 'cards.activation' | t }}</dt><dd>{{ card.activationDate | sdate }}</dd></div>
            <div><dt>{{ 'cards.expiration' | t }}</dt><dd>{{ card.expirationDate | sdate }}</dd></div>
          </dl>
          <a *ngIf="card.subscriptionId" class="sx-link" [routerLink]="['/subscriptions/subscriptions', card.subscriptionId]">{{ 'cards.openSubscription' | t }}<sx-icon name="chevronEnd"></sx-icon></a>
          <div class="sx-banner tone-info"><sx-icon name="shield"></sx-icon><span>{{ 'cards.secretNote' | t }}</span></div>
        </ng-container>
        <div sx-footer>
          <ng-container *ngIf="detail as card">
            <button *ngFor="let action of card.flags | actions: 'card'" type="button" class="btn btn-ghost" [ngClass]="action.tone ? 'tone-' + action.tone : ''" (click)="run(action, card)">
              <sx-icon [name]="action.icon"></sx-icon>{{ action.label | t }}
            </button>
            <button *ngIf="card.status === 'unassigned'" type="button" class="btn btn-ghost" (click)="startReassign(card)">{{ 'cards.reassign' | t }}</button>
            <button type="button" class="btn btn-ghost" (click)="download(card)">{{ 'cards.export' | t }}</button>
          </ng-container>
          <button type="button" class="btn" (click)="detail = null">{{ 'common.close' | t }}</button>
        </div>
      </sx-modal>

      <sx-modal [open]="!!reassign" [title]="'cards.reassign' | t" (closed)="reassign = null">
        <div class="sx-field" *ngIf="reassign">
          <label>{{ 'common.plan' | t }}</label>
          <app-pick [options]="reassignPlans" [(ngModel)]="reassignPlan" [placeholder]="'common.choose' | t"></app-pick>
        </div>
        <div sx-footer>
          <button type="button" class="btn btn-ghost" (click)="reassign = null">{{ 'common.cancel' | t }}</button>
          <button type="button" class="btn" [disabled]="!reassignPlan || reassignPlan === 'all'" (click)="confirmReassign()">{{ 'common.save' | t }}</button>
        </div>
      </sx-modal>
    </div>
  `,
})
export class CardsPageComponent implements OnInit {
  readonly list: PagedList<PhysicalCard>;
  readonly inventory: PagedList<InventoryCard>;
  cols: TableCol[] = [];
  inventoryCols: TableCol[] = [];
  assignmentOptions: PickOption[] = [];
  selectedIds: string[] = [];
  planOptions: PickOption[] = [];

  get reassignPlans(): PickOption[] {
    return this.planOptions.filter((option) => option.value !== 'all');
  }
  statusOptions: PickOption[] = [];
  stockOptions: PickOption[] = [];
  stock: InventoryPlan[] = [];
  stockFilter = 'all';
  detail: PhysicalCard | null = null;
  reassign: PhysicalCard | null = null;
  reassignPlan = '';

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly dialog: DialogService,
    private readonly runner: SubActionRunner,
    private readonly lookups: SubLookupsService,
    private readonly scope: SubScopeService,
    private readonly i18n: I18nService,
    private readonly toast: ToastService,
    destroyRef: DestroyRef,
  ) {
    this.list = new PagedList((query) => this.api.cards(query), destroyRef, scope, { merchant: true }, { planId: 'all', status: 'all' });
    this.inventory = new PagedList((query) => this.api.inventoryCards(query), destroyRef, scope, { merchant: true }, { assignmentType: 'all', planId: 'all' });
    this.scope.changes$.pipe(takeUntilDestroyed(destroyRef)).subscribe(() => {
      // A plan belongs to one merchant, so a merchant change drops the plan filter.
      if (this.list.filters['planId'] !== 'all') {
        this.list.setFilter('planId', 'all');
      }
      this.buildPlans();
      this.loadStock();
    });
  }

  ngOnInit(): void {
    const t = (key: string) => this.i18n.t(key);
    this.cols = [
      { key: 'pick', label: t('cards.selected'), nowrap: true },
      { key: 'number', label: t('common.cardNumber'), nowrap: true },
      { key: 'plan', label: t('common.plan') },
      { key: 'customer', label: t('common.customer'), hide: 'md' },
      { key: 'assignment', label: t('cards.assignment'), hide: 'md' },
      { key: 'status', label: t('common.status') },
      { key: 'dates', label: t('cards.validity'), hide: 'lg' },
    ];
    this.inventoryCols = [
      { key: 'number', label: t('common.cardNumber'), nowrap: true },
      { key: 'status', label: t('common.status') },
      { key: 'assignment', label: t('cards.assignment') },
      { key: 'created', label: t('common.created'), hide: 'md' },
    ];
    this.assignmentOptions = [
      { value: 'all', label: t('cards.assignment.all') },
      { value: 'unassigned', label: t('cards.assignment.unassigned') },
      { value: 'digital', label: t('cards.assignment.digital') },
      { value: 'physical', label: t('cards.assignment.physical') },
    ];
    this.statusOptions = [{ value: 'all', label: t('common.allStatuses') }, ...STATUSES.map((value) => ({ value, label: t(`status.card.${value}`) }))];
    this.stockOptions = [
      { value: 'all', label: t('cards.stock.all') },
      { value: 'InStock', label: t('cards.stock.InStock') },
      { value: 'LowStock', label: t('cards.stock.LowStock') },
    ];
    this.lookups.load().subscribe(() => this.buildPlans());
    this.loadStock();
    this.list.start();
    this.inventory.start();
  }

  toggleSelect(id: string): void {
    this.selectedIds = this.selectedIds.includes(id) ? this.selectedIds.filter((item) => item !== id) : [...this.selectedIds, id];
  }

  async exportSelected(): Promise<void> {
    if (!this.selectedIds.length) return;
    const formats = this.selectedIds.length === 1 ? exportFormats() : exportFormats().filter((item) => item.value !== 'png');
    const file = await this.dialog.confirm<BatchExport>({
      title: this.i18n.t('cards.exportSelected'),
      details: [{ label: this.i18n.t('cards.selected'), value: this.i18n.num(this.selectedIds.length) }],
      reason: 'none',
      fields: [{ key: 'format', label: this.i18n.t('batches.format'), type: 'pick', options: formats, value: this.selectedIds.length === 1 ? 'png' : 'pdf', required: true }],
      confirmLabel: this.i18n.t('cards.exportSelected'),
      run: (values) => this.api.exportCards(this.selectedIds, values['format'] || 'pdf'),
    });
    if (!file) return;
    const blob = file.blob ?? new Blob([file.content], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = file.fileName;
    link.click();
    URL.revokeObjectURL(url);
    this.toast.success(this.i18n.t('toast.fileExported'));
  }

  open(row: PhysicalCard): void {
    this.detail = row;
    this.api.card(row.cardNumber).subscribe({
      next: (full) => {
        if (this.detail?.cardNumber === row.cardNumber) this.detail = { ...full, assignment: full.assignment ?? row.assignment };
      },
      error: () => undefined,
    });
  }

  setStock(value: string): void {
    this.stockFilter = value;
    this.loadStock();
  }

  startReassign(card: PhysicalCard): void {
    this.reassign = card;
    this.reassignPlan = '';
    this.detail = null;
  }

  confirmReassign(): void {
    const card = this.reassign;
    if (!card || !this.reassignPlan || this.reassignPlan === 'all') return;
    this.api.reassignCard(card.id, this.reassignPlan).subscribe({
      next: () => {
        this.reassign = null;
        this.toast.success(this.i18n.t('cards.reassigned'));
        this.list.reload();
        this.loadStock();
      },
      error: (error: unknown) => this.toast.error(asApiError(error).message),
    });
  }

  async download(card: PhysicalCard): Promise<void> {
    const file = await this.dialog.confirm<BatchExport>({
      title: this.i18n.t('cards.export'),
      details: [{ label: this.i18n.t('common.cardNumber'), value: card.cardNumber }],
      reason: 'none',
      fields: [{ key: 'format', label: this.i18n.t('batches.format'), type: 'pick', options: exportFormats(), value: 'png', required: true }],
      confirmLabel: this.i18n.t('cards.export'),
      run: (values) => this.api.exportCard(card.id, values['format'] || 'png'),
    });
    if (!file) return;
    const blob = file.blob ?? new Blob([file.content], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = file.fileName;
    link.click();
    URL.revokeObjectURL(url);
    this.toast.success(this.i18n.t('toast.fileExported'));
  }

  async run(action: MenuAction | ActionDef, card: PhysicalCard): Promise<void> {
    const changed = await this.runner.run(action.id as ActionId, {
      subscriptionId: card.subscriptionId,
      cardId: card.id,
      cardNumber: card.cardNumber,
      customerName: card.customerName ?? undefined,
      merchantId: card.merchantId,
    });
    if (changed) {
      this.detail = null;
      this.list.reload();
    }
  }

  /** Cards that can no longer be used are drawn in grey so live ones stand out. */
  isQuiet(card: PhysicalCard): boolean {
    return card.status === 'expired' || card.status === 'disabled' || card.status === 'blocked' || card.status === 'replaced' || card.status === 'revoked';
  }

  private buildPlans(): void {
    this.planOptions = this.lookups.planOptions(this.scope.merchantId, true);
  }

  private loadStock(): void {
    this.api.inventory({ page: 1, pageSize: 50, merchantId: this.scope.merchantId, stock: this.stockFilter }).subscribe({
      next: (rows) => (this.stock = rows),
      error: () => (this.stock = []),
    });
  }
}

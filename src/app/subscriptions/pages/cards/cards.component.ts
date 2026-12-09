import { Component, DestroyRef, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { PickOption } from '../../../shared/pick/pick.component';
import { SubscriptionsApi } from '../../core/api';
import { ActionDef, SubActionRunner } from '../../core/actions';
import { I18nService } from '../../core/i18n.service';
import { SubLookupsService } from '../../core/lookups.service';
import { CardStatus, PhysicalCard } from '../../core/models';
import { PagedList } from '../../core/paged-list';
import { SubScopeService } from '../../core/scope.service';
import { TableCol } from '../../ui/table.component';

const STATUSES: CardStatus[] = ['unassigned', 'active', 'expired', 'disabled', 'blocked', 'replaced', 'revoked'];

@Component({
  selector: 'sx-cards-page',
  template: `
    <div class="sx-page">
      <sx-head [title]="'cards.title' | t" [subtitle]="'cards.subtitle' | t"></sx-head>

      <div class="sx-filters">
        <label class="sx-search">
          <sx-icon name="search"></sx-icon>
          <input type="search" [(ngModel)]="list.search" (ngModelChange)="list.onSearch()" [placeholder]="'cards.search' | t" />
        </label>
        <div class="sx-field is-inline"><app-pick [options]="planOptions" [ngModel]="list.filters['planId']" (ngModelChange)="list.setFilter('planId', $event)" [placeholder]="'common.plan' | t"></app-pick></div>
        <div class="sx-field is-inline"><app-pick [options]="statusOptions" [ngModel]="list.filters['status']" (ngModelChange)="list.setFilter('status', $event)" [placeholder]="'common.status' | t"></app-pick></div>
      </div>

      <div class="sx-banner tone-info"><sx-icon name="shield"></sx-icon><span>{{ 'cards.secretNote' | t }}</span></div>

      <sx-table [list]="list" [cols]="cols" [clickable]="true" (rowClick)="detail = $event">
        <ng-template #cell let-row let-col="col">
          <ng-container [ngSwitch]="col.key">
            <ng-container *ngSwitchCase="'number'"><code class="sx-code">{{ row.cardNumber }}</code></ng-container>
            <ng-container *ngSwitchCase="'merchant'">{{ row.merchant | loc }}</ng-container>
            <ng-container *ngSwitchCase="'plan'">{{ row.plan | loc }}</ng-container>
            <ng-container *ngSwitchCase="'customer'">{{ row.customerName || '—' }}</ng-container>
            <ng-container *ngSwitchCase="'status'"><sx-badge kind="card" [value]="row.status"></sx-badge></ng-container>
            <ng-container *ngSwitchCase="'created'">{{ row.createdAt | sdate }}</ng-container>
            <ng-container *ngSwitchCase="'activation'">{{ row.activationDate | sdate }}</ng-container>
            <ng-container *ngSwitchCase="'expiration'">{{ row.expirationDate | sdate }}</ng-container>
          </ng-container>
        </ng-template>
        <ng-template #actions let-row>
          <div class="sx-row-actions">
            <button type="button" class="btn btn-icon" [attr.title]="'common.view' | t" [attr.aria-label]="'common.view' | t" (click)="detail = row"><sx-icon name="eye"></sx-icon></button>
            <sx-menu [actions]="row.flags | actions: 'card'" (pick)="run($event, row)"></sx-menu>
          </div>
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
          </ng-container>
          <button type="button" class="btn" (click)="detail = null">{{ 'common.close' | t }}</button>
        </div>
      </sx-modal>
    </div>
  `,
})
export class CardsPageComponent implements OnInit {
  readonly list: PagedList<PhysicalCard>;
  cols: TableCol[] = [];
  planOptions: PickOption[] = [];
  statusOptions: PickOption[] = [];
  detail: PhysicalCard | null = null;

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly runner: SubActionRunner,
    private readonly lookups: SubLookupsService,
    private readonly scope: SubScopeService,
    private readonly i18n: I18nService,
    destroyRef: DestroyRef,
  ) {
    this.list = new PagedList((query) => this.api.cards(query), destroyRef, scope, { merchant: true }, { planId: 'all', status: 'all' });
    this.scope.changes$.pipe(takeUntilDestroyed(destroyRef)).subscribe(() => {
      // A plan belongs to one merchant, so a merchant change drops the plan filter.
      if (this.list.filters['planId'] !== 'all') {
        this.list.setFilter('planId', 'all');
      }
      this.buildPlans();
    });
  }

  ngOnInit(): void {
    const t = (key: string) => this.i18n.t(key);
    this.cols = [
      { key: 'number', label: t('common.cardNumber'), nowrap: true },
      { key: 'merchant', label: t('common.merchant'), hide: 'md' },
      { key: 'plan', label: t('common.plan') },
      { key: 'customer', label: t('common.customer'), hide: 'md' },
      { key: 'status', label: t('common.status') },
      { key: 'created', label: t('common.created'), hide: 'lg' },
      { key: 'activation', label: t('cards.activation'), hide: 'lg' },
      { key: 'expiration', label: t('cards.expiration'), hide: 'lg' },
    ];
    this.statusOptions = [{ value: 'all', label: t('common.allStatuses') }, ...STATUSES.map((value) => ({ value, label: t(`status.card.${value}`) }))];
    this.lookups.load().subscribe(() => this.buildPlans());
    this.list.start();
  }

  async run(action: ActionDef, card: PhysicalCard): Promise<void> {
    const changed = await this.runner.run(action.id, {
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

  private buildPlans(): void {
    this.planOptions = this.lookups.planOptions(this.scope.merchantId, true);
  }
}

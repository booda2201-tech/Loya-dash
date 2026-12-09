import { Component, DestroyRef, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { PickOption } from '../../../shared/pick/pick.component';
import { SubscriptionsApi } from '../../core/api';
import { ActionDef, ActionId, SubActionRunner } from '../../core/actions';
import { MenuAction } from '../../ui/menu.component';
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
    <div class="sx-page page-teal">
      <sx-head [title]="'cards.title' | t" [subtitle]="'cards.subtitle' | t" icon="card" [count]="list.total ? (list.total | snum) : ''"></sx-head>

      <div class="sx-toolbar card"><div class="sx-filters">
        <label class="sx-search">
          <sx-icon name="search"></sx-icon>
          <input type="search" [(ngModel)]="list.search" (ngModelChange)="list.onSearch()" [placeholder]="'cards.search' | t" />
        </label>
        <div class="sx-field is-inline"><app-pick [options]="planOptions" [ngModel]="list.filters['planId']" (ngModelChange)="list.setFilter('planId', $event)" [placeholder]="'common.plan' | t"></app-pick></div>
        <div class="sx-field is-inline"><app-pick [options]="statusOptions" [ngModel]="list.filters['status']" (ngModelChange)="list.setFilter('status', $event)" [placeholder]="'common.status' | t"></app-pick></div>
      </div></div>

      <div class="sx-banner tone-info"><sx-icon name="shield"></sx-icon><span>{{ 'cards.secretNote' | t }}</span></div>

      <sx-table [list]="list" [cols]="cols">
        <ng-template #card let-row>
          <article class="sx-rec is-click has-menu" tabindex="0" (click)="detail = row" (keydown.enter)="detail = row">
            <div class="sx-plastic" [class.is-quiet]="isQuiet(row)">
              <header>
                <span>{{ row.plan | loc }}</span>
                <sx-icon name="card"></sx-icon>
              </header>
              <code>{{ row.cardNumber }}</code>
            </div>
            <div class="sx-rec-top">
              <div class="sx-rec-title">
                <b *ngIf="row.customerName; else free">{{ row.customerName }}</b>
                <ng-template #free><b class="sx-muted">{{ 'cards.noCustomer' | t }}</b></ng-template>
                <small>{{ row.merchant | loc }}</small>
              </div>
              <sx-badge class="sx-rec-end" kind="card" [value]="row.status"></sx-badge>
            </div>
            <dl class="sx-rec-facts">
              <div><dt>{{ 'cards.batch' | t }}</dt><dd><code class="sx-code">{{ row.batchCode }}</code></dd></div>
              <div>
                <dt>{{ 'cards.validity' | t }}</dt>
                <dd *ngIf="row.activationDate; else none">{{ row.activationDate | sdate }} – {{ row.expirationDate | sdate }}</dd>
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
      { key: 'plan', label: t('common.plan') },
      { key: 'customer', label: t('common.customer'), hide: 'md' },
      { key: 'status', label: t('common.status') },
      { key: 'dates', label: t('cards.validity'), hide: 'lg' },
    ];
    this.statusOptions = [{ value: 'all', label: t('common.allStatuses') }, ...STATUSES.map((value) => ({ value, label: t(`status.card.${value}`) }))];
    this.lookups.load().subscribe(() => this.buildPlans());
    this.list.start();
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
}

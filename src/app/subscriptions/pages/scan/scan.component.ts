import { Component, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Subscription } from 'rxjs';
import { ApiError, SubscriptionsApi, asApiError } from '../../core/api';
import { ActionDef, SubActionRunner } from '../../core/actions';
import { I18nService } from '../../core/i18n.service';
import { ScanResult, ScanState } from '../../core/models';
import { SubSessionService } from '../../core/session.service';
import { FinderComponent } from '../../ui/finder.component';

/** What to headline, most important first. Every other state still shows as a badge. */
const PRIORITY: ScanState[] = [
  'invalid', 'unassigned', 'blocked', 'replaced', 'terminated', 'revoked', 'disabled', 'suspended', 'expired', 'notStarted',
  'redeemedToday', 'redeemable', 'active',
];

const HEADLINE_ICON: Record<ScanState, string> = {
  invalid: 'xCircle', unassigned: 'card', blocked: 'lock', replaced: 'swap', terminated: 'stop', revoked: 'stop', disabled: 'ban',
  suspended: 'pause', expired: 'calendar', notStarted: 'calendar', redeemedToday: 'checkCircle', redeemable: 'checkCircle', active: 'checkCircle',
};

const HEADLINE_TONE: Record<ScanState, string> = {
  invalid: 'bad', unassigned: 'info', blocked: 'bad', replaced: 'info', terminated: 'bad', revoked: 'bad', disabled: 'mute',
  suspended: 'warn', expired: 'warn', notStarted: 'info', redeemedToday: 'info', redeemable: 'ok', active: 'ok',
};

@Component({
  selector: 'sx-scan-page',
  template: `
    <div class="sx-page is-narrow">
      <sx-head [title]="(session.isCashier ? 'scan.titleCashier' : 'scan.title') | t" [subtitle]="(session.isCashier ? 'scan.subtitleCashier' : 'scan.subtitle') | t"></sx-head>

      <sx-finder #finder [busy]="loading" (search)="find($event)"></sx-finder>

      <div *ngIf="loading && !results.length" class="sx-skel-stack" aria-busy="true"><i class="sx-skel sx-skel-title"></i><i class="sx-skel sx-skel-chart"></i></div>

      <sx-state *ngIf="error as err" [code]="err.code" [message]="err.message" [retryable]="err.code === 'NETWORK' || err.code === 'UNKNOWN'" (retry)="find(query)"></sx-state>

      <ng-container *ngIf="!error">
        <article *ngFor="let result of results; trackBy: trackResult" class="card sx-scan" [ngClass]="'tone-' + tone(result)" [class.is-busy]="loading">
          <header class="sx-scan-banner">
            <span class="sx-scan-icon"><sx-icon [name]="icon(result)"></sx-icon></span>
            <div>
              <h2>{{ 'scan.state.' + headline(result) + '.title' | t }}</h2>
              <p>{{ 'scan.state.' + headline(result) + '.msg' | t }}</p>
            </div>
            <div class="sx-scan-states">
              <sx-badge *ngFor="let s of result.states" kind="scan" [value]="s"></sx-badge>
            </div>
          </header>

          <ul class="sx-messages" *ngIf="result.messages.length" aria-label="messages">
            <li *ngFor="let m of result.messages"><sx-icon name="info"></sx-icon><span>{{ m.message }}</span></li>
          </ul>

          <div class="sx-scan-body" *ngIf="result.card as card">
            <dl class="sx-kv is-grid">
              <div><dt>{{ 'common.cardNumber' | t }}</dt><dd><code class="sx-code">{{ card.cardNumber }}</code></dd></div>
              <div><dt>{{ 'subs.cardStatus' | t }}</dt><dd><sx-badge kind="card" [value]="card.status"></sx-badge></dd></div>
              <div><dt>{{ 'common.plan' | t }}</dt><dd>{{ result.plan?.name | loc }}<sx-badge *ngIf="result.plan?.status === 'inactive'" kind="plan" value="inactive"></sx-badge></dd></div>
              <div *ngIf="session.isAdmin"><dt>{{ 'common.merchant' | t }}</dt><dd>{{ card.merchant | loc }}</dd></div>
              <ng-container *ngIf="result.subscription as sub">
                <div><dt>{{ 'common.customer' | t }}</dt><dd>{{ sub.customerName }}</dd></div>
                <div><dt>{{ 'common.phone' | t }}</dt><dd><span dir="ltr" class="sx-num">{{ sub.phone }}</span></dd></div>
                <div><dt>{{ 'subs.subStatus' | t }}</dt><dd><sx-badge kind="subscription" [value]="sub.status"></sx-badge></dd></div>
                <div><dt>{{ 'subs.today' | t }}</dt><dd><sx-badge kind="today" [value]="sub.todayRedemption"></sx-badge></dd></div>
                <div><dt>{{ 'subs.start' | t }}</dt><dd>{{ sub.startDate | sdate }}</dd></div>
                <div><dt>{{ 'subs.end' | t }}</dt><dd>{{ sub.endDate | sdate }}</dd></div>
                <div><dt>{{ 'subs.remaining' | t }}</dt><dd>{{ 'common.days' | t: { n: sub.remainingDays } }}</dd></div>
              </ng-container>
              <ng-container *ngIf="!result.subscription && result.plan as plan">
                <div><dt>{{ 'common.price' | t }}</dt><dd>{{ plan.price | money }}</dd></div>
                <div><dt>{{ 'plans.duration' | t }}</dt><dd>{{ 'common.days' | t: { n: plan.durationDays } }}</dd></div>
              </ng-container>
            </dl>
          </div>

          <footer class="sx-scan-actions" *ngIf="result.card">
            <ng-container *ngIf="result.flags | actions: 'scan' as actions">
              <button
                *ngFor="let action of actions"
                type="button"
                class="btn"
                [class.btn-ghost]="action.id !== 'redeem'"
                [ngClass]="action.tone ? 'tone-' + action.tone : ''"
                [disabled]="loading"
                (click)="run(action, result)"
              >
                <sx-icon [name]="action.icon"></sx-icon>{{ (action.id === 'redeem' ? 'scan.confirmRedemption' : action.label) | t }}
              </button>
              <p class="sx-hint" *ngIf="!actions.length">{{ 'scan.noActions' | t }}</p>
            </ng-container>
            <a *ngIf="session.isAdmin && result.subscription" class="sx-link" [routerLink]="['/subscriptions/subscriptions', result.subscription.id]">{{ 'cards.openSubscription' | t }}<sx-icon name="chevronEnd"></sx-icon></a>
          </footer>
        </article>
      </ng-container>
    </div>
  `,
})
export class ScanPageComponent implements OnInit, OnDestroy {
  @ViewChild('finder') private finder?: FinderComponent;

  query = '';
  loading = false;
  error: ApiError | null = null;
  results: ScanResult[] = [];
  private sub?: Subscription;

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly runner: SubActionRunner,
    private readonly route: ActivatedRoute,
    readonly session: SubSessionService,
    readonly i18n: I18nService,
  ) {}

  ngOnInit(): void {
    const q = this.route.snapshot.queryParamMap.get('q');
    if (q) {
      setTimeout(() => {
        if (this.finder) {
          this.finder.value = q;
        }
        this.find(q);
      });
    }
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }

  find(query: string): void {
    this.query = query;
    this.sub?.unsubscribe();
    this.loading = true;
    this.error = null;
    this.sub = this.api.scan(query).subscribe({
      next: (rows) => {
        this.results = rows;
        this.loading = false;
      },
      error: (error: unknown) => {
        this.results = [];
        this.error = asApiError(error);
        this.loading = false;
      },
    });
  }

  headline(result: ScanResult): ScanState {
    return PRIORITY.find((state) => result.states.includes(state)) ?? 'invalid';
  }

  tone(result: ScanResult): string {
    return HEADLINE_TONE[this.headline(result)];
  }

  icon(result: ScanResult): string {
    return HEADLINE_ICON[this.headline(result)];
  }

  trackResult(index: number, result: ScanResult): string {
    return result.card?.id ?? `${index}`;
  }

  async run(action: ActionDef, result: ScanResult): Promise<void> {
    const card = result.card;
    if (!card) {
      return;
    }
    const changed = await this.runner.run(action.id, {
      subscriptionId: result.subscription?.id ?? null,
      cardId: card.id,
      cardNumber: card.cardNumber,
      customerName: result.subscription?.customerName,
      merchantId: card.merchantId,
    });
    if (changed) {
      this.find(this.query);
    }
  }
}

import { Component, EventEmitter, HostListener, Input, Output } from '@angular/core';
import { ApiErrorCode } from '../core/api';
import { I18nService } from '../core/i18n.service';

/* ───────────── Page header ───────────── */

/** Small (i) button; the explanation opens as a popover on hover, focus or tap. */
@Component({
  selector: 'sx-info',
  template: `
    <span class="sx-info" [class.is-open]="open">
      <button type="button" class="sx-info-btn" [attr.aria-label]="'common.info' | t" [attr.aria-expanded]="open" (click)="toggle($event)">
        <sx-icon name="info"></sx-icon>
      </button>
      <span class="sx-info-pop" role="tooltip">{{ text }}</span>
    </span>
  `,
})
export class InfoTipComponent {
  @Input() text = '';
  open = false;

  toggle(event: MouseEvent): void {
    event.stopPropagation();
    this.open = !this.open;
  }

  @HostListener('document:click')
  @HostListener('document:keydown.escape')
  close(): void {
    this.open = false;
  }
}

@Component({
  selector: 'sx-head',
  template: `
    <header class="sx-head">
      <div class="sx-head-copy">
        <span class="sx-head-mark" *ngIf="icon" aria-hidden="true"><sx-icon [name]="icon"></sx-icon></span>
        <div class="sx-head-text">
          <h1>
            <span class="sx-head-title">{{ title }}</span>
            <span class="sx-head-count" *ngIf="count">{{ count }}</span>
            <sx-info *ngIf="subtitle" [text]="subtitle"></sx-info>
            <ng-content select="[sx-head-meta]"></ng-content>
          </h1>
        </div>
      </div>
      <div class="sx-head-actions"><ng-content></ng-content></div>
    </header>
  `,
})
export class PageHeadComponent {
  @Input() title = '';
  /** One-line explanation, shown behind the (i) next to the title so the header stays a single line. */
  @Input() subtitle = '';
  /** Optional identity: a coloured icon next to the title (the colour comes from the page's `page-*` class). */
  @Input() icon = '';
  /** Optional total shown as a small chip next to the title. */
  @Input() count: string | number = '';
}

/* ───────────── Status badge ───────────── */

type Tone = 'ok' | 'warn' | 'bad' | 'info' | 'mute' | 'brand' | 'violet';

const TONES: Record<string, Record<string, Tone>> = {
  card: { unassigned: 'mute', active: 'ok', expired: 'warn', disabled: 'mute', blocked: 'bad', replaced: 'info', revoked: 'bad' },
  subscription: { pendingPayment: 'warn', notStarted: 'info', active: 'ok', expired: 'warn', cancelled: 'mute', suspended: 'warn', terminated: 'bad' },
  plan: { active: 'ok', inactive: 'mute' },
  payment: { confirmed: 'ok', pending: 'warn' },
  operation: { activation: 'brand', renewal: 'info' },
  redemption: { completed: 'ok', cancelled: 'bad' },
  benefit: { available: 'ok', usedToday: 'info', limitReached: 'warn', unavailable: 'mute', suspended: 'warn', expired: 'mute' },
  benefitType: { percentageDiscount: 'brand', fixedDiscount: 'info', freeQuantity: 'ok', specialPrice: 'brand' },
  outcome: { redeemed: 'ok', selectionRequired: 'info', notAllowed: 'warn', info: 'mute' },
  account: { enabled: 'ok', disabled: 'mute', unknown: 'warn' },
  assignment: { assigned: 'ok', unassigned: 'warn' },
  period: { current: 'ok', future: 'info', previous: 'mute' },
  issue: { conflicting: 'bad', invalid: 'warn', review: 'info' },
  channel: { cash: 'mute', digital: 'info' },
  tx: { activation: 'brand', paymentConfirmation: 'info', renewal: 'info', redemption: 'ok' },
  offer: { draft: 'info', published: 'ok', stopped: 'mute' },
  scan: {
    unassigned: 'mute', active: 'ok', notStarted: 'info', expired: 'warn',
    blocked: 'bad', suspended: 'warn', replaced: 'info', terminated: 'bad', disabled: 'mute', revoked: 'bad', invalid: 'bad',
  },
};

@Component({
  selector: 'sx-badge',
  template: `<span class="sx-badge" [ngClass]="'tone-' + tone"><i></i>{{ label }}</span>`,
})
export class StatusBadgeComponent {
  @Input() kind = 'card';
  @Input() value: string | null | undefined = '';

  constructor(private readonly i18n: I18nService) {}

  get tone(): Tone {
    return TONES[this.kind]?.[this.value ?? ''] ?? 'mute';
  }

  get label(): string {
    return this.i18n.t(`status.${this.kind}.${this.value ?? ''}`);
  }
}

/* ───────────── KPI ───────────── */

@Component({
  selector: 'sx-stat',
  template: `
    <article class="sx-stat card" [class.is-featured]="featured" [ngClass]="tone ? 'tone-' + tone : null">
      <div class="sx-stat-top">
        <span class="sx-stat-icon"><sx-icon [name]="icon"></sx-icon></span>
        <span class="sx-tag-scope" *ngIf="tag">{{ tag }}</span>
      </div>
      <div class="sx-stat-body">
        <small>{{ label }}<ng-container *ngIf="hint && !loading"> · {{ hint }}</ng-container></small>
        <b *ngIf="!loading; else skeleton" [sxCountUp]="value"></b>
        <ng-template #skeleton><i class="sx-skel sx-skel-num"></i></ng-template>
      </div>
    </article>
  `,
})
export class StatCardComponent {
  @Input() label = '';
  @Input() value: string | number = '';
  @Input() icon = 'overview';
  @Input() hint = '';
  /** Which time frame the number covers ("Today", "30 days", "Current"). */
  @Input() tag = '';
  @Input() loading = false;
  @Input() tone: Tone | '' = '';
  /** Featured hero KPI tile rendered with the Loya mesh gradient. */
  @Input() featured = false;
}

/* ───────────── State (empty / error / forbidden / ...) ───────────── */

const STATE_ICON: Record<string, [string, Tone]> = {
  UNAUTHORIZED: ['lock', 'warn'],
  FORBIDDEN: ['shield', 'bad'],
  NOT_FOUND: ['search', 'mute'],
  CONFLICT: ['alert', 'warn'],
  VALIDATION: ['alert', 'warn'],
  INVALID_CARD: ['xCircle', 'bad'],
  INVALID_PHONE: ['phone', 'bad'],
  CONFLICTING_PHONE: ['phone', 'bad'],
  INACTIVE_PLAN: ['ban', 'warn'],
  INACTIVE_BRANCH: ['ban', 'warn'],
  INACTIVE_CASHIER: ['ban', 'warn'],
  ALREADY_REDEEMED_TODAY: ['checkCircle', 'info'],
  SUBSCRIPTION_EXPIRED: ['calendar', 'warn'],
  SUBSCRIPTION_SUSPENDED: ['pause', 'warn'],
  SUBSCRIPTION_TERMINATED: ['stop', 'bad'],
  CARD_BLOCKED: ['lock', 'bad'],
  CARD_REPLACED: ['swap', 'info'],
  NETWORK: ['cloudOff', 'warn'],
  UNKNOWN: ['alert', 'bad'],
  EMPTY: ['inbox', 'mute'],
  EMPTY_FILTERED: ['filter', 'mute'],
  SUCCESS: ['checkCircle', 'ok'],
};

@Component({
  selector: 'sx-state',
  template: `
    <div class="sx-state" [class.is-compact]="compact" [ngClass]="'tone-' + tone" role="status">
      <span class="sx-state-icon"><sx-icon [name]="icon"></sx-icon></span>
      <h3>{{ title }}</h3>
      <p>{{ text }}</p>
      <div class="sx-state-actions">
        <button *ngIf="retryable" type="button" class="btn btn-ghost" (click)="retry.emit()">
          <sx-icon name="renew"></sx-icon>{{ 'common.retry' | t }}
        </button>
        <ng-content></ng-content>
      </div>
    </div>
  `,
})
export class StateViewComponent {
  @Input() code: ApiErrorCode | 'EMPTY' | 'EMPTY_FILTERED' | 'SUCCESS' = 'UNKNOWN';
  /** Message from the Backend; shown first when present. */
  @Input() message = '';
  @Input() compact = false;
  @Input() retryable = false;
  @Output() retry = new EventEmitter<void>();

  constructor(private readonly i18n: I18nService) {}

  get icon(): string {
    return (STATE_ICON[this.code] ?? STATE_ICON['UNKNOWN'])[0];
  }

  get tone(): Tone {
    return (STATE_ICON[this.code] ?? STATE_ICON['UNKNOWN'])[1];
  }

  get title(): string {
    return this.i18n.t(`state.${this.code}.title`);
  }

  get text(): string {
    return this.message || this.i18n.t(`state.${this.code}.msg`);
  }
}

/* ───────────── Modal ───────────── */

@Component({
  selector: 'sx-modal',
  template: `
    <div class="sx-modal-wrap" *ngIf="open" [class.is-drawer]="drawer">
      <div class="sx-backdrop" (click)="dismiss()"></div>
      <section class="sx-modal card" sxSheetDrag [ngClass]="'size-' + size" [class.is-drawer]="drawer" role="dialog" aria-modal="true" [attr.aria-label]="title">
        <span class="sx-grip" aria-hidden="true"></span>
        <header>
          <div class="sx-modal-title">
            <small class="sx-modal-kicker" *ngIf="kicker">{{ kicker }}</small>
            <h2>{{ title }}</h2>
          </div>
          <button type="button" class="btn btn-icon" [attr.aria-label]="'common.close' | t" (click)="dismiss()" [disabled]="busy">
            <sx-icon name="x"></sx-icon>
          </button>
        </header>
        <div class="sx-modal-body"><ng-content></ng-content></div>
        <footer><ng-content select="[sx-footer]"></ng-content></footer>
      </section>
    </div>
  `,
})
export class ModalComponent {
  @Input() open = false;
  @Input() title = '';
  @Input() size: 'md' | 'lg' | 'xl' = 'md';
  @Input() busy = false;
  /** Every dialog is a glass side panel on desktop (phones get the bottom sheet), so all pages behave the same. */
  @Input() drawer = true;
  /** Small line above the title (e.g. what kind of record is open). */
  @Input() kicker = '';
  @Output() closed = new EventEmitter<void>();

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.dismiss();
  }

  dismiss(): void {
    if (this.open && !this.busy) {
      this.closed.emit();
    }
  }
}

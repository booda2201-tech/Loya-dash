import { Component, ElementRef, EventEmitter, HostListener, Input, OnInit, Output, ViewChild } from '@angular/core';
import { SubscriptionsApi } from '../core/api';
import { I18nService } from '../core/i18n.service';
import { SubSessionService } from '../core/session.service';

const RECENT_LIMIT = 6;

/** Card number / phone / QR input shared by Quick Scan, Activate and Renew. */
@Component({
  selector: 'sx-finder',
  template: `
    <form class="sx-finder card" (ngSubmit)="submit()" novalidate>
      <ng-content select="[sx-finder-top]"></ng-content>
      <label class="sx-field">
        <span>{{ label || ('scan.inputLabel' | t) }}</span>
        <div class="sx-finder-row">
          <input #codeInput class="sx-input sx-input-xl is-code" name="q" [(ngModel)]="value" [placeholder]="placeholder || ('scan.inputPlaceholder' | t)" autocomplete="off" inputmode="text" [disabled]="busy" autofocus />
          <button
            *ngIf="recentKey"
            type="button"
            class="btn btn-icon sx-finder-recent"
            [class.is-open]="recentOpen"
            [attr.title]="'scan.recent' | t"
            [attr.aria-label]="'scan.recent' | t"
            [attr.aria-expanded]="recentOpen"
            (click)="toggleRecent($event)"
          >
            <sx-icon name="history"></sx-icon>
          </button>
          <button type="submit" class="btn sx-finder-go" [disabled]="busy">
            <i class="sx-spinner" *ngIf="busy"></i>
            <sx-icon *ngIf="!busy" name="search"></sx-icon>
            {{ busy ? ('common.working' | t) : (submitLabel || ('scan.lookup' | t)) }}
          </button>
          <ul class="sx-finder-recent-pop" *ngIf="recentOpen" role="listbox" [attr.aria-label]="'scan.recent' | t">
            <li *ngFor="let item of recent" role="none">
              <button type="button" role="option" (click)="useRecent(item)"><sx-icon name="history"></sx-icon><code dir="ltr">{{ item }}</code></button>
            </li>
            <li class="sx-finder-recent-empty" *ngIf="!recent.length">{{ 'scan.recentEmpty' | t }}</li>
          </ul>
        </div>
      </label>
      <div class="sx-finder-or" aria-hidden="true"><span>{{ 'scan.or' | t }}</span></div>
      <sx-qr-scanner [disabled]="busy" (scanned)="onScanned($event)"></sx-qr-scanner>
      <div class="sx-samples" *ngIf="samples.length">
        <small class="sx-samples-title">{{ 'scan.samples' | t }}</small>
        <div class="sx-samples-list">
          <button type="button" class="sx-sample" *ngFor="let sample of samples" (click)="pick(sample.value)" [disabled]="busy">
            <span class="sx-sample-label">{{ sample.label | t }}</span>
            <code class="sx-sample-code" dir="ltr">{{ sample.value }}</code>
          </button>
        </div>
      </div>
    </form>
  `,
})
export class FinderComponent implements OnInit {
  @ViewChild('codeInput') private codeInput?: ElementRef<HTMLInputElement>;
  @Input() label = '';
  @Input() placeholder = '';
  @Input() submitLabel = '';
  @Input() busy = false;
  @Input() showSamples = true;
  /** Session storage key for the recent typed lookups; empty hides the recent list. */
  @Input() recentKey = '';
  @Output() search = new EventEmitter<string>();

  value = '';
  samples: { label: string; value: string }[] = [];
  recent: string[] = [];
  recentOpen = false;

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly session: SubSessionService,
    private readonly host: ElementRef<HTMLElement>,
    readonly i18n: I18nService,
  ) {}

  ngOnInit(): void {
    if (this.showSamples && this.session.isPreview) {
      this.api.samples().subscribe((rows) => (this.samples = rows));
    }
    this.recent = this.readRecent();
  }

  submit(): void {
    const query = this.normalize(this.value);
    if (!query) {
      this.codeInput?.nativeElement.focus();
      return;
    }
    if (!this.busy) {
      this.remember(query);
      this.search.emit(query);
    }
  }

  onScanned(raw: string): void {
    // QR payloads are card secrets, so they are sent but never kept in the recent list.
    const query = this.normalize(raw);
    this.value = raw;
    if (query && !this.busy) {
      this.search.emit(query);
    }
  }

  pick(value: string): void {
    this.value = value;
    this.submit();
  }

  reset(): void {
    this.value = '';
  }

  toggleRecent(event: MouseEvent): void {
    event.stopPropagation();
    this.recent = this.readRecent();
    this.recentOpen = !this.recentOpen;
  }

  /** Only fills the input: the cashier still presses the lookup button. */
  useRecent(item: string): void {
    this.value = item;
    this.recentOpen = false;
  }

  @HostListener('document:click', ['$event'])
  outside(event: MouseEvent): void {
    if (this.recentOpen && !this.host.nativeElement.querySelector('.sx-finder-row')?.contains(event.target as Node)) {
      this.recentOpen = false;
    }
  }

  @HostListener('document:keydown.escape')
  closeRecent(): void {
    this.recentOpen = false;
  }

  private remember(query: string): void {
    if (!this.recentKey) return;
    this.recent = [query, ...this.recent.filter((item) => item !== query)].slice(0, RECENT_LIMIT);
    try {
      sessionStorage.setItem(this.storageKey, JSON.stringify(this.recent));
    } catch {
      // Storage can be unavailable (private mode); the list then lives for this page only.
    }
  }

  private readRecent(): string[] {
    if (!this.recentKey) return [];
    try {
      const parsed: unknown = JSON.parse(sessionStorage.getItem(this.storageKey) || '[]');
      return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string').slice(0, RECENT_LIMIT) : [];
    } catch {
      return [];
    }
  }

  private get storageKey(): string {
    return `loya.recent.${this.recentKey}`;
  }

  private normalize(raw: string): string {
    return raw
      .trim()
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
  }
}

import { Component, EventEmitter, Input, OnInit, Output } from '@angular/core';
import { SubscriptionsApi } from '../core/api';
import { I18nService } from '../core/i18n.service';
import { SubSessionService } from '../core/session.service';

/** Card number / phone / QR input shared by Quick Scan, Activate and Renew. */
@Component({
  selector: 'sx-finder',
  template: `
    <form class="sx-finder card" (ngSubmit)="submit()" novalidate>
      <label class="sx-field">
        <span>{{ label || ('scan.inputLabel' | t) }}</span>
        <div class="sx-finder-row">
          <input class="sx-input sx-input-xl is-code" name="q" [(ngModel)]="value" [placeholder]="placeholder || ('scan.inputPlaceholder' | t)" autocomplete="off" inputmode="text" [disabled]="busy" autofocus />
          <button type="submit" class="btn" [disabled]="busy || !value.trim()">
            <i class="sx-spinner" *ngIf="busy"></i>
            <sx-icon *ngIf="!busy" name="search"></sx-icon>
            {{ busy ? ('common.working' | t) : (submitLabel || ('scan.lookup' | t)) }}
          </button>
        </div>
      </label>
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
  @Input() label = '';
  @Input() placeholder = '';
  @Input() submitLabel = '';
  @Input() busy = false;
  @Input() showSamples = true;
  @Output() search = new EventEmitter<string>();

  value = '';
  samples: { label: string; value: string }[] = [];

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly session: SubSessionService,
    readonly i18n: I18nService,
  ) {}

  ngOnInit(): void {
    if (this.showSamples && this.session.isPreview) {
      this.api.samples().subscribe((rows) => (this.samples = rows));
    }
  }

  submit(): void {
    const query = this.normalize(this.value);
    if (query && !this.busy) {
      this.search.emit(query);
    }
  }

  onScanned(raw: string): void {
    this.value = raw;
    this.submit();
  }

  pick(value: string): void {
    this.value = value;
    this.submit();
  }

  reset(): void {
    this.value = '';
  }

  private normalize(raw: string): string {
    return raw
      .trim()
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
  }
}

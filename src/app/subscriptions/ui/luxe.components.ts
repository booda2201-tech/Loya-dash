import { Component, EventEmitter, HostListener, Injectable, Input, Output } from '@angular/core';
import { I18nService } from '../core/i18n.service';
import { PickOption } from '../../shared/pick/pick.component';

const HUES = [330, 262, 199, 160, 38, 12, 222, 295];

/** Leading avatar (initials or icon) with a main line and a muted second line, so wide rows fit without horizontal scroll. */
@Component({
  selector: 'sx-ident',
  template: `
    <span class="sx-ident">
      <span class="sx-ava" [style.--hue]="hue" aria-hidden="true">
        <sx-icon *ngIf="icon; else letters" [name]="icon"></sx-icon>
        <ng-template #letters>{{ initials }}</ng-template>
      </span>
      <span class="sx-ident-text">
        <b [attr.title]="name">{{ name || '—' }}</b>
        <small *ngIf="sub" [attr.title]="sub">{{ sub }}</small>
      </span>
    </span>
  `,
})
export class IdentCellComponent {
  @Input() name = '';
  @Input() sub = '';
  @Input() icon = '';
  /** Keeps the avatar colour stable for one entity even when its name changes. */
  @Input() seed = '';

  get hue(): number {
    const key = this.seed || this.name || '';
    let hash = 0;
    for (let i = 0; i < key.length; i++) {
      hash = (hash * 31 + key.charCodeAt(i)) | 0;
    }
    return HUES[Math.abs(hash) % HUES.length];
  }

  get initials(): string {
    const words = (this.name || '').trim().split(/\s+/).filter(Boolean);
    return ((words[0]?.[0] ?? '') + (words[1]?.[0] ?? '')).toUpperCase() || '•';
  }
}

/** Rounded quick-filter pills; the active one is solid and carries the result count. */
@Component({
  selector: 'sx-filter-pills',
  template: `
    <div class="sx-fpills" sxSlide role="radiogroup" [attr.aria-label]="label">
      <button
        *ngFor="let option of options"
        type="button"
        role="radio"
        class="sx-fpill"
        [class.is-on]="option.value === value"
        [attr.aria-checked]="option.value === value"
        (click)="pick(option.value)"
      >
        <span>{{ option.label }}</span>
        <em *ngIf="option.value === value && count !== ''">{{ count }}</em>
      </button>
    </div>
  `,
})
export class FilterPillsComponent {
  @Input() options: PickOption[] = [];
  @Input() value: string | null | undefined = '';
  @Input() count: string | number = '';
  @Input() label = '';
  @Output() valueChange = new EventEmitter<string>();

  pick(value: string): void {
    if (value !== this.value) {
      this.valueChange.emit(value);
    }
  }
}

export interface ToggleCol {
  key: string;
  label: string;
}

/** "Columns" pill: shows or hides secondary columns of a table. */
@Component({
  selector: 'sx-col-toggle',
  template: `
    <div class="sx-coltog" [class.is-open]="open">
      <button type="button" class="sx-coltog-btn" [attr.aria-expanded]="open" (click)="toggle($event)">
        <sx-icon name="sliders"></sx-icon>
        <span>{{ 'table.columns' | t }}</span>
        <em *ngIf="hidden.length">{{ cols.length - hidden.length }}/{{ cols.length }}</em>
      </button>
      <div class="sx-coltog-pop" *ngIf="open" (click)="$event.stopPropagation()">
        <label *ngFor="let col of cols" class="sx-coltog-item">
          <input type="checkbox" [checked]="!hidden.includes(col.key)" (change)="flip(col.key)" />
          <span>{{ col.label }}</span>
        </label>
      </div>
    </div>
  `,
})
export class ColumnToggleComponent {
  @Input() cols: ToggleCol[] = [];
  @Input() hidden: string[] = [];
  @Output() hiddenChange = new EventEmitter<string[]>();
  open = false;

  toggle(event: MouseEvent): void {
    event.stopPropagation();
    this.open = !this.open;
  }

  flip(key: string): void {
    const next = this.hidden.includes(key) ? this.hidden.filter((item) => item !== key) : [...this.hidden, key];
    this.hiddenChange.emit(next);
  }

  @HostListener('document:click')
  @HostListener('document:keydown.escape')
  close(): void {
    this.open = false;
  }
}

export type ViewStyle = 'cards' | 'bold' | 'rows' | 'tiles';

/** Remembers which card layout the user picked; shared by every gallery list (cashiers, branches, merchants). */
@Injectable({ providedIn: 'root' })
export class ViewStyleService {
  private static readonly KEY = 'sx-view-style';
  value: ViewStyle = 'bold';

  constructor() {
    try {
      const saved = localStorage.getItem(ViewStyleService.KEY);
      if (saved === 'cards' || saved === 'bold' || saved === 'rows' || saved === 'tiles') this.value = saved;
    } catch {
      /* storage unavailable: default layout */
    }
  }

  set(value: ViewStyle): void {
    this.value = value;
    try {
      localStorage.setItem(ViewStyleService.KEY, value);
    } catch {
      /* the choice lasts for this view only */
    }
  }
}

/** Segmented switch between the card layouts of a gallery list. */
@Component({
  selector: 'sx-view-style',
  template: `
    <div class="sx-viewsw" role="group" [attr.aria-label]="rtl ? 'شكل العرض' : 'Layout'">
      <button type="button" *ngFor="let o of options" [class.on]="svc.value === o.id" [attr.aria-pressed]="svc.value === o.id" (click)="svc.set(o.id)">
        <span class="sx-viewsw-ico" [attr.data-ico]="o.id" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
        <span>{{ rtl ? o.ar : o.en }}</span>
      </button>
    </div>
  `,
})
export class ViewStyleSwitchComponent {
  readonly options: { id: ViewStyle; ar: string; en: string }[] = [
    { id: 'bold', ar: 'ملوّن', en: 'Bold' },
    { id: 'cards', ar: 'كروت', en: 'Cards' },
    { id: 'rows', ar: 'صفوف', en: 'Rows' },
    { id: 'tiles', ar: 'مدمج', en: 'Tiles' },
  ];

  constructor(readonly svc: ViewStyleService, private readonly i18n: I18nService) {}

  get rtl(): boolean {
    return this.i18n.isRtl;
  }
}

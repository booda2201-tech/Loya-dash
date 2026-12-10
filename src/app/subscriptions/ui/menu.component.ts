import { Component, ElementRef, EventEmitter, HostListener, Input, Output } from '@angular/core';
import { I18nService } from '../core/i18n.service';

export interface MenuAction {
  id: string;
  label: string;
  icon: string;
  tone?: 'warn' | 'danger' | 'ok';
}

/** Labeled overflow menu. The panel is fixed-positioned so scrolling tables never clip it. */
@Component({
  selector: 'sx-menu',
  template: `
    <div class="sx-menu">
      <button type="button" class="btn btn-ghost sx-menu-trigger" [class.is-open]="open" [attr.aria-label]="'common.actions' | t" aria-haspopup="menu" [attr.aria-expanded]="open" (click)="toggle($event)" [disabled]="!actions.length">
        <span>{{ 'common.actions' | t }}</span>
        <sx-icon name="chevronDown"></sx-icon>
      </button>
      <!-- Dims the page behind the menu when it is shown as a bottom sheet on phones (hidden on larger screens). -->
      <div *ngIf="open" class="sx-menu-backdrop" (click)="dismiss($event)"></div>
      <ul *ngIf="open" class="sx-menu-pop" role="menu" [style.top.px]="top" [style.left.px]="left">
        <li *ngFor="let action of actions" role="none">
          <button type="button" role="menuitem" [ngClass]="action.tone ? 'tone-' + action.tone : ''" (click)="choose($event, action)">
            <sx-icon [name]="action.icon"></sx-icon>{{ action.label | t }}
          </button>
        </li>
      </ul>
    </div>
  `,
})
export class ActionMenuComponent {
  @Input() actions: MenuAction[] = [];
  @Output() pick = new EventEmitter<MenuAction>();

  open = false;
  top = 0;
  left = 0;

  constructor(
    private readonly host: ElementRef<HTMLElement>,
    private readonly i18n: I18nService,
  ) {}

  toggle(event: MouseEvent): void {
    event.stopPropagation();
    if (this.open) {
      this.open = false;
      return;
    }
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const width = 248;
    const left = this.i18n.isRtl ? rect.left : rect.right - width;
    this.left = Math.max(8, Math.min(window.innerWidth - width - 8, left));
    const height = this.actions.length * 44 + 16;
    this.top = rect.bottom + height > window.innerHeight ? Math.max(8, rect.top - height - 4) : rect.bottom + 4;
    this.open = true;
  }

  dismiss(event: MouseEvent): void {
    event.stopPropagation();
    this.open = false;
  }

  choose(event: MouseEvent, action: MenuAction): void {
    event.stopPropagation();
    this.open = false;
    this.pick.emit(action);
  }

  @HostListener('document:click', ['$event'])
  outside(event: MouseEvent): void {
    if (this.open && !this.host.nativeElement.contains(event.target as Node)) {
      this.open = false;
    }
  }

  @HostListener('document:keydown.escape')
  @HostListener('window:scroll')
  @HostListener('window:resize')
  close(): void {
    this.open = false;
  }
}

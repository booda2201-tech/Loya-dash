import { Component, ElementRef, EmbeddedViewRef, EventEmitter, HostListener, Input, OnDestroy, Output, TemplateRef, ViewChild, ViewContainerRef } from '@angular/core';
import { I18nService } from '../core/i18n.service';

export interface MenuAction {
  id: string;
  label: string;
  icon: string;
  tone?: 'warn' | 'danger' | 'ok';
}

/**
 * Overflow menu (⋯). The panel is rendered on <body> and fixed-positioned: table rows animate, lift and blur,
 * and any of those would otherwise become the panel's containing block or clip it. Only one menu is open at a time.
 */
@Component({
  selector: 'sx-menu',
  template: `
    <div class="sx-menu">
      <button
        type="button"
        class="btn sx-menu-trigger"
        [ngClass]="labeled ? 'btn-ghost' : 'btn-icon is-kebab'"
        [class.is-open]="open"
        [attr.aria-label]="'common.actions' | t"
        [attr.title]="labeled ? null : ('common.actions' | t)"
        aria-haspopup="menu"
        [attr.aria-expanded]="open"
        (click)="toggle($event)"
        [disabled]="!actions.length"
      >
        <ng-container *ngIf="labeled; else kebab">
          <span>{{ 'common.actions' | t }}</span>
          <sx-icon name="chevronDown"></sx-icon>
        </ng-container>
        <ng-template #kebab><sx-icon name="more"></sx-icon></ng-template>
      </button>
      <ng-template #panel>
        <!-- Dims the page behind the menu when it is shown as a bottom sheet on phones (hidden on larger screens). -->
        <div class="sx-menu-backdrop" (click)="dismiss($event)"></div>
        <ul class="sx-menu-pop" role="menu" [style.top.px]="top" [style.left.px]="left" (click)="$event.stopPropagation()">
          <li *ngFor="let action of actions; trackBy: trackAction" role="none">
            <button type="button" role="menuitem" [ngClass]="action.tone ? 'tone-' + action.tone : ''" (click)="choose($event, action)">
              <sx-icon [name]="action.icon"></sx-icon>{{ action.label | t }}
            </button>
          </li>
        </ul>
      </ng-template>
    </div>
  `,
})
export class ActionMenuComponent implements OnDestroy {
  private static current: ActionMenuComponent | null = null;

  @Input() actions: MenuAction[] = [];
  /** "Actions ⌄" pill instead of the ⋯ icon (used on the phone record cards). */
  @Input() labeled = false;
  @Output() pick = new EventEmitter<MenuAction>();

  trackAction(_: number, action: MenuAction): string {
    return action.id;
  }

  @ViewChild('panel', { static: true }) panel!: TemplateRef<unknown>;

  top = 0;
  left = 0;
  private view: EmbeddedViewRef<unknown> | null = null;
  private openedAt = 0;

  constructor(
    private readonly host: ElementRef<HTMLElement>,
    private readonly i18n: I18nService,
    private readonly vcr: ViewContainerRef,
  ) {}

  get open(): boolean {
    return this.view !== null;
  }

  set open(value: boolean) {
    if (value === this.open) return;
    if (value) {
      if (ActionMenuComponent.current && ActionMenuComponent.current !== this) {
        ActionMenuComponent.current.open = false;
      }
      ActionMenuComponent.current = this;
      const view = this.vcr.createEmbeddedView(this.panel);
      view.rootNodes.forEach((node: Node) => document.body.appendChild(node));
      view.detectChanges();
      this.view = view;
      this.openedAt = Date.now();
    } else {
      this.view?.destroy();
      this.view = null;
      if (ActionMenuComponent.current === this) ActionMenuComponent.current = null;
    }
  }

  ngOnDestroy(): void {
    this.open = false;
  }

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
  close(): void {
    this.open = false;
  }

  /** Scrolling or resizing moves the trigger away from a fixed panel, so close it (ignoring the scroll that brought the trigger into view). */
  @HostListener('window:scroll')
  @HostListener('window:resize')
  drift(): void {
    if (this.open && Date.now() - this.openedAt > 350) this.open = false;
  }
}


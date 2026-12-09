import { Directive, Input, TemplateRef, ViewContainerRef } from '@angular/core';
import { Permission } from './permissions';
import { SubSessionService } from './session.service';

/** `*appCan="'plans.manage'"` renders the element only when the current role holds one of the permissions. */
@Directive({ selector: '[appCan]' })
export class CanDirective {
  private shown = false;
  private needed: Permission[] = [];

  constructor(
    private readonly template: TemplateRef<unknown>,
    private readonly container: ViewContainerRef,
    private readonly session: SubSessionService,
  ) {}

  @Input() set appCan(value: Permission | Permission[]) {
    this.needed = Array.isArray(value) ? value : [value];
    this.render();
  }

  private render(): void {
    const allowed = this.session.can(...this.needed);
    if (allowed && !this.shown) {
      this.container.createEmbeddedView(this.template);
      this.shown = true;
    } else if (!allowed && this.shown) {
      this.container.clear();
      this.shown = false;
    }
  }
}

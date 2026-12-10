import { Component } from '@angular/core';
import { ConfirmState, DialogService, SecretState } from '../core/dialog.service';
import { ToastService } from '../core/toast.service';

/** Renders the global confirmation dialog, the one-time secret dialog and the toasts. Mounted once in the shell. */
@Component({
  selector: 'sx-overlays',
  template: `
    <ng-container *ngIf="dialog.state as state">
      <div class="sx-modal-wrap" [attr.dir]="null">
        <div class="sx-backdrop" (click)="dialog.cancel()"></div>

        <!-- Confirmation with optional reason / fields -->
        <form *ngIf="asConfirm(state) as c" class="sx-modal card size-md" sxSheetDrag role="alertdialog" aria-modal="true" (ngSubmit)="dialog.submit()" #form="ngForm" novalidate>
          <span class="sx-grip" aria-hidden="true"></span>
          <header>
            <span class="sx-dialog-icon" [ngClass]="'tone-' + (c.options.tone || 'default')"><sx-icon [name]="c.options.tone === 'danger' ? 'alert' : c.options.tone === 'warn' ? 'alert' : 'info'"></sx-icon></span>
            <h2>{{ c.options.title }}</h2>
          </header>
          <div class="sx-modal-body">
            <p class="sx-dialog-msg" *ngIf="c.options.message">{{ c.options.message }}</p>

            <div class="sx-banner tone-bad" *ngIf="c.options.irreversible" role="alert">
              <sx-icon name="alert"></sx-icon>
              <span>{{ 'dialog.irreversible' | t }}</span>
            </div>

            <dl class="sx-kv" *ngIf="c.options.details?.length">
              <div *ngFor="let row of c.options.details"><dt>{{ row.label }}</dt><dd>{{ row.value }}</dd></div>
            </dl>

            <div class="sx-field" *ngFor="let field of c.options.fields">
              <label [attr.for]="'f-' + field.key">{{ field.label }}<b *ngIf="field.required"> *</b></label>
              <app-pick *ngIf="field.type === 'pick'" [options]="field.options || []" [(ngModel)]="c.values[field.key]" [ngModelOptions]="{ standalone: true }" [placeholder]="'common.choose' | t"></app-pick>
              <input *ngIf="field.type === 'text'" class="sx-input" [class.is-code]="field.code" [id]="'f-' + field.key" [(ngModel)]="c.values[field.key]" [ngModelOptions]="{ standalone: true }" [placeholder]="field.placeholder || ''" [disabled]="c.busy" autocomplete="off" />
              <textarea *ngIf="field.type === 'textarea'" class="sx-input" rows="3" [id]="'f-' + field.key" [(ngModel)]="c.values[field.key]" [ngModelOptions]="{ standalone: true }" [disabled]="c.busy"></textarea>
              <small class="sx-error" *ngIf="c.fieldErrors[field.key]">{{ c.fieldErrors[field.key] }}</small>
            </div>

            <div class="sx-field" *ngIf="c.options.reason && c.options.reason !== 'none'">
              <label for="f-reason">
                {{ c.options.reasonLabel || ('dialog.reason' | t) }}
                <b *ngIf="c.options.reason === 'required'"> *</b>
                <span class="sx-optional" *ngIf="c.options.reason === 'optional'">({{ 'common.optional' | t }})</span>
              </label>
              <textarea class="sx-input" id="f-reason" rows="3" [(ngModel)]="c.values['reason']" [ngModelOptions]="{ standalone: true }" [disabled]="c.busy" [placeholder]="'dialog.reasonHint' | t"></textarea>
              <small class="sx-error" *ngIf="c.reasonError">{{ c.reasonError }}</small>
            </div>

            <div class="sx-banner tone-bad" *ngIf="c.error" role="alert">
              <sx-icon name="xCircle"></sx-icon>
              <span>{{ c.error }}</span>
            </div>
          </div>
          <footer>
            <button type="button" class="btn btn-ghost" (click)="dialog.cancel()" [disabled]="c.busy">{{ 'common.cancel' | t }}</button>
            <button type="submit" class="btn" [class.is-danger]="c.options.tone === 'danger'" [disabled]="c.busy">
              <i class="sx-spinner" *ngIf="c.busy"></i>
              {{ c.busy ? ('common.working' | t) : (c.options.confirmLabel || ('common.confirm' | t)) }}
            </button>
          </footer>
        </form>

        <!-- One-time secret (temporary password) -->
        <section *ngIf="asSecret(state) as s" class="sx-modal card size-md" sxSheetDrag role="alertdialog" aria-modal="true">
          <span class="sx-grip" aria-hidden="true"></span>
          <header>
            <span class="sx-dialog-icon tone-warn"><sx-icon name="key"></sx-icon></span>
            <h2>{{ s.title }}</h2>
          </header>
          <div class="sx-modal-body">
            <p class="sx-dialog-msg">{{ s.message }}</p>
            <div class="sx-secret">
              <small>{{ s.label }}</small>
              <code>{{ s.secret }}</code>
              <button type="button" class="btn btn-ghost" (click)="copy(s)">
                <sx-icon [name]="s.copied ? 'check' : 'copy'"></sx-icon>{{ (s.copied ? 'common.copied' : 'common.copy') | t }}
              </button>
            </div>
            <div class="sx-banner tone-warn"><sx-icon name="alert"></sx-icon><span>{{ 'secret.once' | t }}</span></div>
          </div>
          <footer>
            <button type="button" class="btn" (click)="dialog.cancel()">{{ 'secret.done' | t }}</button>
          </footer>
        </section>
      </div>
    </ng-container>

    <div class="sx-toasts" aria-live="polite">
      <div *ngFor="let toast of toasts.toasts" class="sx-toast" [ngClass]="'tone-' + toast.tone" role="status">
        <sx-icon [name]="toast.tone === 'success' ? 'checkCircle' : toast.tone === 'error' ? 'xCircle' : toast.tone === 'warn' ? 'alert' : 'info'"></sx-icon>
        <span>{{ toast.text }}</span>
        <button type="button" (click)="toasts.dismiss(toast.id)" [attr.aria-label]="'common.close' | t"><sx-icon name="x"></sx-icon></button>
      </div>
    </div>
  `,
})
export class OverlaysComponent {
  constructor(
    readonly dialog: DialogService,
    readonly toasts: ToastService,
  ) {}

  asConfirm(state: ConfirmState | SecretState): ConfirmState | null {
    return state.kind === 'confirm' ? state : null;
  }

  asSecret(state: ConfirmState | SecretState): SecretState | null {
    return state.kind === 'secret' ? state : null;
  }

  async copy(state: SecretState): Promise<void> {
    try {
      await navigator.clipboard.writeText(state.secret);
      state.copied = true;
    } catch {
      state.copied = false;
    }
  }
}

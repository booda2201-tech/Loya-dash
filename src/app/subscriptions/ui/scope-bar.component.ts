import { Component, DestroyRef, Input, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { PickOption } from '../../shared/pick/pick.component';
import { I18nService } from '../core/i18n.service';
import { SubLookupsService } from '../core/lookups.service';
import { RangePreset, SubScopeService } from '../core/scope.service';
import { SubSessionService } from '../core/session.service';

/** Branch filter + date-range filter, bound to the global scope so every page stays in sync. */
@Component({
  selector: 'sx-scope',
  template: `
    <div class="sx-scope">
      <div class="sx-field is-inline" *ngIf="branch && showBranch">
        <app-pick [options]="branchOptions" [ngModel]="scope.branchId" (ngModelChange)="scope.setBranch($event)" [placeholder]="'common.branch' | t"></app-pick>
      </div>
      <ng-container *ngIf="dates">
        <div class="sx-field is-inline">
          <app-pick [options]="presets" [ngModel]="scope.preset" (ngModelChange)="onPreset($event)" [placeholder]="'range.title' | t"></app-pick>
        </div>
        <label class="sx-field is-inline sx-date" *ngIf="scope.preset === 'custom'">
          <span>{{ 'range.from' | t }}</span>
          <input type="date" class="sx-input" [ngModel]="scope.from" [max]="scope.to" (ngModelChange)="scope.setRange($event, scope.to)" />
        </label>
        <label class="sx-field is-inline sx-date" *ngIf="scope.preset === 'custom'">
          <span>{{ 'range.to' | t }}</span>
          <input type="date" class="sx-input" [ngModel]="scope.to" [min]="scope.from" (ngModelChange)="scope.setRange(scope.from, $event)" />
        </label>
        <span class="sx-range-text" *ngIf="scope.preset !== 'custom'">{{ i18n.date(scope.from) }} — {{ i18n.date(scope.to) }}</span>
      </ng-container>
      <ng-content></ng-content>
    </div>
  `,
})
export class ScopeBarComponent implements OnInit {
  @Input() branch = true;
  @Input() dates = true;

  branchOptions: PickOption[] = [];
  presets: PickOption[] = [];

  constructor(
    readonly scope: SubScopeService,
    readonly i18n: I18nService,
    private readonly session: SubSessionService,
    private readonly lookups: SubLookupsService,
    private readonly destroyRef: DestroyRef,
  ) {}

  ngOnInit(): void {
    this.build();
    this.scope.changes$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.build());
  }

  /** Cashiers pick an assigned branch in the shell. Merchants may narrow their own branches, and the overview still works on all of them. */
  get showBranch(): boolean {
    return !this.scope.merchantLocked || this.session.isMerchant;
  }

  onPreset(value: string): void {
    this.scope.setPreset(value as RangePreset);
  }

  private build(): void {
    this.branchOptions = this.lookups.branchOptions(this.scope.merchantId, true);
    const keys: RangePreset[] = ['today', '7d', '30d', 'month', 'custom'];
    this.presets = keys.map((key) => ({ value: key, label: this.i18n.t(`range.${key}`) }));
  }
}

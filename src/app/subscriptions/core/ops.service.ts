import { Injectable } from '@angular/core';
import { Observable, firstValueFrom, throwError } from 'rxjs';
import { catchError, map, tap } from 'rxjs/operators';
import { ApiError, SubscriptionsApi } from './api';
import { attemptKey, clearAttempt, isUnresolvedFailure, markUnresolved, unresolvedConflict } from './attempt-key';
import { ConfirmOptions, DialogField, DialogService } from './dialog.service';
import { I18nService } from './i18n.service';
import { SubLookupsService } from './lookups.service';
import { benefitValue, remainingText } from './benefits';
import { AssignmentMode, OpResult, Payment, PeriodBenefit, Plan, RedeemResult, Redemption } from './models';
import { SubScopeService } from './scope.service';
import { ToastService } from './toast.service';

export interface OpTarget {
  id: string;
  cardNumber?: string;
  customerName?: string;
}

/**
 * Administrative and operational actions shared by every page (cards, subscriptions, scan, payments...).
 * Each one asks for confirmation (and a reason where the rules require it), keeps the dialog locked while
 * the request runs, and only reports success after the Backend answered.
 */
@Injectable()
export class SubOpsService {
  constructor(
    private readonly api: SubscriptionsApi,
    private readonly dialog: DialogService,
    private readonly toast: ToastService,
    private readonly i18n: I18nService,
    private readonly scope: SubScopeService,
    private readonly lookups: SubLookupsService,
  ) {}

  suspend(target: OpTarget): Promise<boolean> {
    return this.reasoned(target, {
      title: 'ops.suspend.title',
      message: 'ops.suspend.msg',
      tone: 'warn',
      confirm: 'ops.suspend.confirm',
      done: 'toast.suspended',
      call: (reason) => this.api.suspend(target.id, reason),
    });
  }

  resume(target: OpTarget): Promise<boolean> {
    return this.reasoned(target, {
      title: 'ops.resume.title',
      message: 'ops.resume.msg',
      confirm: 'ops.resume.confirm',
      done: 'toast.resumed',
      reason: 'optional',
      call: (reason) => this.api.resume(target.id, reason),
    });
  }

  terminate(target: OpTarget): Promise<boolean> {
    return this.reasoned(target, {
      title: 'ops.terminate.title',
      message: 'ops.terminate.msg',
      tone: 'danger',
      irreversible: true,
      confirm: 'ops.terminate.confirm',
      done: 'toast.terminated',
      call: (reason) => this.api.terminate(target.id, reason),
    });
  }

  blockCardOnly(target: OpTarget): Promise<boolean> {
    return this.reasoned(target, {
      title: 'ops.blockOnly.title',
      message: 'ops.blockOnly.msg',
      tone: 'warn',
      confirm: 'ops.blockOnly.confirm',
      done: 'toast.cardBlocked',
      call: (reason) => this.api.blockCardOnly(target.id, reason),
    });
  }

  blockAndSuspend(target: OpTarget): Promise<boolean> {
    return this.reasoned(target, {
      title: 'ops.blockSuspend.title',
      message: 'ops.blockSuspend.msg',
      tone: 'danger',
      confirm: 'ops.blockSuspend.confirm',
      done: 'toast.blockedSuspended',
      call: (reason) => this.api.blockCardAndSuspend(target.id, reason),
    });
  }

  /** Card-level block, for cards without a subscription context (Cards page). */
  blockCard(target: OpTarget): Promise<boolean> {
    return this.reasoned(target, {
      title: 'ops.blockCard.title',
      message: 'ops.blockCard.msg',
      tone: 'warn',
      confirm: 'ops.blockCard.confirm',
      done: 'toast.cardBlocked',
      call: (reason) => this.api.blockCard(target.id, reason),
    });
  }

  unblockCard(target: OpTarget): Promise<boolean> {
    return this.reasoned(target, {
      title: 'ops.unblock.title',
      message: 'ops.unblock.msg',
      confirm: 'ops.unblock.confirm',
      done: 'toast.cardUnblocked',
      call: (reason) => this.api.unblockCard(target.id, reason),
    });
  }

  replaceCard(subscriptionId: string, cardNumber: string): Promise<boolean> {
    const fields: DialogField[] = [
      {
        key: 'newCard',
        label: this.i18n.t('ops.replace.newCard'),
        type: 'text',
        required: true,
        code: true,
        placeholder: 'LY-000000',
        pattern: /^[A-Za-z0-9-]{4,24}$/,
      },
    ];
    return this.confirmOp(
      {
        title: this.i18n.t('ops.replace.title'),
        message: this.i18n.t('ops.replace.msg'),
        details: [{ label: this.i18n.t('common.card'), value: cardNumber }],
        tone: 'warn',
        reason: 'required',
        fields,
        confirmLabel: this.i18n.t('ops.replace.confirm'),
        run: (values) => this.wrap(this.api.replaceCard(subscriptionId, values['newCard'].toUpperCase(), values['reason'])),
      },
      'toast.cardReplaced',
    );
  }

  /**
   * Registers one benefit picked by the cashier, only after confirmation. Uses the period benefit id
   * returned by the scan. One idempotency key per intended operation: created before the dialog opens and
   * reused when the same request is retried after a failure.
   */
  async redeemBenefit(target: {
    code: string;
    merchantId: string;
    benefit: PeriodBenefit;
    branchId?: string;
    customerName?: string;
    cardNumber?: string;
  }): Promise<RedeemResult | null> {
    const fixedBranch =
      target.branchId && target.branchId !== 'all'
        ? target.branchId
        : this.scope.merchantLocked && this.scope.branchId !== 'all'
          ? this.scope.branchId
          : null;
    const fields: DialogField[] = fixedBranch
      ? []
      : [
          {
            key: 'branch',
            label: this.i18n.t('common.branch'),
            type: 'pick',
            required: true,
            options: this.lookups.branchOptions(target.merchantId, false),
          },
        ];
    const benefit = target.benefit;
    const details = [
      target.customerName ? { label: this.i18n.t('common.customer'), value: target.customerName } : null,
      { label: this.i18n.t('common.card'), value: target.cardNumber || target.code },
      { label: this.i18n.t('benefit.one'), value: this.i18n.loc(benefit.name) },
      { label: this.i18n.t('benefit.value'), value: benefitValue(this.i18n, benefit) },
      { label: this.i18n.t('benefit.remaining'), value: remainingText(this.i18n, benefit) },
    ].filter((row): row is { label: string; value: string } => !!row);
    const benefitKey = benefit.offerId ? `offer:${benefit.offerId}:${benefit.offerVersionId}` : `benefit:${benefit.periodBenefitId}`;
    const result = await this.dialog.confirm<RedeemResult>({
      title: this.i18n.t('ops.redeem.title'),
      message: this.i18n.t('ops.redeem.msg'),
      details,
      reason: 'none',
      fields,
      confirmLabel: this.i18n.t('ops.redeem.confirm'),
      run: (values) => {
        const branchId = fixedBranch ?? values['branch'];
        const liveIdentity = `redeem:${target.cardNumber || target.code}:${benefitKey}:${branchId}`;
        if (unresolvedConflict(`redeem:${target.cardNumber || target.code}:${benefitKey}:`, liveIdentity)) {
          return throwError(() => new ApiError('CONFLICT', this.i18n.t('ops.unresolvedConflict'), 409));
        }
        const key = attemptKey(liveIdentity);
        return this.api
          .redeem({
            code: target.code,
            periodBenefitId: benefit.periodBenefitId,
            offerId: benefit.offerId,
            offerVersionId: benefit.offerVersionId,
            sourceType: benefit.sourceType,
            branchId,
            idempotencyKey: key,
          })
          .pipe(
            tap(() => clearAttempt(liveIdentity)),
            catchError((error: unknown) => {
              if (isUnresolvedFailure(error)) {
                markUnresolved(liveIdentity);
              }
              return throwError(() => error);
            }),
          );
      },
    });
    if (!result) {
      return null;
    }
    this.toast.success(result.message || this.i18n.t(result.replayed ? 'toast.redeemReplayed' : 'toast.redeemed'));
    return result;
  }

  cancelRedemption(redemption: Redemption): Promise<boolean> {
    return this.confirmOp(
      {
        title: this.i18n.t('ops.cancelRedemption.title'),
        message: this.i18n.t('ops.cancelRedemption.msg'),
        details: [
          { label: this.i18n.t('common.customer'), value: redemption.customerName },
          { label: this.i18n.t('common.card'), value: redemption.cardNumber },
        ],
        tone: 'danger',
        reason: 'required',
        confirmLabel: this.i18n.t('ops.cancelRedemption.confirm'),
        run: (values) => this.wrap(this.api.cancelRedemption(redemption.id, values['reason'])),
      },
      'toast.redemptionCancelled',
    );
  }

  async confirmPayment(payment: Payment): Promise<boolean> {
    const branchId = this.scope.branchId !== 'all' ? this.scope.branchId : '';
    if (!branchId) {
      this.toast.error(this.i18n.t('cashier.branchRequired'));
      return false;
    }
    const mode = await this.assignmentModeOf(payment);
    if (!mode) {
      this.toast.error(this.i18n.t('pending.assignmentUnknown'));
      return false;
    }
    const fields: DialogField[] = [];
    if (mode === 'both') {
      fields.push({
        key: 'assignment',
        label: this.i18n.t('activate.allocation'),
        type: 'pick',
        required: true,
        value: '',
        options: [
          { value: 'Physical', label: this.i18n.t('activate.physical') },
          { value: 'Digital', label: this.i18n.t('activate.digital') },
        ],
      });
    }
    if (mode !== 'digitalOnly') {
      fields.push({
        key: 'cardCode',
        label: this.i18n.t('activate.cardLabel'),
        type: 'text',
        code: true,
        required: mode === 'physicalOnly',
        placeholder: this.i18n.t('activate.physicalHint'),
      });
    }
    return this.confirmOp(
      {
        title: this.i18n.t('ops.confirmPayment.title'),
        message: this.i18n.t('ops.confirmPayment.msg'),
        details: [
          { label: this.i18n.t('common.reference'), value: payment.reference },
          { label: this.i18n.t('common.customer'), value: payment.customerName },
          { label: this.i18n.t('common.plan'), value: this.i18n.loc(payment.plan) },
          { label: this.i18n.t('common.amount'), value: this.i18n.money(payment.amount) },
          { label: this.i18n.t('plans.assignment'), value: this.i18n.t('plans.mode.' + mode) },
        ],
        reason: 'none',
        fields,
        confirmLabel: this.i18n.t('ops.confirmPayment.confirm'),
        run: (values) => {
          const assignment = mode === 'physicalOnly' || values['assignment'] === 'Physical' ? 'Physical' : mode === 'digitalOnly' || values['assignment'] === 'Digital' ? 'Digital' : '';
          if (assignment !== 'Physical' && assignment !== 'Digital') {
            return throwError(() => new ApiError('VALIDATION', this.i18n.t('activate.allocation'), 400));
          }
          const cardCode = assignment === 'Physical' ? values['cardCode'] ?? '' : '';
          if (assignment === 'Physical' && !cardCode) {
            return throwError(() => new ApiError('VALIDATION', this.i18n.t('validation.required'), 400));
          }
          const identity = `confirm:${payment.id}:${assignment}:${cardCode}`;
          if (unresolvedConflict(`confirm:${payment.id}:`, identity)) {
            return throwError(() => new ApiError('CONFLICT', this.i18n.t('ops.unresolvedConflict'), 409));
          }
          const idempotencyKey = attemptKey(identity);
          return this.wrap(
            this.api.confirmPayment(payment.id, {
              idempotencyKey,
              assignment,
              cardCode: cardCode || undefined,
              branchId,
            }),
          ).pipe(
            tap(() => clearAttempt(identity)),
            catchError((error: unknown) => {
              if (isUnresolvedFailure(error)) {
                markUnresolved(identity);
              }
              return throwError(() => error);
            }),
          );
        },
      },
      'toast.paymentConfirmed',
    );
  }

  private async assignmentModeOf(payment: Payment): Promise<AssignmentMode | null> {
    if (payment.assignmentMode) {
      return payment.assignmentMode;
    }
    let planId = payment.planId ?? '';
    if (!planId) {
      try {
        const detail = await firstValueFrom(this.api.subscription(payment.subscriptionId || payment.id));
        planId = detail.planId || '';
      } catch {
        return null;
      }
    }
    if (!planId) {
      return null;
    }
    try {
      return await firstValueFrom(this.api.planAssignmentMode(planId));
    } catch {
      return null;
    }
  }

  cancelPending(payment: Payment): Promise<boolean> {
    return this.confirmOp(
      {
        title: this.i18n.t('ops.cancelPending.title'),
        message: this.i18n.t('ops.cancelPending.msg'),
        details: [
          { label: this.i18n.t('common.customer'), value: payment.customerName },
          { label: this.i18n.t('common.plan'), value: this.i18n.loc(payment.plan) },
        ],
        tone: 'danger',
        irreversible: true,
        reason: 'required',
        confirmLabel: this.i18n.t('ops.cancelPending.confirm'),
        run: (values) => this.wrap(this.api.cancelPending(payment.id, values['reason'])),
      },
      'toast.requestCancelled',
    );
  }

  setPlanActive(plan: Plan, active: boolean): Promise<boolean> {
    return this.confirmOp(
      {
        title: this.i18n.t(active ? 'ops.activatePlan.title' : 'ops.deactivatePlan.title'),
        message: this.i18n.t(active ? 'ops.activatePlan.msg' : 'ops.deactivatePlan.msg'),
        details: [{ label: this.i18n.t('common.plan'), value: this.i18n.loc(plan.name) }],
        tone: active ? 'default' : 'warn',
        reason: 'none',
        confirmLabel: this.i18n.t(active ? 'ops.activatePlan.confirm' : 'ops.deactivatePlan.confirm'),
        run: () => this.wrap(this.api.setPlanActive(plan.id, active)),
      },
      active ? 'toast.planActivated' : 'toast.planDeactivated',
    );
  }

  setCashierEnabled(id: string, name: string, enabled: boolean): Promise<boolean> {
    return this.confirmOp(
      {
        title: this.i18n.t(enabled ? 'ops.enableCashier.title' : 'ops.disableCashier.title'),
        message: this.i18n.t(enabled ? 'ops.enableCashier.msg' : 'ops.disableCashier.msg'),
        details: [{ label: this.i18n.t('common.cashier'), value: name }],
        tone: enabled ? 'default' : 'warn',
        reason: 'required',
        confirmLabel: this.i18n.t(enabled ? 'ops.enableCashier.confirm' : 'ops.disableCashier.confirm'),
        run: (values) => this.wrap(this.api.setCashierEnabled(id, enabled, values['reason'])),
      },
      enabled ? 'toast.cashierEnabled' : 'toast.cashierDisabled',
    );
  }

  async resetPassword(id: string, name: string): Promise<boolean> {
    const result = await this.dialog.confirm({
      title: this.i18n.t('ops.resetPassword.title'),
      message: this.i18n.t('ops.resetPassword.msg'),
      details: [{ label: this.i18n.t('common.cashier'), value: name }],
      tone: 'warn',
      reason: 'none',
      confirmLabel: this.i18n.t('ops.resetPassword.confirm'),
      run: () => this.api.resetCashierPassword(id),
    });
    if (!result) {
      return false;
    }
    this.toast.success(result.message || this.i18n.t('toast.passwordReset'));
    await this.revealPassword(result.tempPassword);
    return true;
  }

  /** The temporary password is displayed once and never kept. */
  async revealPassword(secret: string | undefined): Promise<void> {
    if (!secret) {
      return;
    }
    await this.dialog.reveal({
      title: this.i18n.t('secret.title'),
      message: this.i18n.t('secret.msg'),
      label: this.i18n.t('secret.label'),
      secret,
    });
  }

  private reasoned(
    target: OpTarget,
    config: {
      title: string;
      message: string;
      confirm: string;
      done: string;
      tone?: 'default' | 'warn' | 'danger';
      irreversible?: boolean;
      reason?: 'required' | 'optional';
      call: (reason: string) => Observable<OpResult>;
    },
  ): Promise<boolean> {
    const details = [
      target.customerName ? { label: this.i18n.t('common.customer'), value: target.customerName } : null,
      target.cardNumber ? { label: this.i18n.t('common.card'), value: target.cardNumber } : null,
    ].filter((row): row is { label: string; value: string } => !!row);
    return this.confirmOp(
      {
        title: this.i18n.t(config.title),
        message: this.i18n.t(config.message),
        details,
        tone: config.tone ?? 'default',
        irreversible: config.irreversible,
        reason: config.reason ?? 'required',
        confirmLabel: this.i18n.t(config.confirm),
        run: (values) => this.wrap(config.call(values['reason'])),
      },
      config.done,
    );
  }

  private wrap(call: Observable<OpResult>): Observable<OpResult> {
    return call.pipe(map((result) => result ?? {}));
  }

  private async confirmOp(
    options: ConfirmOptions<OpResult>,
    doneKey: string,
  ): Promise<boolean> {
    const result = await this.dialog.confirm<OpResult>(options);
    if (!result) {
      return false;
    }
    const backend = typeof result === 'object' ? result.message : undefined;
    this.toast.success(backend || this.i18n.t(doneKey));
    return true;
  }
}

import { Injectable, Pipe, PipeTransform } from '@angular/core';
import { Router } from '@angular/router';
import { Eligibility } from './models';
import { SubOpsService } from './ops.service';
import { Permission } from './permissions';
import { SubSessionService } from './session.service';

export type ActionId =
  | 'activate'
  | 'renew'
  | 'redeem'
  | 'suspend'
  | 'resume'
  | 'terminate'
  | 'blockOnly'
  | 'blockSuspend'
  | 'block'
  | 'unblock'
  | 'replace';

export interface ActionDef {
  id: ActionId;
  /** i18n key */
  label: string;
  icon: string;
  tone?: 'warn' | 'danger';
}

export interface ActionContext {
  subscriptionId: string | null;
  cardId: string;
  cardNumber: string;
  customerName?: string;
  merchantId: string;
}

const DEFS: Record<ActionId, ActionDef & { perm: Permission; flag: keyof Eligibility }> = {
  activate: { id: 'activate', label: 'action.activate', icon: 'activate', perm: 'cashier.activate', flag: 'canActivate' },
  renew: { id: 'renew', label: 'action.renew', icon: 'renew', perm: 'cashier.renew', flag: 'canRenew' },
  redeem: { id: 'redeem', label: 'action.redeem', icon: 'redeem', perm: 'redemptions.register', flag: 'canRedeem' },
  suspend: { id: 'suspend', label: 'action.suspend', icon: 'pause', tone: 'warn', perm: 'subscriptions.manage', flag: 'canSuspend' },
  resume: { id: 'resume', label: 'action.resume', icon: 'play', perm: 'subscriptions.manage', flag: 'canResume' },
  terminate: { id: 'terminate', label: 'action.terminate', icon: 'stop', tone: 'danger', perm: 'subscriptions.manage', flag: 'canTerminate' },
  blockOnly: { id: 'blockOnly', label: 'action.blockOnly', icon: 'lock', tone: 'warn', perm: 'subscriptions.manage', flag: 'canBlockCard' },
  blockSuspend: { id: 'blockSuspend', label: 'action.blockSuspend', icon: 'ban', tone: 'danger', perm: 'subscriptions.manage', flag: 'canBlockAndSuspend' },
  block: { id: 'block', label: 'action.block', icon: 'lock', tone: 'warn', perm: 'cards.manage', flag: 'canBlockCard' },
  unblock: { id: 'unblock', label: 'action.unblock', icon: 'unlock', perm: 'cards.manage', flag: 'canUnblockCard' },
  replace: { id: 'replace', label: 'action.replace', icon: 'swap', perm: 'cards.manage', flag: 'canReplaceCard' },
};

const ORDER: Record<'card' | 'subscription' | 'scan', ActionId[]> = {
  card: ['activate', 'renew', 'redeem', 'block', 'unblock', 'replace'],
  subscription: ['renew', 'redeem', 'suspend', 'resume', 'blockOnly', 'blockSuspend', 'unblock', 'replace', 'terminate'],
  scan: ['redeem', 'activate', 'renew', 'suspend', 'resume', 'blockOnly', 'blockSuspend', 'unblock', 'replace', 'terminate'],
};

/**
 * Which actions to offer: only those the Backend flags as allowed AND the current role may use.
 * Pure on purpose, so the list keeps a stable identity between change-detection passes.
 */
@Pipe({ name: 'actions' })
export class ActionsPipe implements PipeTransform {
  constructor(private readonly session: SubSessionService) {}

  transform(flags: Eligibility | null | undefined, context: 'card' | 'subscription' | 'scan'): ActionDef[] {
    if (!flags) {
      return [];
    }
    return ORDER[context]
      .map((id) => DEFS[id])
      .filter((def) => flags[def.flag] && this.session.can(def.perm))
      .map(({ id, label, icon, tone }) => ({ id, label, icon, tone }));
  }
}

/** Runs an action. Resolves true when something changed and the page should reload. */
@Injectable()
export class SubActionRunner {
  constructor(
    private readonly ops: SubOpsService,
    private readonly router: Router,
  ) {}

  async run(id: ActionId, ctx: ActionContext): Promise<boolean> {
    const target = { id: ctx.subscriptionId ?? ctx.cardId, cardNumber: ctx.cardNumber, customerName: ctx.customerName };
    switch (id) {
      case 'activate':
        void this.router.navigate(['/subscriptions/activate'], { queryParams: { card: ctx.cardNumber } });
        return false;
      case 'renew':
        void this.router.navigate(['/subscriptions/renew'], { queryParams: { subscription: ctx.subscriptionId } });
        return false;
      case 'redeem':
        return ctx.subscriptionId ? this.ops.redeem(ctx.subscriptionId, ctx.merchantId, ctx.cardNumber) : false;
      case 'suspend':
        return this.ops.suspend(target);
      case 'resume':
        return this.ops.resume(target);
      case 'terminate':
        return this.ops.terminate(target);
      case 'blockOnly':
        return this.ops.blockCardOnly(target);
      case 'blockSuspend':
        return this.ops.blockAndSuspend(target);
      case 'block':
        return this.ops.blockCard({ ...target, id: ctx.cardId });
      case 'unblock':
        return this.ops.unblockCard({ ...target, id: ctx.cardId });
      case 'replace':
        return ctx.subscriptionId ? this.ops.replaceCard(ctx.subscriptionId, ctx.cardNumber) : false;
    }
  }
}

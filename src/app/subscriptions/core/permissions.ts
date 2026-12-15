import { SubRole } from './models';

/**
 * UI permission keys. The Backend is the real authority: these only decide what is *shown*.
 * `ROLE_PERMISSIONS` is a placeholder until the final permission contract arrives; swap it for the
 * permission list returned with the session and nothing else in the UI changes.
 */
export type Permission =
  | 'overview.admin'
  | 'overview.cashier'
  | 'merchants.switch'
  | 'merchants.view'
  | 'plans.view'
  | 'plans.manage'
  | 'cards.list'
  | 'cards.manage'
  | 'batches.manage'
  | 'subscriptions.list'
  | 'subscriptions.manage'
  | 'customers.list'
  | 'customers.lookup'
  | 'scan.use'
  | 'payments.list'
  | 'payments.confirm'
  | 'redemptions.list'
  | 'redemptions.cancel'
  | 'redemptions.register'
  | 'cashiers.manage'
  | 'reports.view'
  | 'audit.view'
  | 'phones.review'
  | 'cashier.activate'
  | 'cashier.renew'
  | 'cashier.digital'
  | 'cashier.transactions'
  | 'branches.manage'
  | 'customer.cards';

export const ROLE_PERMISSIONS: Record<SubRole, Permission[]> = {
  superAdmin: [
    'overview.admin',
    'merchants.switch',
    'merchants.view',
    'plans.view',
    'plans.manage',
    'cards.list',
    'cards.manage',
    'batches.manage',
    'subscriptions.list',
    'subscriptions.manage',
    'customers.list',
    'scan.use',
    'payments.list',
    'payments.confirm',
    'redemptions.list',
    'redemptions.cancel',
    'redemptions.register',
    // Same screens the cashier uses; the Super Admin reaches them from card and subscription actions.
    'cashier.activate',
    'cashier.renew',
    'cashiers.manage',
    'branches.manage',
    'reports.view',
    'audit.view',
    'phones.review',
  ],
  // Same dashboard as the Super Admin, locked to the merchant's own data (the Backend enforces it).
  merchant: [
    'overview.admin',
    'plans.view',
    'plans.manage',
    'cards.list',
    'cards.manage',
    'batches.manage',
    'subscriptions.list',
    'subscriptions.manage',
    'customers.list',
    'scan.use',
    'payments.list',
    'payments.confirm',
    'redemptions.list',
    'redemptions.cancel',
    'redemptions.register',
    'cashier.activate',
    'cashier.renew',
    'cashiers.manage',
    'branches.manage',
    'reports.view',
    'audit.view',
  ],
  // Read-only: own cards, benefits and history. A customer never registers a redemption.
  customer: ['customer.cards'],
  cashier: [
    'overview.cashier',
    'plans.view',
    'customers.lookup',
    'scan.use',
    'redemptions.register',
    'payments.confirm',
    'cashier.activate',
    'cashier.renew',
    'cashier.digital',
    'cashier.transactions',
  ],
};

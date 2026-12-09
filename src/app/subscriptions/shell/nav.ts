import { SubRole } from '../core/models';
import { Permission } from '../core/permissions';

export interface SubNavItem {
  path: string;
  label: string;
  /** Replaces `label` for the cashier (e.g. "Available Plans"). */
  cashierLabel?: string;
  icon: string;
  exact?: boolean;
  roles: SubRole[];
  group: string;
  perm?: Permission[];
  /** Leaves the module for a page of the platform admin (merchants, cities...). `path` is then an absolute URL. */
  external?: boolean;
}

export const SUB_NAV: SubNavItem[] = [
  { path: '', label: 'nav.overview', icon: 'overview', exact: true, roles: ['superAdmin', 'cashier'], group: 'nav.group.main' },
  { path: 'scan', label: 'nav.scan', cashierLabel: 'nav.scanRedeem', icon: 'scan', roles: ['superAdmin', 'cashier'], group: 'nav.group.main' },

  { path: 'activate', label: 'nav.activate', icon: 'activate', roles: ['cashier'], group: 'nav.group.work' },
  { path: 'renew', label: 'nav.renew', icon: 'renew', roles: ['cashier'], group: 'nav.group.work' },
  { path: 'digital-payments', label: 'nav.digital', icon: 'digital', roles: ['cashier'], group: 'nav.group.work' },
  { path: 'customers', label: 'nav.customers', cashierLabel: 'nav.lookup', icon: 'customers', roles: ['superAdmin', 'cashier'], group: 'nav.group.work' },
  { path: 'plans', label: 'nav.plans', cashierLabel: 'nav.availablePlans', icon: 'plans', roles: ['superAdmin', 'cashier'], group: 'nav.group.work' },
  { path: 'transactions', label: 'nav.transactions', icon: 'history', roles: ['cashier'], group: 'nav.group.work' },

  { path: 'subscriptions', label: 'nav.subscriptions', icon: 'subscriptions', roles: ['superAdmin'], group: 'nav.group.sales' },
  { path: 'cards', label: 'nav.cards', icon: 'card', roles: ['superAdmin'], group: 'nav.group.sales' },
  { path: 'batches', label: 'nav.batches', icon: 'batch', roles: ['superAdmin'], group: 'nav.group.sales' },
  { path: 'payments', label: 'nav.payments', icon: 'payments', roles: ['superAdmin'], group: 'nav.group.sales' },
  { path: 'redemptions', label: 'nav.redemptions', icon: 'redeem', roles: ['superAdmin'], group: 'nav.group.sales' },

  { path: 'cashiers', label: 'nav.cashiers', icon: 'cashier', roles: ['superAdmin'], group: 'nav.group.admin' },
  { path: 'reports', label: 'nav.reports', icon: 'reports', roles: ['superAdmin'], group: 'nav.group.admin' },
  { path: 'audit', label: 'nav.audit', icon: 'audit', roles: ['superAdmin'], group: 'nav.group.admin' },
  { path: 'phone-review', label: 'nav.phoneReview', icon: 'phone', roles: ['superAdmin'], group: 'nav.group.admin' },

  { path: '/merchants', label: 'nav.merchants', icon: 'store', roles: ['superAdmin'], group: 'nav.group.platform', external: true },
  { path: '/cities', label: 'nav.cities', icon: 'globe', roles: ['superAdmin'], group: 'nav.group.platform', external: true },
  { path: '/communities', label: 'nav.communities', icon: 'customers', roles: ['superAdmin'], group: 'nav.group.platform', external: true },
  { path: '/users', label: 'nav.users', icon: 'user', roles: ['superAdmin'], group: 'nav.group.platform', external: true },
  { path: '/settings', label: 'nav.settings', icon: 'shield', roles: ['superAdmin'], group: 'nav.group.platform', external: true },
];

export interface NavGroup {
  label: string;
  items: { path: string; label: string; icon: string; exact: boolean; external: boolean }[];
}

export function navFor(role: SubRole): NavGroup[] {
  const groups: NavGroup[] = [];
  SUB_NAV.filter((item) => item.roles.includes(role)).forEach((item) => {
    let group = groups.find((entry) => entry.label === item.group);
    if (!group) {
      group = { label: item.group, items: [] };
      groups.push(group);
    }
    group.items.push({
      path: item.path,
      label: role === 'cashier' && item.cashierLabel ? item.cashierLabel : item.label,
      icon: item.icon,
      exact: !!item.exact,
      external: !!item.external,
    });
  });
  return groups;
}

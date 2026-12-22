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
}

const MANAGERS: SubRole[] = ['superAdmin', 'merchant'];

export const SUB_NAV: SubNavItem[] = [
  { path: '', label: 'nav.home', icon: 'overview', exact: true, roles: ['customer'], group: 'nav.group.main' },
  { path: 'explore', label: 'nav.explore', icon: 'store', roles: ['customer'], group: 'nav.group.main' },
  { path: 'my-cards', label: 'nav.myCards', icon: 'card', roles: ['customer'], group: 'nav.group.main' },
  { path: 'history', label: 'nav.history', icon: 'history', roles: ['customer'], group: 'nav.group.main' },
  { path: 'profile', label: 'nav.profile', icon: 'customers', roles: ['customer'], group: 'nav.group.main' },

  { path: '', label: 'nav.overview', icon: 'overview', exact: true, roles: [...MANAGERS, 'cashier'], group: 'nav.group.main' },
  { path: 'scan', label: 'nav.scan', cashierLabel: 'nav.scanRedeem', icon: 'scan', roles: [...MANAGERS, 'cashier'], group: 'nav.group.main' },

  { path: 'activate', label: 'nav.activate', icon: 'activate', roles: ['cashier'], group: 'nav.group.work' },
  { path: 'pending', label: 'nav.pending', icon: 'payments', roles: ['cashier'], group: 'nav.group.work' },
  { path: 'renew', label: 'nav.renew', icon: 'renew', roles: ['cashier'], group: 'nav.group.work' },
  { path: 'customers', label: 'nav.customers', cashierLabel: 'nav.lookup', icon: 'customers', roles: [...MANAGERS, 'cashier'], group: 'nav.group.work' },
  { path: 'plans', label: 'nav.plans', cashierLabel: 'nav.availablePlans', icon: 'plans', roles: [...MANAGERS, 'cashier'], group: 'nav.group.work' },
  { path: 'transactions', label: 'nav.transactions', icon: 'history', roles: ['cashier'], group: 'nav.group.work' },

  { path: 'subscriptions', label: 'nav.subscriptions', icon: 'subscriptions', roles: MANAGERS, group: 'nav.group.sales' },
  { path: 'cards', label: 'nav.cards', icon: 'card', roles: MANAGERS, group: 'nav.group.sales' },
  { path: 'offers', label: 'nav.offers', icon: 'spark', roles: MANAGERS, group: 'nav.group.sales' },
  { path: 'categories', label: 'nav.categories', icon: 'tag', roles: MANAGERS, group: 'nav.group.sales', perm: ['plans.manage'] },
  { path: 'shared-groups', label: 'nav.shared', icon: 'gift', roles: MANAGERS, group: 'nav.group.sales' },
  { path: 'batches', label: 'nav.batches', icon: 'batch', roles: MANAGERS, group: 'nav.group.sales' },
  { path: 'payments', label: 'nav.payments', icon: 'payments', roles: MANAGERS, group: 'nav.group.sales' },
  { path: 'redemptions', label: 'nav.redemptions', icon: 'redeem', roles: MANAGERS, group: 'nav.group.sales' },

  { path: 'merchants', label: 'nav.merchants', icon: 'store', roles: ['superAdmin'], group: 'nav.group.admin', perm: ['merchants.view'] },
  { path: 'merchant-profile', label: 'merchants.profile', icon: 'store', roles: ['merchant'], group: 'nav.group.admin' },
  { path: 'branches', label: 'nav.branches', icon: 'store', roles: MANAGERS, group: 'nav.group.admin' },
  { path: 'cashiers', label: 'nav.cashiers', icon: 'cashier', roles: MANAGERS, group: 'nav.group.admin' },
  { path: 'reports', label: 'nav.reports', icon: 'reports', roles: MANAGERS, group: 'nav.group.admin' },
  { path: 'audit', label: 'nav.audit', icon: 'audit', roles: MANAGERS, group: 'nav.group.admin' },
  { path: 'phone-review', label: 'nav.phoneReview', icon: 'phone', roles: ['superAdmin'], group: 'nav.group.admin' },
];

export interface NavLink {
  path: string;
  label: string;
  icon: string;
  exact: boolean;
}

export interface NavGroup {
  label: string;
  items: NavLink[];
}

/** Pages pinned to the mobile dock. The scan orb sits beside it and "More" opens everything else. */
const MOBILE_TABS: Record<SubRole, string[]> = {
  superAdmin: ['', 'subscriptions', 'customers'],
  merchant: ['', 'subscriptions', 'customers'],
  cashier: ['', 'customers', 'transactions'],
  customer: ['', 'explore', 'my-cards', 'history', 'profile'],
};

/** Path of the page behind the bar's centre button. */
export const MOBILE_SCAN_PATH = 'scan';

export interface MobileNav {
  /** Tabs of the floating dock, in order ("More" is appended by the shell). */
  tabs: NavLink[];
  /** The page behind the glowing scan orb next to the dock. */
  scan: NavLink | null;
  /** Paths that are top-level on mobile: they show the app logo instead of a back button. */
  roots: string[];
}

export function mobileNavFor(role: SubRole): MobileNav {
  const all = navFor(role).reduce<NavLink[]>((list, group) => list.concat(group.items), []);
  const tabs = MOBILE_TABS[role].map((path) => all.find((item) => item.path === path)).filter((item): item is NavLink => !!item);
  return {
    tabs,
    scan: all.find((item) => item.path === MOBILE_SCAN_PATH) ?? null,
    roots: [...MOBILE_TABS[role], MOBILE_SCAN_PATH],
  };
}

/** A sidebar entry of the management dashboard. Its pages show as underline tabs above the page. */
export interface NavSection {
  key: string;
  label: string;
  icon: string;
  tabs: NavLink[];
}

const SECTIONS: { key: string; label: string; icon: string; paths: string[] }[] = [
  { key: 'overview', label: 'nav.overview', icon: 'overview', paths: [''] },
  { key: 'sales', label: 'nav.section.sales', icon: 'subscriptions', paths: ['subscriptions', 'customers'] },
  { key: 'cards', label: 'nav.cards', icon: 'card', paths: ['cards', 'batches'] },
  { key: 'catalog', label: 'nav.section.catalog', icon: 'plans', paths: ['plans', 'offers', 'categories', 'shared-groups'] },
  { key: 'finance', label: 'nav.section.finance', icon: 'payments', paths: ['payments', 'redemptions', 'audit'] },
  { key: 'admin', label: 'nav.group.admin', icon: 'store', paths: ['merchants', 'merchant-profile', 'branches', 'cashiers', 'phone-review'] },
  { key: 'reports', label: 'nav.reports', icon: 'reports', paths: ['reports'] },
];

/** Tab captions that differ from the page's own nav label. */
const TAB_LABELS: Record<string, string> = { cards: 'nav.tab.inventory' };

/** Sections for Super Admin and merchant; other roles keep the flat menu from `navFor`. */
export function sectionsFor(role: SubRole): NavSection[] {
  if (!MANAGERS.includes(role)) {
    return [];
  }
  const items = SUB_NAV.filter((item) => item.roles.includes(role));
  return SECTIONS.map((section) => ({
    key: section.key,
    label: section.label,
    icon: section.icon,
    tabs: section.paths
      .map((path) => items.find((item) => item.path === path))
      .filter((item): item is SubNavItem => !!item)
      .map((item) => ({ path: item.path, label: TAB_LABELS[item.path] ?? item.label, icon: item.icon, exact: !!item.exact })),
  })).filter((section) => section.tabs.length > 0);
}

/** The section that owns a URL, matched on its first segment so detail pages keep their section. */
export function sectionOf(sections: NavSection[], url: string): NavSection | null {
  const segment = url.split(/[?#]/)[0].split('/').filter(Boolean)[1] ?? '';
  return sections.find((section) => section.tabs.some((tab) => tab.path === segment)) ?? null;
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
    });
  });
  return groups;
}

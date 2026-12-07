import { NavItem, PageMeta, Role } from '../models';

export const NAV_ITEMS: NavItem[] = [
  { path: '/', label: 'لوحة التحكم', hint: 'Dashboard', icon: 'dashboard', exact: true, roles: ['admin', 'merchant'] },
  {
    path: '/merchants',
    label: 'المتاجر',
    merchantLabel: 'متجري',
    hint: 'Stores',
    icon: 'store',
    roles: ['admin', 'merchant'],
  },
  {
    path: '/loyalty',
    label: 'الولاء',
    merchantLabel: 'برامج المتجر',
    hint: 'Loyalty',
    icon: 'gift',
    roles: ['admin', 'merchant'],
  },
  { path: '/cities', label: 'المدن', hint: 'Cities', icon: 'pin', roles: ['admin'] },
  { path: '/communities', label: 'المجتمعات', hint: 'Communities', icon: 'users-round', roles: ['admin'] },
  {
    path: '/users',
    label: 'المستخدمون',
    merchantLabel: 'عملاء المتجر',
    hint: 'Users',
    icon: 'users',
    roles: ['admin', 'merchant'],
  },
  { path: '/settings', label: 'الإعدادات', hint: 'Settings', icon: 'settings', roles: ['admin', 'merchant'] },
];

export const PAGE_META: Record<string, PageMeta> = {
  '/': { title: 'لوحة التحكم', subtitle: 'ملخص الشركاء وبرامج الولاء وحركة الأعضاء' },
  '/merchants': { title: 'المتاجر', subtitle: 'إدارة الشركاء والفروع والعروض' },
  '/loyalty': { title: 'الولاء', subtitle: 'بطاقات الطوابع والتحديات والمستويات' },
  '/cashier': { title: 'الكاشير', subtitle: 'نادي الصباح من Bubble Hope: تسجيل العملاء وفطار كل يوم' },
  '/cities': { title: 'المدن', subtitle: 'الأسماء العربية والإنجليزية المعتمدة للمتاجر والفروع' },
  '/communities': { title: 'المجتمعات', subtitle: 'المجموعات والأعضاء والفعاليات' },
  '/users': { title: 'المستخدمون', subtitle: 'الحسابات والأرصدة وسجل العمليات' },
  '/settings': { title: 'الإعدادات', subtitle: 'المظهر والحساب' },
};

export const MERCHANT_PAGE_META: Record<string, PageMeta> = {
  '/': { title: 'لوحة المتجر', subtitle: 'فروعك وبرامجك وعملاءك فقط' },
  '/merchants': { title: 'متجري', subtitle: 'ملف المتجر والفروع والعروض' },
  '/loyalty': { title: 'برامج المتجر', subtitle: 'دفاتر الطوابع المرتبطة بمحلك' },
  '/users': { title: 'عملاء المتجر', subtitle: 'من انضم لبرامجك داخل المحل' },
  '/settings': { title: 'إعدادات المتجر', subtitle: 'المظهر وحساب الشريك' },
};

export function pageMetaFor(path: string, role: Role | null): PageMeta {
  if (role === 'merchant') {
    return MERCHANT_PAGE_META[path] ?? PAGE_META[path] ?? { title: 'لويا', subtitle: '' };
  }
  return PAGE_META[path] ?? { title: 'لويا', subtitle: '' };
}

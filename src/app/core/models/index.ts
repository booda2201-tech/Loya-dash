export type Role = 'admin' | 'merchant' | 'cashier' | 'customer' | 'user';
export type ThemeMode = 'dark' | 'light';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  avatarInitials: string;
  merchantId?: string;
}

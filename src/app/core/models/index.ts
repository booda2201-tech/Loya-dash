export type Role = 'admin' | 'merchant' | 'user';
export type AccountStatus = 'active' | 'suspended' | 'pending';
export type ThemeMode = 'dark' | 'light';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  avatarInitials: string;
  merchantId?: string;
}

export interface City {
  id: string;
  name: string;
  nameAr: string;
}

export interface MerchantCategory {
  id: string;
  name: string;
  label: string;
}

export interface Merchant {
  id: string;
  name: string;
  nameAr: string;
  category: string;
  categoryId?: string;
  cityId: string;
  isActive: boolean;
  activeOffers: number;
  discountRule: string;
  logoUrl?: string;
  coverImageUrl?: string;
  descriptionEn?: string;
  descriptionAr?: string;
  phone?: string;
  businessEmail?: string;
  website?: string;
  application?: string;
  instagram?: string;
  facebook?: string;
}

export interface Branch {
  id: string;
  merchantId: string;
  name: string;
  nameEn?: string;
  cityId: string;
  address: string;
  addressEn?: string;
  countryAr?: string;
  countryEn?: string;
  governorateAr?: string;
  governorateEn?: string;
  phone?: string;
  latitude?: number;
  longitude?: number;
  isActive?: boolean;
}

export interface StampCard {
  id: string;
  merchantId: string;
  title: string;
  titleAr: string;
  descriptionAr?: string;
  descriptionEn?: string;
  stampsRequired: number;
  reward: string;
  rewardEn?: string;
  rewardDescriptionAr?: string;
  rewardDescriptionEn?: string;
  startDate?: string;
  endDate?: string;
  doStampsExpire?: boolean;
  stampExpirationDays?: number;
  doesRewardExpire?: boolean;
  rewardExpirationDays?: number;
  cardCoverImageUrl?: string;
  customStampImageUrl?: string;
  primaryColor?: string;
  isActive: boolean;
  kind: 'stamps' | 'challenge' | 'tier';
}

export interface UserStampCard {
  id: string;
  userId: string;
  stampCardId: string;
  stamps: number;
}

export interface AppUser {
  id: string;
  name: string;
  email: string;
  status: AccountStatus;
  rewardBalance: number;
  cityId: string;
  lastActiveAt: string;
}

export interface Transaction {
  id: string;
  userId: string;
  merchantId?: string;
  title: string;
  amount: number;
  createdAt: string;
}

export interface Community {
  id: string;
  name: string;
  nameAr: string;
  members: number;
  events: number;
  isActive: boolean;
}

export interface CashierSession {
  token: string;
  name: string;
}

export interface BreakfastMember {
  cardId: string;
  name: string;
  mobile: string;
  /** yyyy-MM-dd, Cairo calendar day */
  purchaseDate: string;
  expiryDate: string;
  isExpired: boolean;
}

export interface BreakfastRedemption {
  id: number;
  cardId: string;
  customerName: string;
  branch: string;
  /** UTC instant */
  redeemedAt: string;
}

export type RedeemRejection = 'NOT_REGISTERED' | 'EXPIRED' | 'ALREADY_USED_TODAY';

export interface RedeemResult {
  status: 'REDEEMED' | RedeemRejection;
  cardId: string;
  customerName: string | null;
  /** Where this breakfast was recorded, or for ALREADY_USED_TODAY where it was used earlier today */
  branch: string | null;
  at: string | null;
  expiryDate: string | null;
}

export interface NavItem {
  path: string;
  label: string;
  merchantLabel?: string;
  hint: string;
  icon: string;
  exact?: boolean;
  roles: Role[];
}

export interface PageMeta {
  title: string;
  subtitle: string;
}

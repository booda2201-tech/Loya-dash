import { OperatorFunction, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import {
  AppUser,
  Branch,
  City,
  Community,
  Merchant,
  MerchantCategory,
  Role,
  StampCard,
  Transaction,
  UserStampCard,
} from '../models';

export const TOKEN_KEY = 'loya-token';

const CATEGORY_AR: Record<string, string> = {
  Cafe: 'مقاهي',
  Restaurant: 'مطاعم',
  Salon: 'تجميل وعناية',
  Retail: 'تجزئة',
  Gym: 'رياضة',
  Bakery: 'مخابز',
  CarWash: 'مغسلة سيارات',
};

export interface ApiCity {
  id: number;
  nameAr: string;
  nameEn: string;
}

export interface ApiMerchant {
  id: number;
  userId?: string;
  businessNameEn: string;
  businessNameAr: string;
  category?: number;
  categoryId?: number;
  categoryName?: string;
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
  cityId?: number;
  cityNameAr?: string;
  cityNameEn?: string;
  isCompleted?: boolean;
}

export interface ApiCategory {
  id: number;
  name: string;
}

export interface ApiBranch {
  id: number;
  merchantProfileId?: number;
  merchantId?: number;
  merchant?: number;
  branchNameEn?: string;
  branchNameAr?: string;
  cityId?: number;
  addressAr?: string;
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

export interface ApiStampCard {
  id?: number;
  merchantId?: number;
  merchantProfileId?: number;
  nameAr?: string;
  nameEn?: string;
  descriptionAr?: string;
  descriptionEn?: string;
  stampsRequired?: number;
  rewardNameAr?: string;
  rewardNameEn?: string;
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
  isActive?: boolean;
}

export function unwrap<T>(payload: unknown): T {
  if (Array.isArray(payload)) {
    return payload as T;
  }
  if (payload && typeof payload === 'object') {
    const row = payload as Record<string, unknown>;
    const nested = row['data'] ?? row['result'] ?? row['value'] ?? row['items'] ?? row['payload'];
    if (nested !== undefined) {
      return nested as T;
    }
  }
  return payload as T;
}

export function unwrapList<T>(payload: unknown): T[] {
  const value = unwrap<unknown>(payload);
  if (Array.isArray(value)) {
    return value as T[];
  }
  if (value && typeof value === 'object') {
    return [value as T];
  }
  return [];
}

export function unwrapOne<T>(payload: unknown): T {
  return unwrapList<T>(payload)[0] ?? (unwrap<T>(payload) as T);
}

export function apiMessage(error: unknown, fallback: string): string {
  const err = error as { error?: unknown; message?: string; status?: number };
  const body = err?.error;
  if (typeof body === 'string' && body.trim()) {
    const text = body.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (/cannot (get|post|put|delete)/i.test(text) || text.startsWith('DOCTYPE') || err.status === 404) {
      return err.status === 404
        ? 'السيرفر ماعرفش المسار ده. لو لسه على localhost، لازم ng serve يشتغل بالـ proxy.'
        : fallback;
    }
    return text;
  }
  if (body && typeof body === 'object') {
    const row = body as Record<string, unknown>;
    if (typeof row['message'] === 'string' && row['message']) {
      return row['message'];
    }
    if (typeof row['title'] === 'string' && row['title']) {
      return row['title'];
    }
    const errors = row['errors'];
    if (errors && typeof errors === 'object') {
      const first = Object.values(errors as Record<string, unknown>)[0];
      if (Array.isArray(first) && typeof first[0] === 'string') {
        return first[0];
      }
    }
  }
  return fallback;
}

export function emptyList<T>(): OperatorFunction<T[], T[]> {
  return catchError(() => of([] as T[]));
}

export function asId(value: unknown): string {
  return String(value ?? '');
}

export function initialsFrom(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return `${parts[0]?.charAt(0) ?? ''}${parts[1]?.charAt(0) ?? ''}`.trim() || 'ل';
}

export function categoryLabel(name?: string): string {
  if (!name) {
    return 'أخرى';
  }
  const direct = CATEGORY_AR[name];
  if (direct) {
    return direct;
  }
  const key = Object.keys(CATEGORY_AR).find((item) => item.toLowerCase() === name.toLowerCase());
  return key ? CATEGORY_AR[key] : name;
}

export function mapCity(row?: ApiCity | null): City {
  const data = row ?? ({} as ApiCity);
  return {
    id: asId(data.id),
    name: data.nameEn || data.nameAr || '',
    nameAr: data.nameAr || data.nameEn || 'مدينة',
  };
}

export function toApiCity(input: Partial<City>): Pick<ApiCity, 'nameAr' | 'nameEn'> {
  return {
    nameAr: (input.nameAr || '').trim(),
    nameEn: (input.name || '').trim(),
  };
}

export function mapCategory(row?: ApiCategory | null): MerchantCategory {
  const data = (row && typeof row === 'object' ? row : {}) as Record<string, unknown>;
  const name = String(data['name'] ?? data['Name'] ?? data['label'] ?? data['title'] ?? '');
  const rawId = data['id'] ?? data['Id'] ?? data['categoryId'] ?? data['value'] ?? data['key'];
  return {
    id: asId(rawId) || asId(name),
    name,
    label: categoryLabel(name),
  };
}

export function mapMerchant(row?: ApiMerchant | null): Merchant {
  const data = row ?? ({} as ApiMerchant);
  const nameAr = data.businessNameAr || data.businessNameEn || '';
  const name = data.businessNameEn || data.businessNameAr || '';
  return {
    id: data.id != null && data.id !== 0 ? asId(data.id) : '',
    name,
    nameAr,
    category: categoryLabel(data.categoryName),
    categoryId: asId(data.category ?? data.categoryId ?? (data as unknown as Record<string, unknown>)['Category']),
    cityId: asId(data.cityId),
    isActive: data.isCompleted !== false,
    activeOffers: data.isCompleted ? 1 : 0,
    discountRule: data.descriptionAr || data.descriptionEn || '—',
    logoUrl: data.logoUrl || '',
    coverImageUrl: data.coverImageUrl || '',
    descriptionEn: data.descriptionEn || '',
    descriptionAr: data.descriptionAr || '',
    phone: data.phone || '',
    businessEmail: data.businessEmail || '',
    website: data.website || '',
    application: data.application || '',
    instagram: data.instagram || '',
    facebook: data.facebook || '',
  };
}

export function toApiMerchant(input: Partial<Merchant>): Record<string, unknown> {
  return {
    businessNameEn: (input.name || '').trim(),
    businessNameAr: (input.nameAr || '').trim(),
    category: Number(input.categoryId) || 0,
    logoUrl: input.logoUrl || '',
    coverImageUrl: input.coverImageUrl || '',
    descriptionEn: (input.descriptionEn || '').trim(),
    descriptionAr: (input.descriptionAr || '').trim(),
    phone: input.phone || '',
    businessEmail: input.businessEmail || '',
    website: input.website || '',
    application: input.application || '',
    instagram: input.instagram || '',
    facebook: input.facebook || '',
    cityId: Number(input.cityId) || 0,
  };
}

export function asMerchantFromResponse(payload: unknown, fallback: Partial<Merchant> = {}): Merchant {
  if (typeof payload === 'number' || typeof payload === 'string') {
    return {
      ...emptyMerchant(),
      ...fallback,
      id: asId(payload),
    };
  }

  const row = unwrapOne<ApiMerchant>(payload);
  const mapped = mapMerchant(typeof row === 'object' && row ? row : undefined);
  return {
    ...emptyMerchant(),
    ...fallback,
    ...mapped,
    id: mapped.id || fallback.id || asId(typeof payload === 'object' ? '' : payload),
    name: mapped.name || fallback.name || '',
    nameAr: mapped.nameAr || fallback.nameAr || '',
    categoryId: mapped.categoryId || fallback.categoryId || '',
    cityId: mapped.cityId || fallback.cityId || '',
  };
}

export function emptyMerchant(): Merchant {
  return {
    id: '',
    name: '',
    nameAr: '',
    category: '',
    categoryId: '',
    cityId: '',
    isActive: true,
    activeOffers: 0,
    discountRule: '',
    logoUrl: '',
    coverImageUrl: '',
    descriptionEn: '',
    descriptionAr: '',
    phone: '',
    businessEmail: '',
    website: '',
    application: '',
    instagram: '',
    facebook: '',
  };
}

export function mapBranch(row?: ApiBranch | null): Branch {
  const data = row ?? ({} as ApiBranch);
  return {
    id: asId(data.id),
    merchantId: asId(data.merchantProfileId ?? data.merchantId ?? data.merchant),
    name: data.branchNameAr || data.branchNameEn || 'فرع',
    nameEn: data.branchNameEn,
    cityId: asId(data.cityId),
    address: data.addressAr || data.addressEn || '',
    addressEn: data.addressEn,
    countryAr: data.countryAr,
    countryEn: data.countryEn,
    governorateAr: data.governorateAr,
    governorateEn: data.governorateEn,
    phone: data.phone,
    latitude: data.latitude,
    longitude: data.longitude,
    isActive: data.isActive !== false,
  };
}

export function asBranchFromResponse(payload: unknown, fallback: Partial<Branch> = {}): Branch {
  if (typeof payload === 'number' || typeof payload === 'string') {
    return {
      ...mapBranch({ id: Number(payload) || 0 }),
      id: asId(payload),
      merchantId: fallback.merchantId || '',
      name: fallback.name || 'فرع',
      nameEn: fallback.nameEn,
      cityId: fallback.cityId || '',
      address: fallback.address || '',
      phone: fallback.phone,
      isActive: fallback.isActive !== false,
    };
  }

  const row = unwrapOne<ApiBranch>(payload);
  const mapped = mapBranch(typeof row === 'object' && row ? row : undefined);
  return {
    ...mapped,
    id: mapped.id || asId(Date.now()),
    merchantId: mapped.merchantId || fallback.merchantId || '',
    name: mapped.name && mapped.name !== 'فرع' ? mapped.name : fallback.name || mapped.name,
    nameEn: mapped.nameEn || fallback.nameEn,
    cityId: mapped.cityId || fallback.cityId || '',
    address: mapped.address || fallback.address || '',
    phone: mapped.phone || fallback.phone,
    isActive: mapped.isActive !== false,
  };
}

export function toApiBranch(input: Partial<Branch>, merchantId?: string): Record<string, unknown> {
  const mid = Number(input.merchantId || merchantId || 0);
  return {
    branchNameEn: input.nameEn || input.name || '',
    branchNameAr: input.name || '',
    countryEn: input.countryEn || 'Saudi Arabia',
    countryAr: input.countryAr || 'السعودية',
    governorateEn: input.governorateEn || '',
    governorateAr: input.governorateAr || '',
    merchantId: mid,
    merchant: mid,
    merchantProfileId: mid,
    addressEn: input.addressEn || input.address || '',
    addressAr: input.address || '',
    cityId: Number(input.cityId) || 0,
    latitude: input.latitude ?? 0,
    longitude: input.longitude ?? 0,
    phone: input.phone || '',
    isActive: input.isActive !== false,
  };
}

export function mapStampCard(row?: ApiStampCard | null): StampCard {
  const data = row ?? ({} as ApiStampCard);
  return {
    id: asId(data.id),
    merchantId: asId(data.merchantProfileId ?? data.merchantId),
    title: data.nameEn || data.nameAr || 'برنامج',
    titleAr: data.nameAr || data.nameEn || 'برنامج',
    descriptionAr: data.descriptionAr,
    descriptionEn: data.descriptionEn,
    stampsRequired: Number(data.stampsRequired) || 8,
    reward: data.rewardNameAr || data.rewardNameEn || '',
    rewardEn: data.rewardNameEn,
    rewardDescriptionAr: data.rewardDescriptionAr,
    rewardDescriptionEn: data.rewardDescriptionEn,
    startDate: data.startDate,
    endDate: data.endDate,
    doStampsExpire: data.doStampsExpire,
    stampExpirationDays: data.stampExpirationDays,
    doesRewardExpire: data.doesRewardExpire,
    rewardExpirationDays: data.rewardExpirationDays,
    cardCoverImageUrl: data.cardCoverImageUrl,
    customStampImageUrl: data.customStampImageUrl,
    primaryColor: data.primaryColor,
    isActive: data.isActive !== false,
    kind: 'stamps',
  };
}

export function toApiStampCard(input: Partial<StampCard>, merchantId?: string): Record<string, unknown> {
  const now = new Date();
  const later = new Date(now);
  later.setFullYear(later.getFullYear() + 2);
  const mid = Number(input.merchantId || merchantId || 0);
  return {
    nameAr: input.titleAr || input.title || '',
    nameEn: input.title || input.titleAr || '',
    descriptionAr: input.descriptionAr || '',
    descriptionEn: input.descriptionEn || '',
    stampsRequired: Number(input.stampsRequired) || 8,
    rewardNameAr: input.reward || '',
    rewardNameEn: input.rewardEn || input.reward || '',
    rewardDescriptionAr: input.rewardDescriptionAr || '',
    rewardDescriptionEn: input.rewardDescriptionEn || '',
    startDate: input.startDate || now.toISOString(),
    endDate: input.endDate || later.toISOString(),
    doStampsExpire: input.doStampsExpire === true,
    stampExpirationDays: Number(input.stampExpirationDays) || 0,
    doesRewardExpire: input.doesRewardExpire === true,
    rewardExpirationDays: Number(input.rewardExpirationDays) || 0,
    cardCoverImageUrl: input.cardCoverImageUrl || '',
    customStampImageUrl: input.customStampImageUrl || '',
    primaryColor: input.primaryColor || '',
    isActive: input.isActive !== false,
    ...(mid ? { merchantId: mid, merchantProfileId: mid } : {}),
  };
}

export function asStampCardFromResponse(payload: unknown, fallback: Partial<StampCard> = {}): StampCard {
  if (typeof payload === 'number' || typeof payload === 'string') {
    return {
      ...mapStampCard({ id: Number(payload) || undefined }),
      id: asId(payload),
      merchantId: fallback.merchantId || '',
      title: fallback.title || fallback.titleAr || 'برنامج',
      titleAr: fallback.titleAr || fallback.title || 'برنامج',
      stampsRequired: Number(fallback.stampsRequired) || 8,
      reward: fallback.reward || '',
      isActive: fallback.isActive !== false,
      kind: 'stamps',
    };
  }

  const row = unwrapOne<ApiStampCard>(payload);
  const mapped = mapStampCard(typeof row === 'object' && row ? row : undefined);
  return {
    ...mapped,
    id: mapped.id || asId(Date.now()),
    merchantId: mapped.merchantId || fallback.merchantId || '',
    title: mapped.title && mapped.title !== 'برنامج' ? mapped.title : fallback.title || mapped.title,
    titleAr: mapped.titleAr && mapped.titleAr !== 'برنامج' ? mapped.titleAr : fallback.titleAr || mapped.titleAr,
    stampsRequired: mapped.stampsRequired || Number(fallback.stampsRequired) || 8,
    reward: mapped.reward || fallback.reward || '',
    rewardEn: mapped.rewardEn || fallback.rewardEn,
    descriptionAr: mapped.descriptionAr || fallback.descriptionAr,
    descriptionEn: mapped.descriptionEn || fallback.descriptionEn,
    isActive: mapped.isActive !== false,
    kind: fallback.kind || mapped.kind || 'stamps',
  };
}

export function mapRole(raw: unknown): Role {
  const parts = Array.isArray(raw) ? raw : [raw];
  for (const part of parts) {
    const lower = String(part ?? '')
      .trim()
      .toLowerCase();
    if (!lower || lower.includes('@') || lower.length > 48) {
      continue;
    }
    if (lower === 'admin' || lower === 'administrator' || lower === 'admins') {
      return 'admin';
    }
    if (lower === 'merchant' || lower === 'merchants' || lower === 'partner') {
      return 'merchant';
    }
  }
  return 'user';
}

export function roleFromAuth(profile: Record<string, unknown>, jwt: Record<string, unknown>): Role {
  const keys = [
    'role',
    'roles',
    'Role',
    'Roles',
    'http://schemas.microsoft.com/ws/2008/06/identity/claims/role',
  ];
  for (const source of [profile, jwt]) {
    const mapped = mapRole(claim(source, ...keys));
    if (mapped !== 'user') {
      return mapped;
    }
  }
  return 'user';
}

export function extractToken(payload: unknown): string | null {
  if (typeof payload === 'string' && payload.trim()) {
    return payload.trim().replace(/^"|"$/g, '') || null;
  }
  const value = unwrap<unknown>(payload);
  if (typeof value === 'string' && value.trim()) {
    return value.trim().replace(/^"|"$/g, '') || null;
  }
  if (!value || typeof value !== 'object') {
    return null;
  }
  const bag = value as Record<string, unknown>;
  const token =
    bag['token'] ??
    bag['accessToken'] ??
    bag['jwt'] ??
    bag['access_token'] ??
    bag['Token'] ??
    bag['AccessToken'];
  return typeof token === 'string' && token ? token : null;
}

export function decodeJwt(token: string): Record<string, unknown> {
  try {
    const payload = token.split('.')[1];
    if (!payload) {
      return {};
    }
    const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(normalized)) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export function claim(bag: Record<string, unknown>, ...keys: string[]): unknown {
  for (const key of keys) {
    if (bag[key] != null && bag[key] !== '') {
      return bag[key];
    }
  }
  return undefined;
}

export function mapUserStampCard(row: Record<string, unknown>): UserStampCard {
  return {
    id: asId(row['id']),
    userId: asId(row['userId'] ?? row['userID']),
    stampCardId: asId(row['stampCardId'] ?? row['stampCardID']),
    stamps: Number(row['stamps'] ?? row['currentStamps'] ?? 0),
  };
}

export function mapAppUser(row: Record<string, unknown>): AppUser {
  const name = String(row['name'] ?? row['fullName'] ?? row['userName'] ?? 'عضو');
  return {
    id: asId(row['id']),
    name,
    email: String(row['email'] ?? ''),
    status: String(row['status'] ?? 'active') as AppUser['status'],
    rewardBalance: Number(row['rewardBalance'] ?? row['points'] ?? 0),
    cityId: asId(row['cityId']),
    lastActiveAt: String(row['lastActiveAt'] ?? row['updatedAt'] ?? ''),
  };
}

export function mapTransaction(row: Record<string, unknown>): Transaction {
  const merchantId = asId(row['merchantId'] ?? row['merchantProfileId']);
  return {
    id: asId(row['id']),
    userId: asId(row['userId'] ?? row['userID']),
    merchantId: merchantId || undefined,
    title: String(row['title'] ?? row['description'] ?? row['nameAr'] ?? 'حركة'),
    amount: Number(row['amount'] ?? row['points'] ?? row['value'] ?? 0),
    createdAt: String(row['createdAt'] ?? row['date'] ?? row['createdOn'] ?? ''),
  };
}

export function mapCommunity(row: Record<string, unknown>): Community {
  const nameAr = String(row['nameAr'] ?? row['name'] ?? 'مجموعة');
  return {
    id: asId(row['id']),
    name: String(row['nameEn'] ?? row['name'] ?? nameAr),
    nameAr,
    members: Number(row['members'] ?? row['membersCount'] ?? 0),
    events: Number(row['events'] ?? row['eventsCount'] ?? 0),
    isActive: row['isActive'] !== false,
  };
}

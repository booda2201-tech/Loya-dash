import { HttpErrorResponse } from '@angular/common/http';
import { Observable, of, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  CARD_PATTERN,
  CASHIER_BRANCHES,
  MOBILE_PATTERN,
  VALIDITY_DAYS,
  addDays,
  cairoDate,
  normalizeCardId,
  normalizeMobile,
} from '../config/cashier';
import { BreakfastMember, BreakfastRedemption, CashierSession, RedeemResult } from '../models';

type StoredMember = Omit<BreakfastMember, 'isExpired'>;
type StoredRedemption = BreakfastRedemption & { businessDate: string };

interface Store {
  members: StoredMember[];
  redemptions: StoredRedemption[];
}

const STORE_KEY = 'loya-cashier-mock';

function fail(status: number, code: string, message: string): Observable<never> {
  return throwError(() => new HttpErrorResponse({ status, error: { code, message } }));
}

/**
 * localStorage stand-in for the /Cashier API (see docs/cashier-api.md). It applies the same rules, but the data
 * lives in this browser only, so branches on different devices do not share it.
 */
export class CashierMock {
  login(username: string, password: string): Observable<CashierSession> {
    const account = environment.cashierMockLogin;
    return username.trim().toLowerCase() === account.username && password === account.password
      ? of({ token: 'mock', name: account.name })
      : fail(401, 'INVALID_CREDENTIALS', 'اسم المستخدم أو كلمة المرور غلط.');
  }

  members(): Observable<BreakfastMember[]> {
    const today = cairoDate();
    return of(this.read().members.map((member) => this.present(member, today)));
  }

  register(input: { cardId: string; name: string; mobile: string }): Observable<BreakfastMember> {
    const cardId = normalizeCardId(input.cardId);
    const name = input.name.trim();
    const mobile = normalizeMobile(input.mobile);

    if (!CARD_PATTERN.test(cardId)) {
      return fail(400, 'VALIDATION_ERROR', 'رقم الكارت لازم يبقى بالشكل BH0001.');
    }
    if (name.length < 2) {
      return fail(400, 'VALIDATION_ERROR', 'اكتب اسم العميل.');
    }
    if (!MOBILE_PATTERN.test(mobile)) {
      return fail(400, 'VALIDATION_ERROR', 'رقم الموبايل مش صحيح.');
    }

    const store = this.read();
    if (store.members.some((member) => member.cardId === cardId)) {
      return fail(409, 'CARD_ALREADY_EXISTS', 'رقم الكارت ده متسجّل قبل كده.');
    }

    const today = cairoDate();
    const member: StoredMember = {
      cardId,
      name,
      mobile,
      purchaseDate: today,
      expiryDate: addDays(today, VALIDITY_DAYS),
    };
    store.members.unshift(member);
    this.write(store);
    return of(this.present(member, today));
  }

  update(cardId: string, input: { name: string; mobile: string }): Observable<BreakfastMember> {
    const name = input.name.trim();
    const mobile = normalizeMobile(input.mobile);
    if (name.length < 2) {
      return fail(400, 'VALIDATION_ERROR', 'اكتب اسم العميل.');
    }
    if (!MOBILE_PATTERN.test(mobile)) {
      return fail(400, 'VALIDATION_ERROR', 'رقم الموبايل مش صحيح.');
    }

    const store = this.read();
    const member = store.members.find((item) => item.cardId === normalizeCardId(cardId));
    if (!member) {
      return fail(404, 'MEMBER_NOT_FOUND', 'العميل ده مش موجود.');
    }

    member.name = name;
    member.mobile = mobile;
    this.write(store);
    return of(this.present(member, cairoDate()));
  }

  remove(cardId: string): Observable<void> {
    const store = this.read();
    const id = normalizeCardId(cardId);
    if (!store.members.some((member) => member.cardId === id)) {
      return fail(404, 'MEMBER_NOT_FOUND', 'العميل ده مش موجود.');
    }

    store.members = store.members.filter((member) => member.cardId !== id);
    this.write(store);
    return of(undefined);
  }

  today(): Observable<BreakfastRedemption[]> {
    const today = cairoDate();
    const rows = this.read()
      .redemptions.filter((item) => item.businessDate === today)
      .sort((a, b) => b.redeemedAt.localeCompare(a.redeemedAt))
      .map(({ businessDate, ...redemption }) => redemption);
    return of(rows);
  }

  redeem(cardId: string, branch: string): Observable<RedeemResult> {
    const id = normalizeCardId(cardId);
    if (!CASHIER_BRANCHES.some((item) => item.id === branch)) {
      return fail(400, 'VALIDATION_ERROR', 'الفرع مش معروف.');
    }

    const store = this.read();
    const member = store.members.find((item) => item.cardId === id);
    if (!member) {
      return of(this.rejected('NOT_REGISTERED', id));
    }

    const now = new Date();
    const today = cairoDate(now);
    if (today > member.expiryDate) {
      return of(this.rejected('EXPIRED', id, member));
    }

    const earlier = store.redemptions.find((item) => item.cardId === id && item.businessDate === today);
    if (earlier) {
      return of({ ...this.rejected('ALREADY_USED_TODAY', id, member), branch: earlier.branch, at: earlier.redeemedAt });
    }

    const redemption: StoredRedemption = {
      id: store.redemptions.reduce((max, item) => Math.max(max, item.id), 0) + 1,
      cardId: id,
      customerName: member.name,
      branch,
      redeemedAt: now.toISOString(),
      businessDate: today,
    };
    store.redemptions.push(redemption);
    this.write(store);
    return of({
      status: 'REDEEMED',
      cardId: id,
      customerName: member.name,
      branch,
      at: redemption.redeemedAt,
      expiryDate: member.expiryDate,
    });
  }

  private rejected(status: 'NOT_REGISTERED' | 'EXPIRED' | 'ALREADY_USED_TODAY', cardId: string, member?: StoredMember): RedeemResult {
    return {
      status,
      cardId,
      customerName: member?.name ?? null,
      branch: null,
      at: null,
      expiryDate: member?.expiryDate ?? null,
    };
  }

  private present(member: StoredMember, today: string): BreakfastMember {
    return { ...member, isExpired: today > member.expiryDate };
  }

  private read(): Store {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORE_KEY) ?? '') as Partial<Store>;
      return { members: parsed.members ?? [], redemptions: parsed.redemptions ?? [] };
    } catch {
      return { members: [], redemptions: [] };
    }
  }

  private write(store: Store): void {
    localStorage.setItem(STORE_KEY, JSON.stringify(store));
  }
}

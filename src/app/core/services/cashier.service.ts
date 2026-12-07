import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, of, throwError } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { unwrap, unwrapList } from '../api/loya';
import { BreakfastMember, BreakfastRedemption, CashierSession, RedeemRejection, RedeemResult } from '../models';
import { CashierMock } from './cashier.mock';

/** 200 body of POST /Cashier/redeem. */
interface RedeemedBody {
  cardId: string;
  customerName: string;
  branch: string;
  redeemedAt: string;
  expiryDate: string;
}

/** Error body of POST /Cashier/redeem when a rule rejects the card. */
interface RejectionBody {
  code: RedeemRejection;
  message: string;
  cardId: string;
  customerName?: string;
  expiryDate?: string;
  previousUse?: { branch: string; at: string };
}

const REJECTIONS: RedeemRejection[] = ['NOT_REGISTERED', 'EXPIRED', 'ALREADY_USED_TODAY'];

/**
 * Cashier data access. `environment.cashierMock` switches every method to the localStorage mock;
 * the HTTP branch of each method is the contract described in docs/cashier-api.md.
 */
@Injectable({ providedIn: 'root' })
export class CashierService {
  private readonly base = `${environment.apiUrl}/Cashier`;
  private readonly mock = environment.cashierMock ? new CashierMock() : null;

  constructor(private readonly http: HttpClient) {}

  /** Cashier sign-in, independent from the Loya `/Auth` accounts. */
  login(username: string, password: string): Observable<CashierSession> {
    return (
      this.mock?.login(username, password) ??
      this.http
        .post<unknown>(`${this.base}/login`, { username, password })
        .pipe(map((payload) => unwrap<CashierSession>(payload)))
    );
  }

  members(): Observable<BreakfastMember[]> {
    return (
      this.mock?.members() ??
      this.http.get<unknown>(`${this.base}/members`).pipe(map((payload) => unwrapList<BreakfastMember>(payload)))
    );
  }

  register(input: { cardId: string; name: string; mobile: string }): Observable<BreakfastMember> {
    return (
      this.mock?.register(input) ??
      this.http.post<unknown>(`${this.base}/members`, input).pipe(map((payload) => unwrap<BreakfastMember>(payload)))
    );
  }

  update(cardId: string, input: { name: string; mobile: string }): Observable<BreakfastMember> {
    return (
      this.mock?.update(cardId, input) ??
      this.http
        .put<unknown>(`${this.base}/members/${encodeURIComponent(cardId)}`, input)
        .pipe(map((payload) => unwrap<BreakfastMember>(payload)))
    );
  }

  remove(cardId: string): Observable<void> {
    return this.mock?.remove(cardId) ?? this.http.delete<void>(`${this.base}/members/${encodeURIComponent(cardId)}`);
  }

  today(): Observable<BreakfastRedemption[]> {
    return (
      this.mock?.today() ??
      this.http
        .get<unknown>(`${this.base}/redemptions/today`)
        .pipe(map((payload) => unwrapList<BreakfastRedemption>(payload)))
    );
  }

  /** Resolves with a rejection result for the three card rules; other failures (network, 400, 500) error out. */
  redeem(cardId: string, branch: string): Observable<RedeemResult> {
    return (
      this.mock?.redeem(cardId, branch) ??
      this.http.post<unknown>(`${this.base}/redeem`, { cardId, branch }).pipe(
        map((payload) => {
          const body = unwrap<RedeemedBody>(payload);
          return {
            status: 'REDEEMED',
            cardId: body.cardId,
            customerName: body.customerName,
            branch: body.branch,
            at: body.redeemedAt,
            expiryDate: body.expiryDate,
          } satisfies RedeemResult;
        }),
        catchError((err: unknown) => {
          const rejection = this.rejection(err);
          return rejection ? of(rejection) : throwError(() => err);
        }),
      )
    );
  }

  private rejection(err: unknown): RedeemResult | null {
    const body = err instanceof HttpErrorResponse ? (err.error as Partial<RejectionBody> | null) : null;
    if (!body || !body.code || !REJECTIONS.includes(body.code)) {
      return null;
    }

    return {
      status: body.code,
      cardId: body.cardId ?? '',
      customerName: body.customerName ?? null,
      branch: body.previousUse?.branch ?? null,
      at: body.previousUse?.at ?? null,
      expiryDate: body.expiryDate ?? null,
    };
  }
}

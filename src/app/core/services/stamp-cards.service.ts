import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, forkJoin, of } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import {
  ApiMerchant,
  ApiStampCard,
  asStampCardFromResponse,
  emptyList,
  mapStampCard,
  toApiStampCard,
  unwrapList,
  unwrapOne,
} from '../api/loya';
import { StampCard } from '../models';
import { AuthService } from './auth.service';

@Injectable({ providedIn: 'root' })
export class StampCardsService {
  private readonly base = `${environment.apiUrl}/StampCards`;

  constructor(
    private readonly http: HttpClient,
    private readonly auth: AuthService,
  ) {}

  list(): Observable<StampCard[]> {
    if (this.auth.isMerchant) {
      return this.me();
    }

    return this.http.get<unknown>(`${environment.apiUrl}/Merchants`).pipe(
      switchMap((payload) => {
        const merchants = unwrapList<ApiMerchant>(payload);
        if (!merchants.length) {
          return of([] as StampCard[]);
        }
        return forkJoin(merchants.map((merchant) => this.byMerchant(String(merchant.id)))).pipe(
          map((groups) => groups.flat()),
        );
      }),
      emptyList<StampCard>(),
    );
  }

  me(): Observable<StampCard[]> {
    return this.http.get<unknown>(`${this.base}/me`).pipe(
      map((payload) =>
        unwrapList<ApiStampCard>(payload).map((row) => {
          const card = mapStampCard(row);
          return { ...card, merchantId: this.auth.merchantId || card.merchantId };
        }),
      ),
      catchError(() => (this.auth.merchantId ? this.byMerchant(this.auth.merchantId) : of([] as StampCard[]))),
      emptyList<StampCard>(),
    );
  }

  getById(id: string): Observable<StampCard> {
    return this.http
      .get<unknown>(`${this.base}/${id}`)
      .pipe(map((payload) => mapStampCard(unwrapOne<ApiStampCard>(payload))));
  }

  byMerchant(merchantId: string): Observable<StampCard[]> {
    return this.http.get<unknown>(`${this.base}/merchant/${merchantId}`).pipe(
      map((payload) => unwrapList<ApiStampCard>(payload).map(mapStampCard)),
      emptyList<StampCard>(),
    );
  }

  create(input: Partial<StampCard>): Observable<StampCard> {
    const merchantId = input.merchantId || this.auth.merchantId;
    return this.http
      .post<unknown>(this.base, toApiStampCard(input, merchantId))
      .pipe(map((payload) => asStampCardFromResponse(payload, { ...input, merchantId, kind: 'stamps' })));
  }
}

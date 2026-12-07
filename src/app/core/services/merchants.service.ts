import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import {
  ApiCategory,
  ApiMerchant,
  asMerchantFromResponse,
  categoryLabel,
  emptyList,
  emptyMerchant,
  mapCategory,
  mapMerchant,
  toApiMerchant,
  unwrapList,
  unwrapOne,
} from '../api/loya';
import { Merchant, MerchantCategory } from '../models';
import { AuthService } from './auth.service';

@Injectable({ providedIn: 'root' })
export class MerchantsService {
  private readonly base = `${environment.apiUrl}/Merchants`;

  constructor(
    private readonly http: HttpClient,
    private readonly auth: AuthService,
  ) {}

  list(): Observable<Merchant[]> {
    if (this.auth.isMerchant) {
      return this.me().pipe(
        map((row) => (row.id ? [row] : [])),
        emptyList<Merchant>(),
      );
    }
    return this.http
      .get<unknown>(this.base)
      .pipe(map((payload) => unwrapList<ApiMerchant>(payload).map(mapMerchant)), emptyList<Merchant>());
  }

  getById(id: string): Observable<Merchant> {
    return this.http
      .get<unknown>(`${this.base}/${id}`)
      .pipe(map((payload) => mapMerchant(unwrapOne<ApiMerchant>(payload))));
  }

  me(): Observable<Merchant> {
    return this.http.get<unknown>(`${this.base}/me`).pipe(
      map((payload) => mapMerchant(unwrapOne<ApiMerchant>(payload))),
      catchError(() => of(emptyMerchant())),
    );
  }

  catalog(): Observable<MerchantCategory[]> {
    return this.http.get<unknown>(`${this.base}/categories`).pipe(
      map((payload) =>
        unwrapList<ApiCategory | string>(payload).map((item, index) => {
          if (typeof item === 'string') {
            return { id: String(index + 1), name: item, label: categoryLabel(item) };
          }
          return mapCategory(item);
        }),
      ),
      emptyList<MerchantCategory>(),
    );
  }

  categories(): Observable<string[]> {
    return this.catalog().pipe(map((rows) => rows.map((item) => item.label)));
  }

  createProfile(input: Partial<Merchant>): Observable<Merchant> {
    return this.http
      .post<unknown>(`${this.base}/profile`, toApiMerchant(input))
      .pipe(map((payload) => asMerchantFromResponse(payload, input)));
  }

  updateProfile(input: Partial<Merchant>): Observable<Merchant> {
    return this.http
      .put<unknown>(`${this.base}/profile`, toApiMerchant(input))
      .pipe(map((payload) => asMerchantFromResponse(payload, input)));
  }

  create(input: Partial<Merchant>): Observable<Merchant> {
    return this.createProfile(input);
  }
}

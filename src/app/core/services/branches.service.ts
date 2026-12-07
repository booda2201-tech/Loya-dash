import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, forkJoin, of } from 'rxjs';
import { map, switchMap } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import {
  ApiBranch,
  asBranchFromResponse,
  emptyList,
  mapBranch,
  toApiBranch,
  unwrapList,
  unwrapOne,
} from '../api/loya';
import { Branch } from '../models';
import { AuthService } from './auth.service';
import { MerchantsService } from './merchants.service';

@Injectable({ providedIn: 'root' })
export class BranchesService {
  private readonly base = `${environment.apiUrl}/Branches`;

  constructor(
    private readonly http: HttpClient,
    private readonly auth: AuthService,
    private readonly merchantsApi: MerchantsService,
  ) {}

  list(): Observable<Branch[]> {
    if (this.auth.isMerchant) {
      return this.me();
    }
    return this.listByMerchants();
  }

  me(): Observable<Branch[]> {
    return this.http.get<unknown>(`${this.base}/me`).pipe(
      map((payload) =>
        unwrapList<ApiBranch>(payload).map((row) => {
          const branch = mapBranch(row);
          return { ...branch, merchantId: this.auth.merchantId || branch.merchantId };
        }),
      ),
      emptyList<Branch>(),
    );
  }

  byMerchant(merchantId: string): Observable<Branch[]> {
    return this.http
      .get<unknown>(`${this.base}/merchant/${merchantId}`)
      .pipe(map((payload) => unwrapList<ApiBranch>(payload).map(mapBranch)), emptyList<Branch>());
  }

  nearby(): Observable<Branch[]> {
    return this.http
      .get<unknown>(`${this.base}/nearby`)
      .pipe(map((payload) => unwrapList<ApiBranch>(payload).map(mapBranch)), emptyList<Branch>());
  }

  getById(id: string): Observable<Branch> {
    return this.http.get<unknown>(`${this.base}/${id}`).pipe(
      map((payload) => mapBranch(unwrapOne<ApiBranch>(payload))),
    );
  }

  create(input: Partial<Branch>): Observable<Branch> {
    const merchantId = input.merchantId || this.auth.merchantId;
    return this.http
      .post<unknown>(this.base, toApiBranch(input, merchantId))
      .pipe(map((payload) => asBranchFromResponse(payload, { ...input, merchantId })));
  }

  update(id: string, input: Partial<Branch>): Observable<Branch> {
    const merchantId = input.merchantId || this.auth.merchantId;
    return this.http
      .put<unknown>(`${this.base}/${id}`, toApiBranch({ ...input, id }, merchantId))
      .pipe(map((payload) => asBranchFromResponse(payload, { ...input, id, merchantId })));
  }

  remove(id: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/${id}`);
  }

  private listByMerchants(): Observable<Branch[]> {
    return this.merchantsApi.list().pipe(
      switchMap((merchants) => {
        if (!merchants.length) {
          return of([] as Branch[]);
        }
        return forkJoin(merchants.map((merchant) => this.byMerchant(merchant.id))).pipe(
          map((groups) => groups.flat()),
        );
      }),
      emptyList<Branch>(),
    );
  }
}

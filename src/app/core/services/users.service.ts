import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, of } from 'rxjs';
import { map } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { emptyList, mapAppUser, unwrapList } from '../api/loya';
import { AppUser, Transaction } from '../models';

@Injectable({ providedIn: 'root' })
export class UsersService {
  private readonly base = `${environment.apiUrl}/Users`;

  constructor(private readonly http: HttpClient) {}

  list(): Observable<AppUser[]> {
    return this.http.get<unknown>(this.base).pipe(
      map((payload) => unwrapList<Record<string, unknown>>(payload).map(mapAppUser)),
      emptyList<AppUser>(),
    );
  }

  allTransactions(): Observable<Transaction[]> {
    return of([]);
  }

  transactions(_userId: string): Observable<Transaction[]> {
    return of([]);
  }
}

import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { emptyList, mapUserStampCard, unwrapList } from '../api/loya';
import { UserStampCard } from '../models';

@Injectable({ providedIn: 'root' })
export class UserStampCardsService {
  private readonly base = `${environment.apiUrl}/user-stamp-cards`;

  constructor(private readonly http: HttpClient) {}

  list(): Observable<UserStampCard[]> {
    return this.me();
  }

  me(): Observable<UserStampCard[]> {
    return this.http.get<unknown>(`${this.base}/me`).pipe(
      map((payload) => unwrapList<Record<string, unknown>>(payload).map(mapUserStampCard)),
      emptyList<UserStampCard>(),
    );
  }

  join(stampCardId: string): Observable<UserStampCard> {
    return this.http
      .post<Record<string, unknown>>(`${this.base}/join/${stampCardId}`, {})
      .pipe(map(mapUserStampCard));
  }
}

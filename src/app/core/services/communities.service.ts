import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { emptyList, mapCommunity, unwrapList } from '../api/loya';
import { Community } from '../models';

@Injectable({ providedIn: 'root' })
export class CommunitiesService {
  constructor(private readonly http: HttpClient) {}

  list(): Observable<Community[]> {
    return this.http.get<unknown>(`${environment.apiUrl}/communities`).pipe(
      map((payload) => unwrapList<Record<string, unknown>>(payload).map(mapCommunity)),
      emptyList<Community>(),
    );
  }
}

import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { ApiCity, emptyList, mapCity, toApiCity, unwrap, unwrapList } from '../api/loya';
import { City } from '../models';

@Injectable({ providedIn: 'root' })
export class CitiesService {
  private readonly base = `${environment.apiUrl}/Cities`;

  constructor(private readonly http: HttpClient) {}

  list(): Observable<City[]> {
    return this.http
      .get<unknown>(this.base)
      .pipe(map((payload) => unwrapList<ApiCity>(payload).map(mapCity)), emptyList<City>());
  }

  getById(id: string): Observable<City> {
    return this.http.get<unknown>(`${this.base}/${id}`).pipe(map((payload) => mapCity(unwrap<ApiCity>(payload))));
  }

  create(input: Partial<City>): Observable<City> {
    const body = toApiCity(input);
    return this.http
      .post<unknown>(this.base, body)
      .pipe(map((payload) => this.asCity(payload, { id: '', name: body.nameEn, nameAr: body.nameAr })));
  }

  update(id: string, input: Partial<City>): Observable<City> {
    const body = toApiCity(input);
    return this.http
      .put<unknown>(`${this.base}/${id}`, body)
      .pipe(map((payload) => this.asCity(payload, { id, name: body.nameEn, nameAr: body.nameAr })));
  }

  remove(id: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/${id}`);
  }

  private asCity(payload: unknown, fallback: City): City {
    const row = unwrap<ApiCity>(payload);
    if (row && typeof row === 'object' && (row.nameAr || row.nameEn || row.id != null)) {
      return mapCity({
        id: row.id ?? (Number(fallback.id) || 0),
        nameAr: row.nameAr || fallback.nameAr,
        nameEn: row.nameEn || fallback.name,
      });
    }
    return fallback;
  }
}

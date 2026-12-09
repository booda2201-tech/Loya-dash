import { DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, Subject, debounceTime } from 'rxjs';
import { switchMap } from 'rxjs/operators';
import { asApiError, ApiError } from './api';
import { ListQuery, Page } from './models';
import { SubScopeService } from './scope.service';

export type ScopeUse = { merchant?: boolean; branch?: boolean; dates?: boolean };

/**
 * Server-driven list: search, filters, pagination, loading and error state in one place.
 * Each filter change goes back to page 1 and cancels the request still in flight.
 */
export class PagedList<T> {
  items: T[] = [];
  total = 0;
  page = 1;
  pageSize = 10;
  loading = true;
  error: ApiError | null = null;
  search = '';
  filters: Record<string, string> = {};

  private readonly trigger = new Subject<void>();
  private readonly typing = new Subject<void>();
  private loadedOnce = false;

  constructor(
    private readonly fetch: (query: ListQuery) => Observable<Page<T>>,
    destroyRef: DestroyRef,
    private readonly scope?: SubScopeService,
    private readonly use: ScopeUse = {},
    initialFilters: Record<string, string> = {},
  ) {
    this.filters = { ...initialFilters };
    this.trigger
      .pipe(
        switchMap(() => {
          this.loading = true;
          this.error = null;
          return this.fetch(this.query()).pipe(
            // A failed request must not kill the stream; the error is surfaced on the list instead.
            this.catchInto(),
          );
        }),
        takeUntilDestroyed(destroyRef),
      )
      .subscribe((result) => {
        this.loading = false;
        if (result) {
          this.items = result.items;
          this.total = result.total;
        }
      });

    this.typing.pipe(debounceTime(320), takeUntilDestroyed(destroyRef)).subscribe(() => this.reset());

    if (scope) {
      scope.changes$.pipe(takeUntilDestroyed(destroyRef)).subscribe(() => this.reset());
    }
  }

  get pages(): number {
    return Math.max(1, Math.ceil(this.total / this.pageSize));
  }

  get empty(): boolean {
    return !this.loading && !this.error && this.items.length === 0;
  }

  get filtered(): boolean {
    return !!this.search.trim() || Object.values(this.filters).some((value) => value && value !== 'all');
  }

  start(): void {
    this.loadedOnce = true;
    this.trigger.next();
  }

  reload(): void {
    this.trigger.next();
  }

  reset(): void {
    this.page = 1;
    if (this.loadedOnce) {
      this.trigger.next();
    }
  }

  onSearch(): void {
    this.typing.next();
  }

  setFilter(key: string, value: string): void {
    this.filters = { ...this.filters, [key]: value };
    this.reset();
  }

  goTo(page: number): void {
    this.page = Math.min(Math.max(1, page), this.pages);
    this.trigger.next();
  }

  setPageSize(size: number): void {
    this.pageSize = size;
    this.reset();
  }

  clear(): void {
    this.search = '';
    Object.keys(this.filters).forEach((key) => (this.filters[key] = 'all'));
    this.reset();
  }

  private query(): ListQuery {
    const query: ListQuery = { page: this.page, pageSize: this.pageSize };
    if (this.search.trim()) {
      query.search = this.search.trim();
    }
    Object.entries(this.filters).forEach(([key, value]) => {
      if (value && value !== 'all') {
        query[key] = value;
      }
    });
    if (this.scope) {
      const scoped = this.scope.query();
      if (this.use.merchant !== false && scoped.merchantId) {
        query.merchantId = scoped.merchantId;
      }
      if (this.use.branch && scoped.branchId) {
        query.branchId = scoped.branchId;
      }
      if (this.use.dates) {
        query.from = scoped.from;
        query.to = scoped.to;
      }
    }
    return query;
  }

  private catchInto() {
    return (source: Observable<Page<T>>): Observable<Page<T> | null> =>
      new Observable<Page<T> | null>((subscriber) =>
        source.subscribe({
          next: (value) => subscriber.next(value),
          error: (error: unknown) => {
            this.error = asApiError(error);
            this.items = [];
            this.total = 0;
            subscriber.next(null);
            subscriber.complete();
          },
          complete: () => subscriber.complete(),
        }),
      );
  }
}

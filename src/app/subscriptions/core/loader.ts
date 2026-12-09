import { Observable, Subscription } from 'rxjs';
import { ApiError, asApiError } from './api';

/** One request with loading / error state. Starting a new run cancels the previous one. */
export class Loader<T> {
  data: T | null = null;
  loading = false;
  error: ApiError | null = null;
  private sub?: Subscription;

  run(source: Observable<T>, onDone?: (data: T) => void): void {
    this.sub?.unsubscribe();
    this.loading = true;
    this.error = null;
    this.sub = source.subscribe({
      next: (value) => {
        this.data = value;
        this.loading = false;
        onDone?.(value);
      },
      error: (error: unknown) => {
        this.error = asApiError(error);
        this.loading = false;
      },
    });
  }

  clear(): void {
    this.sub?.unsubscribe();
    this.data = null;
    this.error = null;
    this.loading = false;
  }

  destroy(): void {
    this.sub?.unsubscribe();
  }
}

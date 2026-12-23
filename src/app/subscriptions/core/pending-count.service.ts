import { Injectable } from '@angular/core';
import { SubscriptionsApi } from './api';
import { SubSessionService } from './session.service';

/** Live count of pending subscription requests. Null until the first successful read. */
@Injectable()
export class PendingCountService {
  count: number | null = null;
  private seq = 0;

  constructor(
    private readonly api: SubscriptionsApi,
    private readonly session: SubSessionService,
  ) {}

  refresh(): void {
    if (!this.session.isCashier) {
      this.count = null;
      return;
    }
    const seq = ++this.seq;
    this.api.pendingPayments({ page: 1, pageSize: 1 }).subscribe({
      next: (page) => {
        if (seq === this.seq) this.count = page.total;
      },
      error: () => {
        if (seq === this.seq) this.count = null;
      },
    });
  }
}

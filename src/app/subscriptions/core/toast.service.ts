import { Injectable } from '@angular/core';

export type ToastTone = 'success' | 'error' | 'info' | 'warn';

export interface Toast {
  id: number;
  tone: ToastTone;
  text: string;
}

@Injectable()
export class ToastService {
  toasts: Toast[] = [];
  private seq = 0;

  show(text: string, tone: ToastTone = 'info', ms = 4800): void {
    const id = ++this.seq;
    this.toasts = [...this.toasts, { id, tone, text }];
    window.setTimeout(() => this.dismiss(id), ms);
  }

  success(text: string): void {
    this.show(text, 'success');
  }

  error(text: string): void {
    this.show(text, 'error', 7000);
  }

  dismiss(id: number): void {
    this.toasts = this.toasts.filter((toast) => toast.id !== id);
  }
}

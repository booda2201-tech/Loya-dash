import { Injectable } from '@angular/core';
import { AppUser, Branch, Merchant, StampCard, Transaction, UserStampCard } from '../models';
import { AuthService } from './auth.service';

@Injectable({ providedIn: 'root' })
export class ScopeService {
  constructor(private readonly auth: AuthService) {}

  merchants(rows: Merchant[]): Merchant[] {
    if (this.auth.isMerchant) {
      const merchantId = this.auth.merchantId;
      if (!merchantId) {
        return rows;
      }
      const scoped = rows.filter((item) => item.id === merchantId);
      return scoped.length ? scoped : rows;
    }
    return rows;
  }

  branches(rows: Branch[]): Branch[] {
    if (this.auth.isAdmin) {
      return rows;
    }
    const merchantId = this.auth.merchantId;
    if (!merchantId) {
      return rows;
    }
    const scoped = rows.filter((item) => !item.merchantId || item.merchantId === merchantId);
    return scoped.length ? scoped : rows;
  }

  stampCards(rows: StampCard[]): StampCard[] {
    if (this.auth.isAdmin) {
      return rows;
    }
    const merchantId = this.auth.merchantId;
    if (!merchantId) {
      return rows;
    }
    const scoped = rows.filter((item) => !item.merchantId || item.merchantId === merchantId);
    return scoped.length ? scoped : rows;
  }

  transactions(rows: Transaction[]): Transaction[] {
    if (this.auth.isAdmin) {
      return rows;
    }
    return rows.filter((item) => item.merchantId === this.auth.merchantId);
  }

  wallets(rows: UserStampCard[], cards: StampCard[]): UserStampCard[] {
    if (this.auth.isAdmin) {
      return rows;
    }
    const cardIds = new Set(this.stampCards(cards).map((card) => card.id));
    return rows.filter((item) => cardIds.has(item.stampCardId));
  }

  customers(users: AppUser[], cards: StampCard[], wallets: UserStampCard[], txs: Transaction[] = []): AppUser[] {
    if (this.auth.isAdmin) {
      return users;
    }
    const ids = new Set(this.wallets(wallets, cards).map((item) => item.userId));
    this.transactions(txs).forEach((item) => ids.add(item.userId));
    return users.filter((item) => ids.has(item.id));
  }
}

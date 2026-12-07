import { AfterViewInit, Component, DestroyRef, ElementRef, OnDestroy, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { gsap } from 'gsap';
import { forkJoin } from 'rxjs';
import { Merchant, StampCard, Transaction } from '../../core/models';
import { AuthService } from '../../core/services/auth.service';
import { MerchantsService } from '../../core/services/merchants.service';
import { ScopeService } from '../../core/services/scope.service';
import { StampCardsService } from '../../core/services/stamp-cards.service';
import { UsersService } from '../../core/services/users.service';
import { UserStampCardsService } from '../../core/services/user-stamp-cards.service';

interface WatchRow {
  title: string;
  ticker: string;
  mark: string;
  amount: number;
  up: boolean;
}

@Component({
  selector: 'app-dashboard',
  templateUrl: './dashboard.component.html',
  styleUrls: ['./dashboard.component.scss'],
})
export class DashboardComponent implements OnInit, AfterViewInit, OnDestroy {
  loading = true;
  holding = 0;
  partners: Merchant[] = [];
  cards: StampCard[] = [];
  memberCount = 0;
  orders: Transaction[] = [];
  lens: 'all' | 'stores' | 'moves' = 'all';
  watchFilter: 'all' | 'in' | 'out' = 'all';

  private motion?: gsap.Context;

  constructor(
    readonly auth: AuthService,
    private readonly scope: ScopeService,
    private readonly merchantsApi: MerchantsService,
    private readonly stampCardsApi: StampCardsService,
    private readonly usersApi: UsersService,
    private readonly userCardsApi: UserStampCardsService,
    private readonly destroyRef: DestroyRef,
    private readonly host: ElementRef<HTMLElement>,
  ) {}

  get firstName(): string {
    return this.auth.user?.name.split(' ')[0] ?? '';
  }

  get activeStores(): number {
    return this.partners.filter((item) => item.isActive).length;
  }

  get activeCards(): number {
    return this.cards.filter((item) => item.isActive).length;
  }

  get storePct(): number {
    return this.pct(this.activeStores, this.partners.length);
  }

  get cardPct(): number {
    return this.pct(this.activeCards, this.cards.length);
  }

  get watchRows(): WatchRow[] {
    return this.orders
      .filter((order) => {
        if (this.watchFilter === 'in') {
          return order.amount > 0;
        }
        if (this.watchFilter === 'out') {
          return order.amount < 0;
        }
        return true;
      })
      .slice(0, 6)
      .map((order) => {
        const partner = this.partners.find((item) => item.id === order.merchantId);
        const title = partner?.nameAr ?? order.title;
        return {
          title,
          ticker: (partner?.name ?? 'LOYA').slice(0, 4).toUpperCase(),
          mark: title.charAt(0) || 'ل',
          amount: order.amount,
          up: order.amount > 0,
        };
      });
  }

  ngOnInit(): void {
    forkJoin({
      merchants: this.merchantsApi.list(),
      cards: this.stampCardsApi.list(),
      users: this.usersApi.list(),
      orders: this.usersApi.allTransactions(),
      walletsHeld: this.userCardsApi.list(),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ merchants, cards, users, orders, walletsHeld }) => {
        const scopedMerchants = this.scope.merchants(merchants);
        const scopedCards = this.scope.stampCards(cards);
        const scopedOrders = this.scope.transactions(orders);
        const customers = this.scope.customers(users, scopedCards, walletsHeld, scopedOrders);
        this.partners = scopedMerchants;
        this.cards = scopedCards;
        this.orders = scopedOrders;
        this.memberCount = customers.length;
        this.holding = customers.reduce((sum, user) => sum + user.rewardBalance, 0);
        this.loading = false;
      });
  }

  ngAfterViewInit(): void {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    this.motion = gsap.context(() => {
      gsap.from('.bento > *', {
        y: 22,
        autoAlpha: 0,
        duration: 0.7,
        ease: 'power3.out',
        stagger: 0.08,
        clearProps: 'all',
      });
    }, this.host.nativeElement);
  }

  ngOnDestroy(): void {
    this.motion?.revert();
  }

  private pct(part: number, total: number): number {
    return total ? Math.round((part / total) * 100) : 0;
  }
}

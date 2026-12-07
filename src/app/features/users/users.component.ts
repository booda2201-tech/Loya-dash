import { Component, OnInit } from '@angular/core';
import { forkJoin } from 'rxjs';
import { pageMetaFor } from '../../core/config/navigation';
import { AppUser, City, PageMeta, Transaction } from '../../core/models';
import { AuthService } from '../../core/services/auth.service';
import { CitiesService } from '../../core/services/cities.service';
import { ScopeService } from '../../core/services/scope.service';
import { StampCardsService } from '../../core/services/stamp-cards.service';
import { UserStampCardsService } from '../../core/services/user-stamp-cards.service';
import { UsersService } from '../../core/services/users.service';

@Component({
  selector: 'app-users',
  templateUrl: './users.component.html',
  styleUrls: ['./users.component.scss'],
})
export class UsersComponent implements OnInit {
  members: AppUser[] = [];
  cities: City[] = [];
  orders: Transaction[] = [];
  selectedId = '';
  meta: PageMeta = pageMetaFor('/users', null);

  constructor(
    readonly auth: AuthService,
    private readonly scope: ScopeService,
    private readonly usersApi: UsersService,
    private readonly citiesApi: CitiesService,
    private readonly stampCardsApi: StampCardsService,
    private readonly userCardsApi: UserStampCardsService,
  ) {}

  ngOnInit(): void {
    this.meta = pageMetaFor('/users', this.auth.user?.role ?? null);
    forkJoin({
      members: this.usersApi.list(),
      cities: this.citiesApi.list(),
      orders: this.usersApi.allTransactions(),
      cards: this.stampCardsApi.list(),
      wallets: this.userCardsApi.list(),
    }).subscribe(({ members, cities, orders, cards, wallets }) => {
      const scopedOrders = this.scope.transactions(orders);
      this.members = this.scope.customers(members, cards, wallets, scopedOrders);
      this.cities = cities;
      this.orders = scopedOrders;
      this.selectedId = this.members[0]?.id ?? '';
    });
  }

  get selected(): AppUser | undefined {
    return this.members.find((item) => item.id === this.selectedId);
  }

  get selectedOrders(): Transaction[] {
    return this.orders.filter((item) => item.userId === this.selectedId);
  }

  cityName(cityId: string): string {
    return this.cities.find((city) => city.id === cityId)?.nameAr ?? cityId;
  }
}

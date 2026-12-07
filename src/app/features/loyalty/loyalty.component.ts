import { Component, OnInit } from '@angular/core';
import { forkJoin } from 'rxjs';
import { apiMessage } from '../../core/api/loya';
import { pageMetaFor } from '../../core/config/navigation';
import { Merchant, PageMeta, StampCard, UserStampCard } from '../../core/models';
import { AuthService } from '../../core/services/auth.service';
import { MerchantsService } from '../../core/services/merchants.service';
import { ScopeService } from '../../core/services/scope.service';
import { StampCardsService } from '../../core/services/stamp-cards.service';
import { UserStampCardsService } from '../../core/services/user-stamp-cards.service';

@Component({
  selector: 'app-loyalty',
  templateUrl: './loyalty.component.html',
  styleUrls: ['./loyalty.component.scss'],
})
export class LoyaltyComponent implements OnInit {
  cards: StampCard[] = [];
  wallets: UserStampCard[] = [];
  partners: Merchant[] = [];
  meta: PageMeta = pageMetaFor('/loyalty', null);
  saving = false;
  formError = '';
  draft: Partial<StampCard> = this.emptyDraft();

  constructor(
    readonly auth: AuthService,
    private readonly scope: ScopeService,
    private readonly stampCardsApi: StampCardsService,
    private readonly userCardsApi: UserStampCardsService,
    private readonly merchantsApi: MerchantsService,
  ) {}

  ngOnInit(): void {
    this.meta = pageMetaFor('/loyalty', this.auth.user?.role ?? null);
    this.reload();
  }

  partnerName(merchantId: string): string {
    return this.partners.find((item) => item.id === merchantId)?.nameAr ?? merchantId;
  }

  filled(card: StampCard): number {
    return this.wallets.find((item) => item.stampCardId === card.id)?.stamps ?? 0;
  }

  addCard(): void {
    if (!this.draft.titleAr) {
      this.formError = 'اسم البرنامج مطلوب.';
      return;
    }
    this.saving = true;
    this.formError = '';
    this.stampCardsApi
      .create({
        ...this.draft,
        merchantId: this.auth.merchantId,
      })
      .subscribe({
        next: (card) => {
          this.cards = [card, ...this.cards];
          this.draft = this.emptyDraft();
          this.saving = false;
        },
        error: (err) => {
          this.saving = false;
          this.formError = apiMessage(err, 'تعذر حفظ البرنامج. راجع البيانات وحاول مرة أخرى.');
        },
      });
  }

  private reload(): void {
    forkJoin({
      cards: this.stampCardsApi.list(),
      wallets: this.userCardsApi.list(),
      partners: this.merchantsApi.list(),
    }).subscribe(({ cards, wallets, partners }) => {
      this.cards = this.scope.stampCards(cards);
      this.wallets = this.scope.wallets(wallets, cards);
      this.partners = this.scope.merchants(partners);
    });
  }

  private emptyDraft(): Partial<StampCard> {
    return {
      titleAr: '',
      title: '',
      reward: '',
      rewardEn: '',
      descriptionAr: '',
      stampsRequired: 8,
      isActive: true,
      kind: 'stamps',
    };
  }
}

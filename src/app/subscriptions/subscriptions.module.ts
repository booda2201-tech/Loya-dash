import { NgModule } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterModule, Routes } from '@angular/router';
import { environment } from '../../environments/environment';
import { SharedModule } from '../shared/shared.module';
import { ActionsPipe, SubActionRunner } from './core/actions';
import { SubscriptionsApi } from './core/api';
import { CanDirective } from './core/can.directive';
import { DialogService } from './core/dialog.service';
import { subAccessGuard, subPermissionGuard } from './core/guards';
import { SubLookupsService } from './core/lookups.service';
import { SubscriptionsHttpApi } from './core/http-api';
import { SubscriptionsMockApi } from './core/mock/mock-api';
import { SubOpsService } from './core/ops.service';
import { PendingCountService } from './core/pending-count.service';
import { LocPipe, MoneyPipe, SDatePipe, SDateTimePipe, SNumPipe, StatusTextPipe, TPipe } from './core/pipes';
import { SubScopeService } from './core/scope.service';
import { SubSessionService } from './core/session.service';
import { ToastService } from './core/toast.service';
import { ActivatePageComponent } from './pages/activate/activate.component';
import { BatchesPageComponent } from './pages/batches/batches.component';
import { BranchesPageComponent } from './pages/branches/branches.component';
import { CustomerHistoryComponent, CustomerHomeComponent, CustomerProfileComponent, ExplorePageComponent } from './pages/customer/customer.pages';
import { MemberQrComponent, MyCardDetailPageComponent, MyCardsPageComponent, PassCardComponent } from './pages/my-cards/my-cards.components';
import { CardsPageComponent } from './pages/cards/cards.component';
import { CashiersPageComponent } from './pages/cashiers/cashiers.component';
import { MerchantsPageComponent } from './pages/merchants/merchants.component';
import { MerchantDetailPageComponent, MerchantProfilePageComponent } from './pages/merchants/merchant-account.component';
import { CustomerDetailPageComponent, CustomersPageComponent } from './pages/customers/customers.components';
import { ErrorPageComponent } from './pages/error/error-page.component';
import { AdminOverviewComponent, CashierOverviewComponent, OverviewPageComponent } from './pages/overview/overview.components';
import { PaymentsPageComponent } from './pages/payments/payments.components';
import { CategoriesPageComponent } from './pages/categories/categories.component';
import { OffersPageComponent } from './pages/offers/offers.component';
import { PlansPageComponent } from './pages/plans/plans.component';
import { SharedGroupsPageComponent } from './pages/shared/shared.component';
import { AuditPageComponent, PhoneReviewPageComponent, RedemptionsPageComponent, TransactionsPageComponent } from './pages/records/records.components';
import { RenewPageComponent } from './pages/renew/renew.component';
import { ReportsPageComponent } from './pages/reports/reports.component';
import { ScanPageComponent } from './pages/scan/scan.component';
import { PendingRequestsPageComponent } from './pages/pending/pending.component';
import { SubscriptionDetailPageComponent, SubscriptionsPageComponent } from './pages/subscriptions/subscriptions.components';
import { SubShellComponent } from './shell/shell.component';
import { InfoTipComponent, PageHeadComponent, ModalComponent, StatCardComponent, StateViewComponent, StatusBadgeComponent } from './ui/basic.components';
import { BenefitCardComponent, BenefitsEditorComponent, ImagePickComponent, ImagePreviewComponent, PlanBenefitsComponent } from './ui/benefits.components';
import { ContentBrowserComponent, ContentCardComponent, MembershipContentComponent, PlanContentComponent } from './ui/content.components';
import {
  CapsuleBarsComponent,
  CompareChartComponent,
  LineChartComponent,
  RatioStripComponent,
  SparklineComponent,
  StatusRingComponent,
  TickedGaugeComponent,
} from './ui/charts.component';
import { ColumnToggleComponent, FilterPillsComponent, IdentCellComponent, ViewStyleSwitchComponent } from './ui/luxe.components';
import { CountUpDirective, SlideIndicatorDirective } from './ui/motion.directives';
import { OverlaysComponent } from './ui/dialogs.component';
import { FinderComponent } from './ui/finder.component';
import { SxIconComponent } from './ui/icon.component';
import { ActionMenuComponent } from './ui/menu.component';
import { QrScannerComponent } from './ui/qr-scanner.component';
import { ScopeBarComponent } from './ui/scope-bar.component';
import { DataTableComponent } from './ui/table.component';
import { SheetDragDirective } from './ui/sheet-drag.directive';
import { TableLabelsDirective } from './ui/table-labels.directive';

const guarded = (perm: string | string[], title: string, extra: Record<string, unknown> = {}) => ({
  canActivate: [subPermissionGuard],
  data: { perm, title, ...extra },
});

const routes: Routes = [
  // Outside the shell on purpose: the shell itself needs a working session, this page explains when there is none.
  { path: 'error', component: ErrorPageComponent, data: { code: 'UNKNOWN', standalone: true } },
  {
    path: '',
    component: SubShellComponent,
    canActivate: [subAccessGuard],
    children: [
      { path: '', pathMatch: 'full', component: OverviewPageComponent, ...guarded(['overview.admin', 'overview.cashier', 'customer.cards'], 'nav.overview', { customerTitle: 'nav.home' }) },
      { path: 'scan', component: ScanPageComponent, ...guarded('scan.use', 'nav.scan', { cashierTitle: 'nav.scanRedeem' }) },
      { path: 'activate', component: ActivatePageComponent, ...guarded('cashier.activate', 'nav.activate') },
      { path: 'pending', component: PendingRequestsPageComponent, ...guarded('payments.confirm', 'nav.pending') },
      { path: 'renew', component: RenewPageComponent, ...guarded('cashier.renew', 'nav.renew') },
      { path: 'transactions', component: TransactionsPageComponent, ...guarded('cashier.transactions', 'nav.transactions') },
      { path: 'customers', component: CustomersPageComponent, ...guarded(['customers.list', 'customers.lookup'], 'nav.customers', { cashierTitle: 'nav.lookup' }) },
      { path: 'customers/:id', component: CustomerDetailPageComponent, ...guarded('customers.list', 'nav.customers') },
      { path: 'plans', component: PlansPageComponent, ...guarded('plans.view', 'nav.plans', { cashierTitle: 'nav.availablePlans' }) },
      { path: 'offers', component: OffersPageComponent, ...guarded('plans.manage', 'nav.offers') },
      { path: 'categories', component: CategoriesPageComponent, ...guarded('plans.manage', 'nav.categories') },
      { path: 'shared-groups', component: SharedGroupsPageComponent, ...guarded('plans.manage', 'nav.shared') },
      { path: 'subscriptions', component: SubscriptionsPageComponent, ...guarded('subscriptions.list', 'nav.subscriptions') },
      { path: 'subscriptions/:id', component: SubscriptionDetailPageComponent, ...guarded('subscriptions.list', 'nav.subscriptions') },
      { path: 'cards', component: CardsPageComponent, ...guarded('cards.list', 'nav.cards') },
      { path: 'batches', component: BatchesPageComponent, ...guarded('batches.manage', 'nav.batches') },
      { path: 'payments', component: PaymentsPageComponent, ...guarded('payments.list', 'nav.payments') },
      { path: 'redemptions', component: RedemptionsPageComponent, ...guarded('redemptions.list', 'nav.redemptions') },
      { path: 'merchants', component: MerchantsPageComponent, ...guarded('merchants.view', 'nav.merchants') },
      { path: 'merchants/:id', component: MerchantDetailPageComponent, ...guarded('merchants.view', 'merchants.details') },
      { path: 'merchant-profile', component: MerchantProfilePageComponent, ...guarded('plans.manage', 'merchants.profile') },
      { path: 'branches', component: BranchesPageComponent, ...guarded('branches.manage', 'nav.branches') },
      { path: 'cashiers', component: CashiersPageComponent, ...guarded('cashiers.manage', 'nav.cashiers') },
      { path: 'explore', component: ExplorePageComponent, ...guarded('customer.cards', 'nav.explore') },
      { path: 'history', component: CustomerHistoryComponent, ...guarded('customer.cards', 'nav.history') },
      { path: 'profile', component: CustomerProfileComponent, ...guarded('customer.cards', 'nav.profile') },
      { path: 'my-cards', component: MyCardsPageComponent, ...guarded('customer.cards', 'nav.myCards') },
      { path: 'my-cards/:id', component: MyCardDetailPageComponent, ...guarded('customer.cards', 'nav.myCards') },
      { path: 'reports', component: ReportsPageComponent, ...guarded('reports.view', 'nav.reports') },
      { path: 'reports/:type', component: ReportsPageComponent, ...guarded('reports.view', 'nav.reports') },
      { path: 'audit', component: AuditPageComponent, ...guarded('audit.view', 'nav.audit') },
      { path: 'phone-review', component: PhoneReviewPageComponent, ...guarded('phones.review', 'nav.phoneReview') },
      { path: 'forbidden', component: ErrorPageComponent, data: { code: 'FORBIDDEN', title: 'state.FORBIDDEN.title' } },
      { path: '**', component: ErrorPageComponent, data: { code: 'NOT_FOUND', title: 'state.NOT_FOUND.title' } },
    ],
  },
];

@NgModule({
  declarations: [
    // shell + shared UI
    SubShellComponent,
    SxIconComponent,
    PageHeadComponent,
    InfoTipComponent,
    StatusBadgeComponent,
    StatCardComponent,
    StateViewComponent,
    ModalComponent,
    DataTableComponent,
    TableLabelsDirective,
    SheetDragDirective,
    ScopeBarComponent,
    OverlaysComponent,
    QrScannerComponent,
    FinderComponent,
    LineChartComponent,
    CompareChartComponent,
    StatusRingComponent,
    TickedGaugeComponent,
    CapsuleBarsComponent,
    SparklineComponent,
    RatioStripComponent,
    IdentCellComponent,
    FilterPillsComponent,
    ColumnToggleComponent,
    ViewStyleSwitchComponent,
    CountUpDirective,
    SlideIndicatorDirective,
    ActionMenuComponent,
    BenefitCardComponent,
    PlanBenefitsComponent,
    PlanContentComponent,
    ContentCardComponent,
    ContentBrowserComponent,
    MembershipContentComponent,
    BenefitsEditorComponent,
    ImagePreviewComponent,
    ImagePickComponent,
    MemberQrComponent,
    PassCardComponent,
    // helpers
    TPipe,
    StatusTextPipe,
    LocPipe,
    SNumPipe,
    MoneyPipe,
    SDatePipe,
    SDateTimePipe,
    ActionsPipe,
    CanDirective,
    // pages
    OverviewPageComponent,
    AdminOverviewComponent,
    CashierOverviewComponent,
    PlansPageComponent,
    OffersPageComponent,
    CategoriesPageComponent,
    SharedGroupsPageComponent,
    CardsPageComponent,
    BatchesPageComponent,
    SubscriptionsPageComponent,
    SubscriptionDetailPageComponent,
    CustomersPageComponent,
    CustomerDetailPageComponent,
    ScanPageComponent,
    PendingRequestsPageComponent,
    ActivatePageComponent,
    RenewPageComponent,
    PaymentsPageComponent,
    RedemptionsPageComponent,
    TransactionsPageComponent,
    MerchantsPageComponent,
    MerchantDetailPageComponent,
    MerchantProfilePageComponent,
    CashiersPageComponent,
    BranchesPageComponent,
    MyCardsPageComponent,
    CustomerHomeComponent,
    ExplorePageComponent,
    CustomerHistoryComponent,
    CustomerProfileComponent,
    MyCardDetailPageComponent,
    ReportsPageComponent,
    AuditPageComponent,
    PhoneReviewPageComponent,
    ErrorPageComponent,
  ],
  imports: [SharedModule, FormsModule, RouterModule.forChild(routes)],
  providers: [
    // Swap point: replace the mock with an HTTP implementation once the Backend contract is final.
    { provide: SubscriptionsApi, useClass: environment.subscriptionMock ? SubscriptionsMockApi : SubscriptionsHttpApi },
    SubSessionService,
    SubScopeService,
    SubLookupsService,
    DialogService,
    ToastService,
    SubOpsService,
    SubActionRunner,
    PendingCountService,
  ],
})
export class SubscriptionsModule {}

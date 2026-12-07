import { ChangeDetectorRef, Component, ElementRef, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { forkJoin } from 'rxjs';
import { apiMessage } from '../../core/api/loya';
import {
  CARD_PATTERN,
  CASHIER_BRANCHES,
  MOBILE_PATTERN,
  branchLabel,
  cairoDay,
  cairoTime,
  cardIdFromScan,
  nextCardId,
  normalizeCardId,
  normalizeMobile,
  toLatinDigits,
} from '../../core/config/cashier';
import { pageMetaFor } from '../../core/config/navigation';
import { BreakfastMember, BreakfastRedemption, PageMeta, RedeemResult } from '../../core/models';
import { CashierService } from '../../core/services/cashier.service';

interface BarcodeReader {
  detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>;
}

type BarcodeReaderCtor = new () => BarcodeReader;

const BRANCH_KEY = 'loya-cashier-branch';
const SCAN_INTERVAL_MS = 300;

@Component({
  selector: 'app-cashier',
  templateUrl: './cashier.component.html',
  styleUrls: ['./cashier.component.scss'],
})
export class CashierComponent implements OnInit, OnDestroy {
  @ViewChild('formCard') private formCard?: ElementRef<HTMLElement>;
  @ViewChild('redeemInput') private redeemInput?: ElementRef<HTMLInputElement>;
  @ViewChild('video') private video?: ElementRef<HTMLVideoElement>;

  readonly branches = CASHIER_BRANCHES;
  readonly label = branchLabel;
  readonly time = cairoTime;
  readonly day = cairoDay;
  readonly canScan = !!this.readerCtor && !!navigator.mediaDevices?.getUserMedia;

  readonly meta: PageMeta = pageMetaFor('/cashier', null);
  branch = this.savedBranch();

  members: BreakfastMember[] = [];
  redemptions: BreakfastRedemption[] = [];
  loading = true;
  loadError = '';
  query = '';

  redeemCard = '';
  redeeming = false;
  redeemError = '';
  result: RedeemResult | null = null;

  scanning = false;
  scanError = '';
  private stream: MediaStream | null = null;
  private scanTimer = 0;
  private reading = false;

  name = '';
  mobile = '';
  cardId = '';
  editingId: string | null = null;
  pendingId = '';
  saving = false;
  formError = '';
  notice = '';

  constructor(
    private readonly api: CashierService,
    private readonly cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.load();
  }

  ngOnDestroy(): void {
    this.stopScan();
  }

  get editing(): boolean {
    return !!this.editingId;
  }

  get visibleMembers(): BreakfastMember[] {
    const needle = this.needle;
    return needle
      ? this.members.filter((m) => `${m.name} ${m.mobile} ${m.cardId}`.toLowerCase().includes(needle))
      : this.members;
  }

  get visibleRedemptions(): BreakfastRedemption[] {
    const needle = this.needle;
    return needle
      ? this.redemptions.filter((r) => `${r.customerName} ${r.cardId}`.toLowerCase().includes(needle))
      : this.redemptions;
  }

  selectBranch(id: string): void {
    this.branch = id;
    localStorage.setItem(BRANCH_KEY, id);
  }

  load(): void {
    this.loading = true;
    this.loadError = '';
    forkJoin({ members: this.api.members(), redemptions: this.api.today() }).subscribe({
      next: ({ members, redemptions }) => {
        this.members = members;
        this.redemptions = redemptions;
        this.loading = false;
        if (!this.editing && !this.cardId) {
          this.cardId = nextCardId(members.map((m) => m.cardId));
        }
      },
      error: (err) => {
        this.loading = false;
        this.loadError = apiMessage(err, 'تعذّر تحميل البيانات. اتأكد من النت وجرّب تاني.');
      },
    });
  }

  refreshToday(): void {
    this.api.today().subscribe((redemptions) => (this.redemptions = redemptions));
  }

  redeem(): void {
    const cardId = normalizeCardId(this.redeemCard);
    if (this.redeeming) {
      return;
    }
    if (!cardId) {
      this.redeemError = 'اكتب رقم الكارت الأول.';
      return;
    }

    this.redeeming = true;
    this.redeemError = '';
    this.result = null;
    this.api.redeem(cardId, this.branch).subscribe({
      next: (result) => {
        this.redeeming = false;
        this.result = result;
        if (result.status === 'REDEEMED') {
          this.redeemCard = '';
          this.refreshToday();
        } else {
          this.redeemCard = cardId;
        }
        this.focusRedeem();
      },
      error: (err) => {
        this.redeeming = false;
        this.redeemError = apiMessage(err, 'الفطار ماتسجّلش. اتأكد من النت وجرّب تاني.');
        this.focusRedeem();
      },
    });
  }

  headline(result: RedeemResult): string {
    switch (result.status) {
      case 'REDEEMED':
        return 'تم تسجيل الفطار';
      case 'ALREADY_USED_TODAY':
        return 'الكارت اتستخدم النهارده';
      case 'EXPIRED':
        return 'الكارت منتهي';
      default:
        return 'الكارت ده مش مسجّل';
    }
  }

  detail(result: RedeemResult): string {
    switch (result.status) {
      case 'REDEEMED':
        return `${branchLabel(result.branch)} · ${cairoTime(result.at)}`;
      case 'ALREADY_USED_TODAY':
        return `اتستخدم في ${branchLabel(result.branch)} الساعة ${cairoTime(result.at)}`;
      case 'EXPIRED':
        return `انتهى يوم ${cairoDay(result.expiryDate)}`;
      default:
        return 'اتأكد من الرقم أو سجّل العميل من الفورم.';
    }
  }

  async startScan(): Promise<void> {
    const Reader = this.readerCtor;
    if (!Reader || this.scanning) {
      return;
    }

    this.scanError = '';
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
    } catch {
      this.scanError = 'الكاميرا ماتفتحتش. اسمح بالصلاحية أو اكتب الرقم بإيدك.';
      return;
    }

    this.scanning = true;
    this.cdr.detectChanges();
    const video = this.video?.nativeElement;
    if (!video) {
      this.stopScan();
      return;
    }

    try {
      video.srcObject = this.stream;
      await video.play();
    } catch {
      this.stopScan();
      this.scanError = 'الكاميرا ماتفتحتش. اسمح بالصلاحية أو اكتب الرقم بإيدك.';
      return;
    }

    const reader = new Reader();
    this.scanTimer = window.setInterval(() => void this.readFrame(reader, video), SCAN_INTERVAL_MS);
  }

  stopScan(): void {
    window.clearInterval(this.scanTimer);
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    this.scanning = false;
    this.reading = false;
    if (this.video) {
      this.video.nativeElement.srcObject = null;
    }
  }

  save(): void {
    const name = this.name.trim();
    const mobile = normalizeMobile(this.mobile);
    const cardId = normalizeCardId(this.cardId);
    this.notice = '';

    if (name.length < 2) {
      this.formError = 'اكتب اسم العميل.';
      return;
    }
    if (!MOBILE_PATTERN.test(mobile)) {
      this.formError = 'رقم الموبايل مش صحيح.';
      return;
    }
    if (!this.editing && !CARD_PATTERN.test(cardId)) {
      this.formError = 'رقم الكارت لازم يبقى بالشكل BH0001.';
      return;
    }

    this.saving = true;
    this.formError = '';

    if (this.editingId) {
      this.api.update(this.editingId, { name, mobile }).subscribe({
        next: (member) => {
          this.members = this.members.map((item) => (item.cardId === member.cardId ? member : item));
          this.notice = `اتحدّثت بيانات ${member.name}.`;
          this.finishSave();
        },
        error: (err) => this.failSave(err, 'تعذّر حفظ التعديل.'),
      });
      return;
    }

    this.api.register({ cardId, name, mobile }).subscribe({
      next: (member) => {
        this.members = [member, ...this.members];
        this.notice = `اتسجّل ${member.name} والكارت ساري لحد ${cairoDay(member.expiryDate)}.`;
        this.finishSave();
      },
      error: (err) => this.failSave(err, 'تعذّر تسجيل العميل.'),
    });
  }

  edit(member: BreakfastMember): void {
    this.editingId = member.cardId;
    this.name = member.name;
    this.mobile = member.mobile;
    this.cardId = member.cardId;
    this.formError = '';
    this.notice = '';
    this.pendingId = '';
    this.formCard?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  cancel(): void {
    this.editingId = null;
    this.name = '';
    this.mobile = '';
    this.cardId = nextCardId(this.members.map((m) => m.cardId));
    this.formError = '';
    this.pendingId = '';
  }

  askRemove(member: BreakfastMember, event: Event): void {
    event.stopPropagation();
    this.pendingId = member.cardId;
  }

  confirmRemove(member: BreakfastMember, event: Event): void {
    event.stopPropagation();
    this.api.remove(member.cardId).subscribe({
      next: () => {
        this.members = this.members.filter((item) => item.cardId !== member.cardId);
        if (this.editingId === member.cardId) {
          this.cancel();
        } else {
          this.cardId = nextCardId(this.members.map((m) => m.cardId));
        }
        this.pendingId = '';
      },
      error: (err) => {
        this.formError = apiMessage(err, 'تعذّر حذف العميل.');
        this.pendingId = '';
      },
    });
  }

  private get needle(): string {
    return toLatinDigits(this.query).trim().toLowerCase();
  }

  private get readerCtor(): BarcodeReaderCtor | undefined {
    return (window as unknown as { BarcodeDetector?: BarcodeReaderCtor }).BarcodeDetector;
  }

  private savedBranch(): string {
    const saved = localStorage.getItem(BRANCH_KEY);
    return CASHIER_BRANCHES.some((branch) => branch.id === saved) ? (saved as string) : CASHIER_BRANCHES[0].id;
  }

  private async readFrame(reader: BarcodeReader, video: HTMLVideoElement): Promise<void> {
    if (this.reading || video.readyState < 2) {
      return;
    }

    this.reading = true;
    try {
      const codes = await reader.detect(video);
      const cardId = codes.map((code) => cardIdFromScan(code.rawValue)).find(Boolean);
      if (cardId) {
        this.stopScan();
        this.redeemCard = cardId;
        this.redeem();
      }
    } catch {
      // A frame that cannot be decoded is normal; the next tick tries again.
    } finally {
      this.reading = false;
    }
  }

  private focusRedeem(): void {
    setTimeout(() => this.redeemInput?.nativeElement.select());
  }

  private finishSave(): void {
    this.saving = false;
    this.cancel();
  }

  private failSave(err: unknown, fallback: string): void {
    this.saving = false;
    this.formError = apiMessage(err, fallback);
  }
}

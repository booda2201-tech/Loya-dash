import { ChangeDetectorRef, Component, ElementRef, EventEmitter, Input, OnDestroy, Output, ViewChild } from '@angular/core';
import jsQR from 'jsqr';

interface BarcodeReader {
  detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>;
}
type BarcodeReaderCtor = new (options?: { formats: string[] }) => BarcodeReader;

const SCAN_INTERVAL_MS = 280;

/**
 * Camera reader. Uses the browser barcode API when it exists, and decodes QR frames itself otherwise.
 * Emits the raw payload; the Backend decides what the code means.
 */
@Component({
  selector: 'sx-qr-scanner',
  template: `
    <div class="sx-scanner">
      <button type="button" class="btn sx-camera-btn" *ngIf="supported && !scanning" (click)="start()" [disabled]="disabled">
        <sx-icon name="camera"></sx-icon>{{ 'scan.cameraDevice' | t }}
      </button>
      <button type="button" class="btn btn-ghost" *ngIf="scanning" (click)="stop()">
        <sx-icon name="x"></sx-icon>{{ 'scan.stopCamera' | t }}
      </button>
      <small class="sx-hint" *ngIf="supported && !scanning">{{ 'scan.cameraHint' | t }}</small>
      <small class="sx-hint" *ngIf="!supported">{{ 'scan.noCamera' | t }}</small>
      <small class="sx-error" *ngIf="error">{{ error }}</small>
      <div class="sx-video" *ngIf="scanning">
        <video #video playsinline muted></video>
        <canvas #canvas hidden></canvas>
        <i class="sx-reticle" aria-hidden="true"></i>
      </div>
    </div>
  `,
})
export class QrScannerComponent implements OnDestroy {
  @Input() disabled = false;
  @Output() scanned = new EventEmitter<string>();
  @ViewChild('video') private video?: ElementRef<HTMLVideoElement>;
  @ViewChild('canvas') private canvas?: ElementRef<HTMLCanvasElement>;

  scanning = false;
  error = '';
  readonly supported = !!navigator.mediaDevices?.getUserMedia;

  private stream: MediaStream | null = null;
  private timer = 0;
  private reading = false;
  private reader: BarcodeReader | null = null;

  constructor(private readonly cdr: ChangeDetectorRef) {}

  private get ctor(): BarcodeReaderCtor | undefined {
    return (window as unknown as { BarcodeDetector?: BarcodeReaderCtor }).BarcodeDetector;
  }

  async start(): Promise<void> {
    if (!this.supported || this.scanning) {
      return;
    }
    this.error = '';
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
    } catch {
      this.error = this.message();
      return;
    }
    this.scanning = true;
    this.cdr.detectChanges();
    const video = this.video?.nativeElement;
    if (!video) {
      this.stop();
      return;
    }
    try {
      video.srcObject = this.stream;
      await video.play();
    } catch {
      this.stop();
      this.error = this.message();
      return;
    }
    const Reader = this.ctor;
    this.reader = Reader ? new Reader({ formats: ['qr_code', 'code_128'] }) : null;
    this.timer = window.setInterval(() => void this.read(video), SCAN_INTERVAL_MS);
  }

  stop(): void {
    window.clearInterval(this.timer);
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    this.reader = null;
    this.scanning = false;
    this.reading = false;
  }

  ngOnDestroy(): void {
    this.stop();
  }

  private message(): string {
    return document.documentElement.lang === 'ar'
      ? 'تعذّر فتح الكاميرا. اسمح بالصلاحية أو اكتب الرقم يدويًا.'
      : 'Could not open the camera. Allow access or type the number instead.';
  }

  private async read(video: HTMLVideoElement): Promise<void> {
    if (this.reading || video.readyState < 2) {
      return;
    }
    this.reading = true;
    try {
      const raw = this.reader ? await this.fromDetector(video) : this.fromQr(video);
      if (raw) {
        this.stop();
        this.scanned.emit(raw);
        this.cdr.detectChanges();
      }
    } catch {
      // A frame that cannot be decoded is not an error worth surfacing.
    } finally {
      this.reading = false;
    }
  }

  private async fromDetector(video: HTMLVideoElement): Promise<string> {
    const codes = await this.reader?.detect(video);
    return codes?.[0]?.rawValue?.trim() ?? '';
  }

  private fromQr(video: HTMLVideoElement): string {
    const canvas = this.canvas?.nativeElement;
    const context = canvas?.getContext('2d', { willReadFrequently: true });
    const width = video.videoWidth;
    const height = video.videoHeight;
    if (!canvas || !context || !width || !height) {
      return '';
    }
    canvas.width = width;
    canvas.height = height;
    context.drawImage(video, 0, 0, width, height);
    const image = context.getImageData(0, 0, width, height);
    return jsQR(image.data, width, height, { inversionAttempts: 'dontInvert' })?.data.trim() ?? '';
  }
}

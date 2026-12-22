import { AfterViewInit, Component, ElementRef, Input, NgZone, OnChanges, OnDestroy, ViewChild } from '@angular/core';
import { I18nService } from '../core/i18n.service';

export interface ChartSeries {
  name: string;
  color: string;
  values: number[];
}

interface Point {
  x: number;
  y: number;
}

const H = 230;
const PAD = { top: 14, bottom: 28, edge: 10, axis: 40 };
const TIP_ABOVE = 78;
let nextChartId = 0;

/**
 * Lightweight SVG area chart: no chart library, themable through CSS variables.
 * The SVG is drawn at the real pixel width (no stretching), and in RTL the time axis runs right to left.
 */
@Component({
  selector: 'sx-line-chart',
  template: `
    <figure class="sx-chart">
      <div class="sx-legend">
        <span *ngFor="let s of series"><i [style.background]="s.color"></i>{{ s.name }}</span>
      </div>
      <div #box class="sx-chart-box" *ngIf="labels.length; else none">
        <svg [attr.viewBox]="'0 0 ' + w + ' ' + h" [attr.width]="w" [attr.height]="h" role="img" [attr.aria-label]="label">
          <defs>
            <linearGradient *ngFor="let line of lines; let i = index" [attr.id]="gid + i" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" [style.stop-color]="line.color" stop-opacity="0.3" />
              <stop offset="1" [style.stop-color]="line.color" stop-opacity="0" />
            </linearGradient>
          </defs>
          <g class="grid">
            <ng-container *ngFor="let tick of ticks">
              <line [attr.x1]="plotL" [attr.x2]="plotR" [attr.y1]="tick.y" [attr.y2]="tick.y" />
              <text [attr.x]="axisX" [attr.y]="tick.y + 3" [attr.text-anchor]="rtl ? 'end' : 'start'">{{ tick.label }}</text>
            </ng-container>
          </g>
          <g class="axis">
            <text *ngFor="let x of xLabels" [attr.x]="x.x" [attr.y]="h - 8" text-anchor="middle">{{ x.text }}</text>
          </g>
          <g *ngFor="let line of lines; let i = index">
            <path [attr.d]="line.area" [attr.fill]="'url(#' + gid + i + ')'" />
            <path [attr.d]="line.path" fill="none" [style.stroke]="line.color" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" />
          </g>
          <g *ngIf="hover !== null">
            <line class="cursor" [attr.x1]="xAt(hover)" [attr.x2]="xAt(hover)" [attr.y1]="pad.top" [attr.y2]="h - pad.bottom" />
            <circle *ngFor="let line of lines" class="dot" [attr.cx]="xAt(hover)" [attr.cy]="line.ys[hover]" r="4.5" [style.fill]="line.color" />
          </g>
          <rect *ngFor="let l of labels; let i = index" class="hit" [attr.x]="xAt(i) - step / 2" y="0" [attr.width]="step" [attr.height]="h" fill="transparent" (mouseenter)="hover = i" (mouseleave)="hover = null" />
        </svg>
        <div class="sx-tip" *ngIf="hover !== null" [attr.dir]="i18n.dir" [class.is-below]="tipBelow" [style.left.px]="tipLeft" [style.top.px]="tipTop">
          <b>{{ labels[hover] }}</b>
          <span *ngFor="let s of series"><i [style.background]="s.color"></i>{{ s.name }}: {{ i18n.num(s.values[hover]) }}</span>
        </div>
      </div>
      <ng-template #none><p class="sx-chart-empty">{{ 'common.noData' | t }}</p></ng-template>
    </figure>
  `,
})
export class LineChartComponent implements OnChanges, OnDestroy {
  @Input() labels: string[] = [];
  @Input() series: ChartSeries[] = [];
  @Input() label = '';

  readonly h = H;
  readonly pad = PAD;
  readonly gid = `sx-area-${nextChartId++}-`;
  w = 640;
  hover: number | null = null;
  lines: { color: string; path: string; area: string; ys: number[] }[] = [];
  ticks: { y: number; label: string }[] = [];
  xLabels: { x: number; text: string }[] = [];
  step = 1;

  private observer?: ResizeObserver;

  constructor(
    readonly i18n: I18nService,
    private readonly zone: NgZone,
  ) {}

  /** The box only exists while there is data, so the size observer follows it. */
  @ViewChild('box')
  set box(ref: ElementRef<HTMLElement> | undefined) {
    this.observer?.disconnect();
    this.observer = undefined;
    if (!ref) {
      return;
    }

    const el = ref.nativeElement;
    this.observer = new ResizeObserver(() => this.zone.run(() => this.resize(el.clientWidth)));
    this.observer.observe(el);
  }

  get rtl(): boolean {
    return this.i18n.dir === 'rtl';
  }

  /** The value axis sits on the reading-start side: right in RTL, left in LTR. */
  get plotL(): number {
    return this.rtl ? PAD.edge : PAD.axis;
  }

  get plotR(): number {
    return this.rtl ? this.w - PAD.axis : this.w - PAD.edge;
  }

  get axisX(): number {
    return this.rtl ? this.w - 2 : 2;
  }

  get tipLeft(): number {
    const half = 70;
    return Math.min(Math.max(this.xAt(this.hover), half), this.w - half);
  }

  get tipTop(): number {
    const peak = Math.min(...this.lines.map((line) => line.ys[this.hover ?? 0]));
    return this.tipBelow ? peak + 14 : peak - 12;
  }

  get tipBelow(): boolean {
    return Math.min(...this.lines.map((line) => line.ys[this.hover ?? 0])) < TIP_ABOVE;
  }

  ngOnChanges(): void {
    this.layout();
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
  }

  xAt(index: number | null): number {
    const count = this.labels.length;
    if (count <= 1) {
      return (this.plotL + this.plotR) / 2;
    }
    return this.rtl ? this.plotR - (index ?? 0) * this.step : this.plotL + (index ?? 0) * this.step;
  }

  private resize(width: number): void {
    if (width > 0 && Math.abs(width - this.w) > 1) {
      this.w = width;
      this.layout();
    }
  }

  private layout(): void {
    const count = this.labels.length;
    const max = Math.max(1, ...this.series.flatMap((s) => s.values));
    const top = this.niceMax(max);
    const inner = H - PAD.top - PAD.bottom;
    this.step = count > 1 ? (this.plotR - this.plotL) / (count - 1) : this.plotR - this.plotL;
    const y = (value: number) => PAD.top + inner - (value / top) * inner;
    this.ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => ({ y: y(top * f), label: this.i18n.num(Math.round(top * f)) }));
    this.lines = this.series.map((s) => {
      const ys = s.values.map(y);
      const points = ys.map((py, i) => ({ x: this.xAt(i), y: py }));
      const path = this.smooth(this.rtl ? [...points].reverse() : points);
      const base = H - PAD.bottom;
      const area = points.length ? `${path} L${this.xAt(this.rtl ? 0 : count - 1)},${base} L${this.xAt(this.rtl ? count - 1 : 0)},${base} Z` : '';
      return { color: s.color, path, area, ys };
    });
    const fit = Math.max(1, Math.floor((this.plotR - this.plotL) / 84));
    const every = Math.max(1, Math.ceil(count / fit));
    this.xLabels = this.labels.map((text, i) => ({ x: this.xAt(i), text })).filter((_, i) => i % every === 0);
  }

  /** Monotone cubic curve through the points (x ascending): smooth, and never dips below or above the data. */
  private smooth(points: Point[]): string {
    const n = points.length;
    if (n === 0) {
      return '';
    }
    if (n === 1) {
      return `M${points[0].x},${points[0].y}`;
    }

    const dx: number[] = [];
    const slope: number[] = [];
    for (let i = 0; i < n - 1; i++) {
      dx.push(points[i + 1].x - points[i].x);
      slope.push((points[i + 1].y - points[i].y) / dx[i]);
    }

    const tangent = [slope[0]];
    for (let i = 1; i < n - 1; i++) {
      tangent.push(slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2);
    }
    tangent.push(slope[n - 2]);

    for (let i = 0; i < n - 1; i++) {
      if (slope[i] === 0) {
        tangent[i] = 0;
        tangent[i + 1] = 0;
        continue;
      }
      const a = tangent[i] / slope[i];
      const b = tangent[i + 1] / slope[i];
      const norm = a * a + b * b;
      if (norm > 9) {
        const tau = 3 / Math.sqrt(norm);
        tangent[i] = tau * a * slope[i];
        tangent[i + 1] = tau * b * slope[i];
      }
    }

    let d = `M${points[0].x},${points[0].y}`;
    for (let i = 0; i < n - 1; i++) {
      const third = dx[i] / 3;
      d += ` C${points[i].x + third},${points[i].y + tangent[i] * third} ${points[i + 1].x - third},${points[i + 1].y - tangent[i + 1] * third} ${points[i + 1].x},${points[i + 1].y}`;
    }
    return d;
  }

  private niceMax(value: number): number {
    const pow = Math.pow(10, Math.floor(Math.log10(value)));
    const n = value / pow;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * pow;
  }
}

export interface CompareRow {
  label: string;
  values: { name: string; color: string; value: number; text: string }[];
}

/** Grouped horizontal bars to compare merchants or branches on one or two measures. */
@Component({
  selector: 'sx-compare',
  template: `
    <div class="sx-compare">
      <div class="sx-legend" *ngIf="rows.length">
        <span *ngFor="let v of rows[0].values"><i [style.background]="v.color"></i>{{ v.name }}</span>
      </div>
      <p class="sx-chart-empty" *ngIf="!rows.length">{{ 'common.noData' | t }}</p>
      <div class="sx-compare-row" *ngFor="let row of rows; let r = index" [style.--r]="r">
        <span class="sx-compare-label">{{ row.label }}</span>
        <div class="sx-compare-bars">
          <div class="sx-bar" *ngFor="let v of row.values" [style.--bar]="v.color" [class.is-zero]="v.value <= 0" [attr.title]="v.name + ': ' + v.text">
            <span class="sx-bar-track"><span class="sx-bar-fill" [style.width.%]="percent(v.name, v.value)"></span></span>
            <b class="sx-num">{{ v.text }}</b>
          </div>
        </div>
      </div>
    </div>
  `,
})
export class CompareChartComponent {
  @Input() rows: CompareRow[] = [];

  percent(name: string, value: number): number {
    const peak = Math.max(1, ...this.rows.flatMap((row) => row.values.filter((v) => v.name === name).map((v) => v.value)));
    if (value <= 0) return 0;
    return Math.max(6, (value / peak) * 100);
  }
}

export interface StatusRingItem {
  key: string;
  label: string;
  value: number;
  text: string;
  color: string;
}

interface RingSegment {
  key: string;
  color: string;
  dash: string;
  offset: number;
  share: number;
}

const RING_R = 46;
const RING_C = 2 * Math.PI * RING_R;

/** Modern SVG Donut Ring + Stacked Bar + compact 2-column legend for status distribution. */
@Component({
  selector: 'sx-status-ring',
  template: `
    <div class="sx-ring-wrap">
      <div class="sx-ring-visual">
        <svg class="sx-ring-svg" viewBox="0 0 120 120" role="img" [attr.aria-label]="totalLabel">
          <circle class="sx-ring-track" cx="60" cy="60" [attr.r]="r" fill="none" stroke-width="13" />
          <circle
            *ngFor="let seg of segments"
            class="sx-ring-seg"
            cx="60"
            cy="60"
            [attr.r]="r"
            fill="none"
            stroke-width="13"
            [style.stroke]="seg.color"
            [attr.stroke-dasharray]="seg.dash"
            [attr.stroke-dashoffset]="seg.offset"
          />
        </svg>
        <div class="sx-ring-center">
          <strong class="sx-num">{{ totalText }}</strong>
          <small *ngIf="totalLabel">{{ totalLabel }}</small>
        </div>
      </div>

      <div class="sx-ring-stack" *ngIf="segments.length" aria-hidden="true">
        <span *ngFor="let seg of segments" [style.width.%]="seg.share" [style.background]="seg.color"></span>
      </div>

      <ul class="sx-ring-legend">
        <li *ngFor="let item of items" [class.is-zero]="item.value === 0">
          <i [style.background]="item.color" aria-hidden="true"></i>
          <span class="sx-ring-name">{{ item.label }}</span>
          <b class="sx-num">{{ item.text }}</b>
        </li>
      </ul>
    </div>
  `,
})
export class StatusRingComponent implements OnChanges {
  @Input() items: StatusRingItem[] = [];
  @Input() totalLabel = '';

  readonly r = RING_R;
  segments: RingSegment[] = [];
  total = 0;

  constructor(private readonly i18n: I18nService) {}

  get totalText(): string {
    return this.i18n.num(this.total);
  }

  ngOnChanges(): void {
    this.total = this.items.reduce((sum, item) => sum + Math.max(0, item.value), 0);
    if (this.total <= 0) {
      this.segments = [];
      return;
    }
    const positive = this.items.filter((item) => item.value > 0);
    const gap = positive.length > 1 ? 3 : 0;
    let cursor = 0;
    this.segments = positive.map((item) => {
      const share = (item.value / this.total) * 100;
      const rawLen = (item.value / this.total) * RING_C;
      const len = Math.max(2, rawLen - gap);
      const seg: RingSegment = {
        key: item.key,
        color: item.color,
        dash: `${len} ${RING_C - len}`,
        offset: RING_C * 0.25 - cursor,
        share,
      };
      cursor += rawLen;
      return seg;
    });
  }
}

/* ───────────── Living overview widgets (pure SVG / CSS, no chart library) ───────────── */

function polar(angle: number, radius: number): Point {
  const rad = (angle * Math.PI) / 180;
  return { x: 100 + radius * Math.cos(rad), y: 100 + radius * Math.sin(rad) };
}

const GAUGE_START = 135;
const GAUGE_SWEEP = 270;
const GAUGE_TICKS = 40;

/** Ticked radial gauge: a ring of small ticks that light up to the value, over a glowing progress arc. */
@Component({
  selector: 'sx-gauge',
  template: `
    <div class="sx-gauge" [class.is-armed]="armed">
      <svg class="sx-gauge-svg" viewBox="0 0 200 200" role="img" [attr.aria-label]="label + ' ' + percentText">
        <defs>
          <linearGradient [attr.id]="gid" x1="0" y1="1" x2="1" y2="0">
            <stop offset="0" stop-color="#fb7185" />
            <stop offset="1" stop-color="#e11d74" />
          </linearGradient>
        </defs>
        <g class="sx-gauge-ticks">
          <line
            *ngFor="let tick of ticks; let i = index"
            [attr.x1]="tick.a.x"
            [attr.y1]="tick.a.y"
            [attr.x2]="tick.b.x"
            [attr.y2]="tick.b.y"
            [class.is-lit]="armed && tick.at < value"
            [style.transition-delay.ms]="i * 12"
          />
        </g>
        <path class="sx-gauge-track" [attr.d]="arc" pathLength="100" />
        <path class="sx-gauge-fill" [attr.d]="arc" pathLength="100" [attr.stroke]="'url(#' + gid + ')'" [style.stroke-dashoffset]="armed ? 100 - value : 100" />
      </svg>
      <div class="sx-gauge-center">
        <strong class="sx-num" [sxCountUp]="percentText"></strong>
        <small *ngIf="caption">{{ caption }}</small>
      </div>
    </div>
  `,
})
export class TickedGaugeComponent implements OnChanges, AfterViewInit, OnDestroy {
  /** 0–100. */
  @Input() value = 0;
  @Input() label = '';
  @Input() caption = '';

  readonly gid = `sx-gauge-${nextChartId++}`;
  readonly arc: string;
  readonly ticks: { a: Point; b: Point; at: number }[];
  armed = false;
  private timer = 0;

  constructor(private readonly i18n: I18nService) {
    const start = polar(GAUGE_START, 70);
    const end = polar(GAUGE_START + GAUGE_SWEEP, 70);
    this.arc = `M ${start.x} ${start.y} A 70 70 0 1 1 ${end.x} ${end.y}`;
    this.ticks = Array.from({ length: GAUGE_TICKS }, (_, i) => {
      const share = i / (GAUGE_TICKS - 1);
      const angle = GAUGE_START + share * GAUGE_SWEEP;
      return { a: polar(angle, 84), b: polar(angle, 95), at: share * 100 };
    });
  }

  get percentText(): string {
    return `${this.i18n.num(Math.round(this.value))}%`;
  }

  ngOnChanges(): void {
    this.value = Math.max(0, Math.min(100, Number.isFinite(this.value) ? this.value : 0));
  }

  ngAfterViewInit(): void {
    this.timer = window.setTimeout(() => (this.armed = true), 60);
  }

  ngOnDestroy(): void {
    window.clearTimeout(this.timer);
  }
}

export interface CapsuleBar {
  label: string;
  value: number;
  text: string;
}

/** Thin capsule columns over faint tracks; hovering a column lifts it and shows the exact figure in a floating pill. */
@Component({
  selector: 'sx-capsules',
  template: `
    <div class="sx-caps" [class.is-armed]="armed" role="list">
      <div
        *ngFor="let bar of bars; let i = index"
        class="sx-caps-col"
        role="listitem"
        tabindex="0"
        [class.is-peak]="i === peak"
        [style.--h]="armed ? share(bar) : 0"
        [style.--d]="i * 30 + 'ms'"
        [attr.aria-label]="bar.label + ': ' + bar.text"
      >
        <span class="sx-caps-tip">{{ bar.text }}</span>
        <span class="sx-caps-track"><i class="sx-caps-fill"></i></span>
        <small>{{ bar.label }}</small>
      </div>
    </div>
  `,
})
export class CapsuleBarsComponent implements OnChanges, AfterViewInit, OnDestroy {
  @Input() bars: CapsuleBar[] = [];

  peak = -1;
  armed = false;
  private max = 0;
  private timer = 0;

  ngOnChanges(): void {
    this.max = this.bars.reduce((top, bar) => Math.max(top, bar.value), 0);
    this.peak = this.max > 0 ? this.bars.findIndex((bar) => bar.value === this.max) : -1;
  }

  ngAfterViewInit(): void {
    this.timer = window.setTimeout(() => (this.armed = true), 60);
  }

  ngOnDestroy(): void {
    window.clearTimeout(this.timer);
  }

  share(bar: CapsuleBar): number {
    if (this.max <= 0) return 0.04;
    return Math.max(0.06, bar.value / this.max);
  }
}

/** Glowing area sparkline that draws itself in. Mirrored in RTL so time reads in the page direction. */
@Component({
  selector: 'sx-sparkline',
  template: `
    <svg class="sx-spark" viewBox="0 0 300 72" preserveAspectRatio="none" aria-hidden="true" *ngIf="line">
      <defs>
        <linearGradient [attr.id]="gid" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" [attr.stop-color]="color" stop-opacity="0.34" />
          <stop offset="1" [attr.stop-color]="color" stop-opacity="0" />
        </linearGradient>
      </defs>
      <path class="sx-spark-area" [attr.d]="area" [attr.fill]="'url(#' + gid + ')'" />
      <path class="sx-spark-line" [attr.d]="line" [attr.stroke]="color" pathLength="1" />
    </svg>
  `,
})
export class SparklineComponent implements OnChanges {
  @Input() values: number[] = [];
  @Input() color = '#e11d74';

  readonly gid = `sx-spark-${nextChartId++}`;
  line = '';
  area = '';

  ngOnChanges(): void {
    const values = this.values.filter((value) => Number.isFinite(value));
    if (values.length < 2) {
      this.line = this.area = '';
      return;
    }
    const max = Math.max(...values);
    const min = Math.min(...values);
    const span = max - min || 1;
    const points: Point[] = values.map((value, i) => ({
      x: (i / (values.length - 1)) * 300,
      y: 64 - ((value - min) / span) * 52,
    }));
    let d = `M ${points[0].x} ${points[0].y}`;
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[i - 1] ?? points[i];
      const p1 = points[i];
      const p2 = points[i + 1];
      const p3 = points[i + 2] ?? p2;
      const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
      const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
      d += ` C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${p2.x} ${p2.y}`;
    }
    this.line = d;
    this.area = `${d} L 300 72 L 0 72 Z`;
  }
}

export interface RatioItem {
  key: string;
  label: string;
  value: number;
  /** Visual treatment of the capsule: solid ink, brand, striped or soft outline. */
  tone: 'ink' | 'brand' | 'stripe' | 'soft';
}

/** Connected horizontal capsules sized by share, each with its label above and percentage inside. */
@Component({
  selector: 'sx-ratio-strip',
  template: `
    <div class="sx-ratio" *ngIf="parts.length" [class.is-armed]="armed" role="list">
      <div
        *ngFor="let part of parts; let i = index"
        class="sx-ratio-part"
        role="listitem"
        [ngClass]="'is-' + part.tone"
        [style.flex-grow]="part.share"
        [style.--d]="i * 70 + 'ms'"
        [attr.aria-label]="part.label + ' ' + part.pct + '%'"
      >
        <small>{{ part.label }}</small>
        <span class="sx-ratio-cap"><b class="sx-num">{{ part.pct }}%</b></span>
      </div>
    </div>
  `,
})
export class RatioStripComponent implements OnChanges, AfterViewInit, OnDestroy {
  @Input() items: RatioItem[] = [];

  parts: (RatioItem & { share: number; pct: string })[] = [];
  armed = false;
  private timer = 0;

  constructor(private readonly i18n: I18nService) {}

  ngOnChanges(): void {
    const total = this.items.reduce((sum, item) => sum + Math.max(0, item.value), 0);
    this.parts = total > 0
      ? this.items
          .filter((item) => item.value > 0)
          .map((item) => {
            const share = (item.value / total) * 100;
            return { ...item, share, pct: this.i18n.num(Math.round(share)) };
          })
      : [];
  }

  ngAfterViewInit(): void {
    this.timer = window.setTimeout(() => (this.armed = true), 40);
  }

  ngOnDestroy(): void {
    window.clearTimeout(this.timer);
  }
}

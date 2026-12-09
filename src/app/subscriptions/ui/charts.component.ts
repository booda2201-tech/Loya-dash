import { Component, ElementRef, Input, NgZone, OnChanges, OnDestroy, ViewChild } from '@angular/core';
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
      <div class="sx-compare-row" *ngFor="let row of rows">
        <span class="sx-compare-label">{{ row.label }}</span>
        <div class="sx-compare-bars">
          <div class="sx-bar" *ngFor="let v of row.values" [style.--bar]="v.color">
            <span class="sx-bar-fill" [style.width.%]="percent(v.name, v.value)">
              <b>{{ v.text }}</b>
            </span>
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

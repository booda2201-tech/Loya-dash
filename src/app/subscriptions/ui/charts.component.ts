import { Component, Input, OnChanges } from '@angular/core';
import { I18nService } from '../core/i18n.service';

export interface ChartSeries {
  name: string;
  color: string;
  values: number[];
}

const W = 640;
const H = 230;
const PAD = { left: 34, right: 10, top: 12, bottom: 26 };

/** Lightweight SVG area/line chart: no chart library, themable through CSS variables. */
@Component({
  selector: 'sx-line-chart',
  template: `
    <figure class="sx-chart">
      <div class="sx-legend">
        <span *ngFor="let s of series"><i [style.background]="s.color"></i>{{ s.name }}</span>
      </div>
      <div class="sx-chart-box" *ngIf="labels.length; else none">
        <svg [attr.viewBox]="'0 0 ' + w + ' ' + h" preserveAspectRatio="none" role="img" [attr.aria-label]="label">
          <g class="grid">
            <ng-container *ngFor="let tick of ticks">
              <line [attr.x1]="pad.left" [attr.x2]="w - pad.right" [attr.y1]="tick.y" [attr.y2]="tick.y" />
              <text [attr.x]="2" [attr.y]="tick.y + 3" text-anchor="start">{{ tick.label }}</text>
            </ng-container>
          </g>
          <g class="axis">
            <text *ngFor="let x of xLabels" [attr.x]="x.x" [attr.y]="h - 6" text-anchor="middle">{{ x.text }}</text>
          </g>
          <g *ngFor="let line of lines">
            <path [attr.d]="line.area" [style.fill]="line.color" opacity="0.14" />
            <path [attr.d]="line.path" fill="none" [style.stroke]="line.color" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke" />
          </g>
          <g *ngIf="hover !== null">
            <line class="cursor" [attr.x1]="xAt(hover)" [attr.x2]="xAt(hover)" [attr.y1]="pad.top" [attr.y2]="h - pad.bottom" />
            <circle *ngFor="let line of lines" [attr.cx]="xAt(hover)" [attr.cy]="line.ys[hover]" r="3.6" [style.fill]="line.color" />
          </g>
          <rect *ngFor="let l of labels; let i = index" class="hit" [attr.x]="xAt(i) - step / 2" [attr.y]="0" [attr.width]="step" [attr.height]="h" fill="transparent" (mouseenter)="hover = i" (mouseleave)="hover = null" />
        </svg>
        <div class="sx-tip" *ngIf="hover !== null" [style.left.%]="(xAt(hover) / w) * 100">
          <b>{{ labels[hover] }}</b>
          <span *ngFor="let s of series"><i [style.background]="s.color"></i>{{ s.name }}: {{ i18n.num(s.values[hover]) }}</span>
        </div>
      </div>
      <ng-template #none><p class="sx-chart-empty">{{ 'common.noData' | t }}</p></ng-template>
    </figure>
  `,
})
export class LineChartComponent implements OnChanges {
  @Input() labels: string[] = [];
  @Input() series: ChartSeries[] = [];
  @Input() label = '';

  readonly w = W;
  readonly h = H;
  readonly pad = PAD;
  hover: number | null = null;
  lines: { color: string; path: string; area: string; ys: number[] }[] = [];
  ticks: { y: number; label: string }[] = [];
  xLabels: { x: number; text: string }[] = [];
  step = 1;

  constructor(readonly i18n: I18nService) {}

  ngOnChanges(): void {
    const count = this.labels.length;
    const max = Math.max(1, ...this.series.flatMap((s) => s.values));
    const top = this.niceMax(max);
    const inner = H - PAD.top - PAD.bottom;
    this.step = count > 1 ? (W - PAD.left - PAD.right) / (count - 1) : W;
    const y = (value: number) => PAD.top + inner - (value / top) * inner;
    this.ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => ({ y: y(top * f), label: this.i18n.num(Math.round(top * f)) }));
    this.lines = this.series.map((s) => {
      const ys = s.values.map(y);
      const pts = ys.map((py, i) => `${this.xAt(i)},${py}`);
      const path = pts.length ? `M${pts.join(' L')}` : '';
      const area = pts.length ? `${path} L${this.xAt(count - 1)},${H - PAD.bottom} L${this.xAt(0)},${H - PAD.bottom} Z` : '';
      return { color: s.color, path, area, ys };
    });
    const every = Math.max(1, Math.ceil(count / 7));
    this.xLabels = this.labels.map((text, i) => ({ x: this.xAt(i), text })).filter((_, i) => i % every === 0);
  }

  xAt(index: number | null): number {
    return PAD.left + (this.labels.length > 1 ? (index ?? 0) * this.step : (W - PAD.left - PAD.right) / 2);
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
            <span class="sx-bar-fill" [style.width.%]="percent(v.name, v.value)" [style.background-color]="v.color">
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

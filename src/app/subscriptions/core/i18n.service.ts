import { Injectable } from '@angular/core';
import { Lang, Loc } from './models';
import { DICTIONARY } from './i18n.dict';

const LANG_KEY = 'loya-sub-lang';
const CAIRO = 'Africa/Cairo';

@Injectable()
export class I18nService {
  lang: Lang = this.stored();

  private numberFmt!: Intl.NumberFormat;
  private dateFmt!: Intl.DateTimeFormat;
  private timeFmt!: Intl.DateTimeFormat;
  private shortFmt!: Intl.DateTimeFormat;
  private missing = new Set<string>();

  constructor() {
    this.buildFormatters();
  }

  get dir(): 'rtl' | 'ltr' {
    return this.lang === 'ar' ? 'rtl' : 'ltr';
  }

  get isRtl(): boolean {
    return this.lang === 'ar';
  }

  setLang(lang: Lang): void {
    this.lang = lang;
    localStorage.setItem(LANG_KEY, lang);
    this.buildFormatters();
    this.apply();
  }

  toggle(): void {
    this.setLang(this.lang === 'ar' ? 'en' : 'ar');
  }

  /** Writes direction and language on <html>. Called by the module shell. */
  apply(): void {
    document.documentElement.setAttribute('dir', this.dir);
    document.documentElement.setAttribute('lang', this.lang);
  }

  /** The rest of the dashboard is Arabic-only, so the document goes back to it on leaving the module. */
  release(): void {
    document.documentElement.setAttribute('dir', 'rtl');
    document.documentElement.setAttribute('lang', 'ar');
  }

  t(key: string, params?: Record<string, string | number>): string {
    const entry = DICTIONARY[key];
    if (!entry) {
      if (!this.missing.has(key)) {
        this.missing.add(key);
        console.warn(`[i18n] missing key: ${key}`);
      }
      return key;
    }
    const text = entry[this.lang === 'ar' ? 0 : 1];
    if (!params) {
      return text;
    }
    return text.replace(/\{(\w+)\}/g, (_match, name: string) => String(params[name] ?? ''));
  }

  /** Picks the current-language side of backend-provided bilingual content. */
  loc(value: Loc | null | undefined): string {
    if (!value) {
      return '—';
    }
    return (this.lang === 'ar' ? value.ar || value.en : value.en || value.ar) || '—';
  }

  num(value: number | null | undefined): string {
    return value == null ? '—' : this.numberFmt.format(value);
  }

  money(value: number | null | undefined): string {
    if (value == null) {
      return '—';
    }
    return `${this.numberFmt.format(value)} ${this.t('common.currency')}`;
  }

  date(value: string | Date | null | undefined): string {
    const parsed = this.parse(value);
    return parsed ? this.dateFmt.format(parsed) : '—';
  }

  /** Day + month only, for chart axes. */
  dayMonth(value: string | Date | null | undefined): string {
    const parsed = this.parse(value);
    return parsed ? this.shortFmt.format(parsed) : '';
  }

  dateTime(value: string | Date | null | undefined): string {
    const parsed = this.parse(value);
    return parsed ? `${this.dateFmt.format(parsed)} · ${this.timeFmt.format(parsed)}` : '—';
  }

  private parse(value: string | Date | null | undefined): Date | null {
    if (!value) {
      return null;
    }
    // yyyy-MM-dd is a Cairo calendar day, so it is anchored at noon to dodge any zone shift.
    const date = value instanceof Date ? value : new Date(value.length === 10 ? `${value}T12:00:00+02:00` : value);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  private buildFormatters(): void {
    const locale = this.lang === 'ar' ? 'ar-EG-u-nu-latn-ca-gregory' : 'en-GB';
    this.numberFmt = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
    this.dateFmt = new Intl.DateTimeFormat(locale, { timeZone: CAIRO, day: 'numeric', month: 'short', year: 'numeric' });
    this.timeFmt = new Intl.DateTimeFormat(locale, { timeZone: CAIRO, hour: '2-digit', minute: '2-digit' });
    this.shortFmt = new Intl.DateTimeFormat(locale, { timeZone: CAIRO, day: 'numeric', month: 'short' });
  }

  private stored(): Lang {
    return localStorage.getItem(LANG_KEY) === 'en' ? 'en' : 'ar';
  }
}

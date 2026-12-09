import { Pipe, PipeTransform } from '@angular/core';
import { I18nService } from './i18n.service';
import { Loc } from './models';

/** Impure on purpose: output depends on the current language, which can change at any time. */
@Pipe({ name: 't', pure: false })
export class TPipe implements PipeTransform {
  constructor(private readonly i18n: I18nService) {}

  transform(key: string, params?: Record<string, string | number>): string {
    return this.i18n.t(key, params);
  }
}

@Pipe({ name: 'loc', pure: false })
export class LocPipe implements PipeTransform {
  constructor(private readonly i18n: I18nService) {}

  transform(value: Loc | null | undefined): string {
    return this.i18n.loc(value);
  }
}

@Pipe({ name: 'snum', pure: false })
export class SNumPipe implements PipeTransform {
  constructor(private readonly i18n: I18nService) {}

  transform(value: number | null | undefined): string {
    return this.i18n.num(value);
  }
}

@Pipe({ name: 'money', pure: false })
export class MoneyPipe implements PipeTransform {
  constructor(private readonly i18n: I18nService) {}

  transform(value: number | null | undefined): string {
    return this.i18n.money(value);
  }
}

@Pipe({ name: 'sdate', pure: false })
export class SDatePipe implements PipeTransform {
  constructor(private readonly i18n: I18nService) {}

  transform(value: string | Date | null | undefined): string {
    return this.i18n.date(value);
  }
}

@Pipe({ name: 'sdatetime', pure: false })
export class SDateTimePipe implements PipeTransform {
  constructor(private readonly i18n: I18nService) {}

  transform(value: string | Date | null | undefined): string {
    return this.i18n.dateTime(value);
  }
}

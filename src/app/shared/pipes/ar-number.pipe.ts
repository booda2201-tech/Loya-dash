import { Pipe, PipeTransform } from '@angular/core';

@Pipe({ name: 'arNumber' })
export class ArNumberPipe implements PipeTransform {
  transform(value: number | null | undefined): string {
    if (value == null) {
      return '—';
    }
    return new Intl.NumberFormat('ar-SA').format(value);
  }
}

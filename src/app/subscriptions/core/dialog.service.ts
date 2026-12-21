import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { PickOption } from '../../shared/pick/pick.component';
import { asApiError } from './api';
import { isUnresolvedFailure } from './attempt-key';
import { I18nService } from './i18n.service';

export interface DialogField {
  key: string;
  label: string;
  type: 'text' | 'pick' | 'textarea';
  options?: PickOption[];
  required?: boolean;
  placeholder?: string;
  pattern?: RegExp;
  patternMessage?: string;
  value?: string;
  /** Latin-digit, uppercase identifiers (card numbers). */
  code?: boolean;
}

export type DialogValues = Record<string, string>;

export interface ConfirmOptions<T> {
  title: string;
  message?: string;
  details?: { label: string; value: string }[];
  tone?: 'default' | 'danger' | 'warn';
  /** Shows the irreversible-action warning banner. */
  irreversible?: boolean;
  reason?: 'required' | 'optional' | 'none';
  reasonLabel?: string;
  fields?: DialogField[];
  confirmLabel?: string;
  /** The dialog stays open (busy, buttons locked) until this resolves; an error keeps it open with the Backend message. */
  run: (values: DialogValues) => Observable<T>;
}

export interface ConfirmState {
  kind: 'confirm';
  options: ConfirmOptions<unknown>;
  values: DialogValues;
  busy: boolean;
  error: string;
  fieldErrors: Record<string, string>;
  reasonError: string;
  resolve: (value: unknown) => void;
}

export interface SecretState {
  kind: 'secret';
  title: string;
  message: string;
  label: string;
  secret: string;
  copied: boolean;
  resolve: () => void;
}

@Injectable()
export class DialogService {
  state: ConfirmState | SecretState | null = null;

  constructor(private readonly i18n: I18nService) {}

  confirm<T>(options: ConfirmOptions<T>): Promise<T | null> {
    const values: DialogValues = { reason: '' };
    (options.fields ?? []).forEach((field) => (values[field.key] = field.value ?? ''));
    return new Promise<T | null>((resolve) => {
      this.state = {
        kind: 'confirm',
        options: options as ConfirmOptions<unknown>,
        values,
        busy: false,
        error: '',
        fieldErrors: {},
        reasonError: '',
        resolve: resolve as (value: unknown) => void,
      };
    });
  }

  /** Shows a value exactly once (temporary passwords). It is not stored anywhere after closing. */
  reveal(input: { title: string; message: string; label: string; secret: string }): Promise<void> {
    return new Promise<void>((resolve) => {
      this.state = { kind: 'secret', ...input, copied: false, resolve };
    });
  }

  submit(): void {
    const state = this.state;
    if (!state || state.kind !== 'confirm' || state.busy) {
      return;
    }
    const { options, values } = state;
    state.fieldErrors = {};
    state.reasonError = '';
    state.error = '';

    if (options.reason === 'required' && values['reason'].trim().length < 3) {
      state.reasonError = this.i18n.t('dialog.reasonRequired');
    }
    for (const field of options.fields ?? []) {
      const value = values[field.key].trim();
      if (field.required && !value) {
        state.fieldErrors[field.key] = this.i18n.t('validation.required');
      } else if (value && field.pattern && !field.pattern.test(value)) {
        state.fieldErrors[field.key] = field.patternMessage ?? this.i18n.t('validation.invalid');
      }
    }
    if (state.reasonError || Object.keys(state.fieldErrors).length) {
      return;
    }

    state.busy = true;
    const payload: DialogValues = {};
    Object.keys(values).forEach((key) => (payload[key] = values[key].trim()));
    options.run(payload).subscribe({
      next: (result) => {
        // Success only counts once the Backend answered.
        state.busy = false;
        this.state = null;
        state.resolve(result ?? true);
      },
      error: (error: unknown) => {
        state.busy = false;
        const failure = asApiError(error);
        const message = failure.message || this.i18n.t('error.generic');
        state.error = isUnresolvedFailure(failure) ? `${message} ${this.i18n.t('ops.unresolved')}` : message;
      },
    });
  }

  cancel(): void {
    const state = this.state;
    if (!state) {
      return;
    }
    if (state.kind === 'confirm') {
      if (state.busy) {
        return;
      }
      this.state = null;
      state.resolve(null);
      return;
    }
    this.state = null;
    state.resolve();
  }
}

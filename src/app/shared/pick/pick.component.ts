import { Component, ElementRef, HostBinding, HostListener, Input, forwardRef } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';

export interface PickOption {
  value: string;
  label: string;
  hint?: string;
}

@Component({
  selector: 'app-pick',
  templateUrl: './pick.component.html',
  styleUrls: ['./pick.component.scss'],
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => PickComponent),
      multi: true,
    },
  ],
})
export class PickComponent implements ControlValueAccessor {
  @Input() options: PickOption[] = [];
  @Input() placeholder = 'اختَر';
  @Input() disabled = false;

  /** Lets global styles lift the surrounding card above its siblings while the list is showing. */
  @HostBinding('class.is-open') open = false;
  value = '';
  activeIndex = 0;

  constructor(private readonly host: ElementRef<HTMLElement>) {}

  get selected(): PickOption | undefined {
    return this.options.find((option) => option.value === this.value);
  }

  toggle(): void {
    if (this.disabled) {
      return;
    }
    this.open = !this.open;
    if (this.open) {
      const index = this.options.findIndex((option) => option.value === this.value);
      this.activeIndex = index < 0 ? 0 : index;
    } else {
      this.onTouched();
    }
  }

  /** mousedown, not click: a parent label would retarget the click to the trigger and drop the choice. */
  pick(option: PickOption, event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.choose(option);
  }

  choose(option: PickOption): void {
    this.value = option.value;
    this.onChange(option.value);
    this.onTouched();
    this.open = false;
  }

  writeValue(value: string): void {
    this.value = value ?? '';
  }

  registerOnChange(fn: (value: string) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled = isDisabled;
  }

  @HostListener('document:click', ['$event'])
  closeOutside(event: MouseEvent): void {
    if (!this.open) {
      return;
    }
    if (!this.host.nativeElement.contains(event.target as Node)) {
      this.open = false;
      this.onTouched();
    }
  }

  @HostListener('keydown', ['$event'])
  onKey(event: KeyboardEvent): void {
    if (this.disabled) {
      return;
    }
    if (!this.open) {
      if (event.key === 'Enter' || event.key === ' ' || event.key === 'ArrowDown') {
        event.preventDefault();
        this.toggle();
      }
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      this.open = false;
      this.onTouched();
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.activeIndex = Math.min(this.options.length - 1, this.activeIndex + 1);
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.activeIndex = Math.max(0, this.activeIndex - 1);
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      const option = this.options[this.activeIndex];
      if (option) {
        this.choose(option);
      }
    }
  }

  private onChange: (value: string) => void = () => {};
  private onTouched: () => void = () => {};
}

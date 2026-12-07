import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class SidebarService {
  private readonly collapsedSubject = new BehaviorSubject<boolean>(false);
  private readonly mobileOpenSubject = new BehaviorSubject<boolean>(false);

  readonly collapsed$ = this.collapsedSubject.asObservable();
  readonly mobileOpen$ = this.mobileOpenSubject.asObservable();

  get collapsed(): boolean {
    return this.collapsedSubject.value;
  }

  get mobileOpen(): boolean {
    return this.mobileOpenSubject.value;
  }

  toggleCollapsed(): void {
    this.collapsedSubject.next(!this.collapsedSubject.value);
  }

  setMobileOpen(open: boolean): void {
    this.mobileOpenSubject.next(open);
  }
}

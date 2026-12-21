import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { ApiErrorCode } from '../../core/api';
import { I18nService } from '../../core/i18n.service';

/** Forbidden, not-found, unauthorized and session-error screens. The route's `data.code` picks the message. */
@Component({
  selector: 'sx-error-page',
  template: `
    <div class="sx-page sx-error-page" [class.is-standalone]="standalone">
      <img *ngIf="standalone" class="sx-logo-img" src="assets/brand/loya-logo.png" alt="Loya" />
      <sx-state [code]="code" [retryable]="code === 'UNKNOWN' || code === 'NETWORK'" (retry)="retry()"></sx-state>
      <div class="sx-form-actions">
        <button type="button" class="btn" (click)="home()"><sx-icon name="overview"></sx-icon>{{ 'common.home' | t }}</button>
      </div>
    </div>
  `,
})
export class ErrorPageComponent implements OnInit {
  code: ApiErrorCode = 'NOT_FOUND';
  standalone = false;

  constructor(
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly i18n: I18nService,
  ) {}

  ngOnInit(): void {
    const data = this.route.snapshot.data;
    this.code = (data['code'] as ApiErrorCode | undefined) ?? 'NOT_FOUND';
    this.standalone = !!data['standalone'];
    if (this.standalone) {
      // Outside the shell nothing else sets the document language and direction.
      this.i18n.apply();
    }
  }

  retry(): void {
    window.location.assign('/subscriptions');
  }

  home(): void {
    void this.router.navigateByUrl('/subscriptions');
  }
}

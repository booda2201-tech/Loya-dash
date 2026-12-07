import { Component, Input, OnChanges } from '@angular/core';

@Component({
  selector: 'app-stamp-sheet',
  templateUrl: './stamp-sheet.component.html',
  styleUrls: ['./stamp-sheet.component.scss'],
})
export class StampSheetComponent implements OnChanges {
  @Input() title = '';
  @Input() reward = '';
  @Input() total = 8;
  @Input() filled = 0;
  @Input() kind: 'stamps' | 'challenge' | 'tier' = 'stamps';

  holes: number[] = [];

  ngOnChanges(): void {
    this.holes = Array.from({ length: this.total }, (_, index) => index + 1);
  }
}

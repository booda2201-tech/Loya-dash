import { Component, Input } from '@angular/core';

@Component({
  selector: 'app-module-page',
  templateUrl: './module-page.component.html',
  styleUrls: ['./module-page.component.scss'],
})
export class ModulePageComponent {
  @Input() title = '';
  @Input() subtitle = '';
  @Input() endpoints: string[] = [];
  @Input() description = '';
}

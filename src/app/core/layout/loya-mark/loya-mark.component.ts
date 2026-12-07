import { Component, Input } from '@angular/core';

@Component({
  selector: 'app-loya-mark',
  templateUrl: './loya-mark.component.html',
  styleUrls: ['./loya-mark.component.scss'],
})
export class LoyaMarkComponent {
  @Input() size = 40;
}

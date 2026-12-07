import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { ArNumberPipe } from './pipes/ar-number.pipe';
import { ArDatePipe } from './pipes/ar-date.pipe';
import { PickComponent } from './pick/pick.component';

@NgModule({
  declarations: [ArNumberPipe, ArDatePipe, PickComponent],
  imports: [CommonModule, RouterModule],
  exports: [CommonModule, RouterModule, ArNumberPipe, ArDatePipe, PickComponent],
})
export class SharedModule {}

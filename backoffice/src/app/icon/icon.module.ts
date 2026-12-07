import { CommonModule } from '@angular/common';
import { NgModule } from '@angular/core';
import { TablerIconsModule } from 'angular-tabler-icons';

import { TABLER_ICONS_PICK } from './tabler-icons.pick';

@NgModule({
  declarations: [],
  imports: [TablerIconsModule.pick(TABLER_ICONS_PICK), CommonModule],
  exports: [TablerIconsModule],
})
export class IconModule {}

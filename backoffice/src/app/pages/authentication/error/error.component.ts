import { Component } from '@angular/core';
import { RouterModule } from '@angular/router';

import { CommonSharedModule } from 'src/app/shared/common.module';

@Component({
  selector: 'app-error',
  imports: [RouterModule, CommonSharedModule],
  templateUrl: './error.component.html',
})
export class AppErrorComponent {}

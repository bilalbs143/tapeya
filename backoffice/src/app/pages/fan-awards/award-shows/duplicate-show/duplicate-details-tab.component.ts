import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { Checkbox } from 'primeng/checkbox';
import { DatePicker } from 'primeng/datepicker';
import { InputText } from 'primeng/inputtext';
import { Textarea } from 'primeng/textarea';
import { ToggleSwitch } from 'primeng/toggleswitch';

import { CommonSharedModule } from 'src/app/shared/common.module';
import { FileUploadComponent } from 'src/app/shared/components/file-upload/file-upload.component';
import { FormFieldComponent } from 'src/app/shared/ui/form/form-field.component';

import { AwardShowCopyStore } from './award-show-copy.store';

@Component({
  selector: 'app-duplicate-details-tab',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule,
    CommonSharedModule,
    FileUploadComponent,
    FormFieldComponent,
    Checkbox,
    DatePicker,
    InputText,
    Textarea,
    ToggleSwitch,
  ],
  templateUrl: './duplicate-details-tab.component.html',
})
export class DuplicateDetailsTabComponent {
  public readonly store = inject(AwardShowCopyStore);
  public readonly form = this.store.form;
  public readonly dates = [
    { label: 'Voting Opens', date: 'voting_opens_at_date', time: 'voting_opens_at_time' },
    { label: 'Voting Closes', date: 'voting_closes_at_date', time: 'voting_closes_at_time' },
  ];
}

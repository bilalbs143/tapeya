import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TablerIconsModule } from 'angular-tabler-icons';
import { InputText } from 'primeng/inputtext';
import { Select } from 'primeng/select';

import { CommonSharedModule } from 'src/app/shared/common.module';
import { EmptyDataMessageComponent } from 'src/app/shared/components/empty-data-message/empty-data-message.component';
import { FileUploadComponent } from 'src/app/shared/components/file-upload/file-upload.component';
import { FormFieldComponent } from 'src/app/shared/ui/form/form-field.component';

import { type CopySponsor } from './award-show-copy';
import { AwardShowCopyStore } from './award-show-copy.store';

/** p-select treats `null` as "nothing picked", so whole-show scope is 0 (keys start at 1). */
const WHOLE_SHOW = 0;

@Component({
  selector: 'app-duplicate-sponsors-tab',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    TablerIconsModule,
    CommonSharedModule,
    EmptyDataMessageComponent,
    FileUploadComponent,
    FormFieldComponent,
    InputText,
    Select,
  ],
  templateUrl: './duplicate-sponsors-tab.component.html',
})
export class DuplicateSponsorsTabComponent {
  public readonly store = inject(AwardShowCopyStore);

  public readonly scopeOptions = computed(() => [
    { value: WHOLE_SHOW, label: 'Whole Show' },
    ...this.store.categories().map((c) => ({ value: c.key, label: `Category: ${c.title || 'Untitled'}` })),
  ]);

  /** A sponsor whose category was left out shows for the whole show. */
  public scope(sponsor: CopySponsor): number {
    return this.store.categories().some((c) => c.key === sponsor.categoryKey) ? sponsor.categoryKey! : WHOLE_SHOW;
  }

  public setScope(sponsor: CopySponsor, value: number): void {
    this.store.patchSponsor(sponsor.key, { categoryKey: value || null });
  }
}

import { AsyncPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TablerIconsModule } from 'angular-tabler-icons';
import { InputText } from 'primeng/inputtext';
import { Select } from 'primeng/select';
import { Textarea } from 'primeng/textarea';

import { AwardColorPickerComponent } from '../award-color/award-color-picker.component';
import { AwardIconPickerComponent } from '../award-icon/award-icon-picker.component';
import { AwardNomineePickerComponent } from '../award-nominee-picker/award-nominee-picker.component';
import { moveItem } from '../move-item.function';

import {
  ManagePlayerDialogComponent,
  type ManagePlayerDialogResult,
} from 'src/app/pages/players-management/players/manage-player-dialog/manage-player-dialog.component';
import { AWARD_DECISION_MODE_LABELS } from 'src/app/services/award-show.service';
import { EnumsService } from 'src/app/services/enums.service';
import { MessageService } from 'src/app/services/message.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import { EmptyDataMessageComponent } from 'src/app/shared/components/empty-data-message/empty-data-message.component';
import { FileUploadComponent } from 'src/app/shared/components/file-upload/file-upload.component';
import { FormFieldComponent } from 'src/app/shared/ui/form/form-field.component';

import { type CopyCategory, type CopyNominee } from './award-show-copy';
import { AwardShowCopyStore } from './award-show-copy.store';

/** Pick a category on the left, edit it and its nominees on the right. */
@Component({
  selector: 'app-duplicate-categories-tab',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AsyncPipe,
    FormsModule,
    TablerIconsModule,
    CommonSharedModule,
    EmptyDataMessageComponent,
    FileUploadComponent,
    FormFieldComponent,
    AwardColorPickerComponent,
    AwardIconPickerComponent,
    AwardNomineePickerComponent,
    InputText,
    Select,
    Textarea,
  ],
  templateUrl: './duplicate-categories-tab.component.html',
})
export class DuplicateCategoriesTabComponent {
  private readonly messageService = inject(MessageService);
  public readonly store = inject(AwardShowCopyStore);

  public readonly modeLabels = AWARD_DECISION_MODE_LABELS;
  public readonly modeOptions$ = inject(EnumsService).getOptions('award_decision_mode');
  public copyFromKey: number | null = null;

  /** Other categories whose nominees can be added to the selected one. */
  public readonly copyFromOptions = computed(() =>
    this.store
      .categories()
      .filter((c) => c.key !== this.store.selected()?.key && c.nominees.length)
      .map((c) => ({ value: c.key, label: `${c.title || 'Untitled'} (${c.nominees.length})` }))
  );

  public initials(name: string): string {
    return name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0].toUpperCase())
      .join('');
  }

  public userIds(category: CopyCategory): number[] {
    return category.nominees.map((n) => n.userId);
  }

  public select(category: CopyCategory): void {
    this.copyFromKey = null;
    this.store.select(category.key);
  }

  public leaveOut(category: CopyCategory): void {
    const sponsors = this.store.sponsors().filter((s) => s.categoryKey === category.key).length;
    this.store.leaveOutCategory(category);
    if (sponsors) {
      this.messageService.info(
        `${sponsors === 1 ? 'Its Sponsor Now Shows' : `Its ${sponsors} Sponsors Now Show`} for the Whole Show. Restore the Category to Undo.`
      );
    }
  }

  public addPlayer(category: CopyCategory, user: { id: number; name: string; nickname?: string | null }): void {
    this.store.addNominees(category, [{ userId: user.id, name: user.name, nickname: user.nickname ?? null, avatarUrl: null }]);
  }

  public openAddPlayer(category: CopyCategory): void {
    this.messageService.openDialog<ManagePlayerDialogComponent, ManagePlayerDialogResult>(
      ManagePlayerDialogComponent,
      { mode: 'create' },
      (player) => {
        if (player) this.addPlayer(category, player);
      },
      { widthSize: 'md', disableClose: true }
    );
  }

  public copyNomineesIn(category: CopyCategory): void {
    const from = this.store.categories().find((c) => c.key === this.copyFromKey);
    if (from) this.store.addNominees(category, from.nominees);
    this.copyFromKey = null;
  }

  public removeNominee(category: CopyCategory, nominee: CopyNominee): void {
    this.setNominees(
      category,
      category.nominees.filter((n) => n !== nominee)
    );
  }

  public moveNominee(category: CopyCategory, index: number, delta: number): void {
    this.setNominees(category, moveItem(category.nominees, index, delta) ?? category.nominees);
  }

  public setNominees(category: CopyCategory, nominees: CopyNominee[]): void {
    this.store.patchCategory(category.key, { nominees });
  }

  /** Source nominees that were since removed here. */
  public missingOriginals(category: CopyCategory): CopyNominee[] {
    const ids = new Set(this.userIds(category));
    return this.store.originalNominees(category).filter((n) => !ids.has(n.userId));
  }

  public confirmRemoveAllNominees(): void {
    this.messageService
      .prompt(
        'Remove All Nominees?',
        `Start every category without nominees? This only affects the new show, and each category can restore its own.`,
        { acceptText: 'Remove All', rejectText: 'Cancel', danger: true }
      )
      .afterClosed()
      .subscribe((confirmed) => {
        if (confirmed) this.store.removeAllNominees();
      });
  }
}

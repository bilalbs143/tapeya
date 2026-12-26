import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TablerIconsModule } from 'angular-tabler-icons';

import { AwardIconComponent } from '../award-icon/award-icon.component';
import { categoryIconSvg } from '../award-icon/award-icons';
import { AwardNomineePickerComponent } from '../award-nominee-picker/award-nominee-picker.component';
import {
  type ManageAwardCategoryDialogData,
  ManageAwardCategoryDialogComponent,
} from '../manage-award-category-dialog/manage-award-category-dialog.component';
import { moveItem } from '../move-item.function';

import {
  ManagePlayerDialogComponent,
  type ManagePlayerDialogResult,
} from 'src/app/pages/players-management/players/manage-player-dialog/manage-player-dialog.component';
import {
  AWARD_DECISION_MODE_LABELS,
  type AwardCategory,
  type AwardDecisionMode,
  type AwardNominee,
  type AwardShowDetail,
  AwardShowService,
} from 'src/app/services/award-show.service';
import { MessageService } from 'src/app/services/message.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import { EmptyDataMessageComponent } from 'src/app/shared/components/empty-data-message/empty-data-message.component';

import { AwardShowDetailStateService } from './award-show-detail-state.service';
import type { AwardShowTabAction, HasAwardShowTabActions } from './award-show-tab-action';

@Component({
  selector: 'app-award-show-categories-tab',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TablerIconsModule, CommonSharedModule, EmptyDataMessageComponent, AwardNomineePickerComponent, AwardIconComponent],
  templateUrl: './award-show-categories-tab.component.html',
})
export class AwardShowCategoriesTabComponent implements HasAwardShowTabActions {
  private readonly showService = inject(AwardShowService);
  private readonly messageService = inject(MessageService);
  private readonly state = inject(AwardShowDetailStateService);

  public readonly show = this.state.show;
  public readonly isBusy = this.state.isBusy;
  public readonly modeLabels = AWARD_DECISION_MODE_LABELS;
  public readonly iconSvg = categoryIconSvg;

  public readonly allowedNewModes = computed<AwardDecisionMode[]>(() => {
    const rules = this.show()?.rules;
    if (!rules) return [];
    const modes: AwardDecisionMode[] = [];
    if (rules.can_add_fan_vote_category) modes.push('fan_vote');
    if (rules.can_add_curated_category) modes.push('curated');
    return modes;
  });

  public readonly headerActions = computed<AwardShowTabAction[]>(() =>
    this.allowedNewModes().length ? [{ label: 'Add Category', run: () => this.openCategoryDialog() }] : []
  );

  /** Add / remove categories and nominees follow the same rule per decision mode. */
  public canEditRoster(mode: AwardDecisionMode): boolean {
    return this.allowedNewModes().includes(mode);
  }

  public nomineeUserIds(category: AwardCategory): (number | null)[] {
    return category.nominees.map((n) => n.user_id);
  }

  public initials(name: string): string {
    return name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0].toUpperCase())
      .join('');
  }

  // ── Categories ───────────────────────────────────────────────────────────

  public openCategoryDialog(category?: AwardCategory): void {
    const show = this.show();
    if (!show) return;
    const data: ManageAwardCategoryDialogData = {
      showId: show.id,
      category,
      allowedModes: this.allowedNewModes(),
      canChangeDecisionMode: show.rules.can_change_decision_mode,
    };
    this.messageService.openDialog<ManageAwardCategoryDialogComponent, AwardShowDetail>(
      ManageAwardCategoryDialogComponent,
      data,
      (detail) => this.state.set(detail),
      { widthSize: 'sm', disableClose: true }
    );
  }

  public moveCategory(index: number, delta: number): void {
    const show = this.show();
    const next = show && moveItem(show.categories, index, delta);
    if (!show || !next) return;
    this.state.run(
      this.showService.reorderCategories(
        show.id,
        next.map((c) => c.id)
      )
    );
  }

  public confirmDeleteCategory(category: AwardCategory): void {
    this.state.confirmRun(
      'Delete Category?',
      `Delete "${category.title}" with its ${category.nominees.length} nominee(s)? This cannot be undone.`,
      { acceptText: 'Delete', danger: true },
      () => this.showService.deleteCategory(category.id)
    );
  }

  // ── Nominees ─────────────────────────────────────────────────────────────

  public addNominee(category: AwardCategory, user: { id: number }): void {
    this.state.run(this.showService.addNominee(category.id, user.id));
  }

  public openAddPlayer(category: AwardCategory): void {
    this.messageService.openDialog<ManagePlayerDialogComponent, ManagePlayerDialogResult>(
      ManagePlayerDialogComponent,
      { mode: 'create' },
      (player) => {
        if (player) this.addNominee(category, player);
      },
      { widthSize: 'md', disableClose: true }
    );
  }

  public moveNominee(category: AwardCategory, index: number, delta: number): void {
    const next = moveItem(category.nominees, index, delta);
    if (!next) return;
    this.state.run(
      this.showService.reorderNominees(
        category.id,
        next.map((n) => n.id)
      )
    );
  }

  public toggleOptOut(nominee: AwardNominee): void {
    this.state.run(this.showService.setNomineeOptOut(nominee.id, !nominee.opted_out_at));
  }

  public confirmRemoveNominee(nominee: AwardNominee): void {
    this.state.confirmRun(
      'Remove Nominee?',
      `Remove "${nominee.display_name}" from this category?`,
      { acceptText: 'Remove', danger: true },
      () => this.showService.removeNominee(nominee.id)
    );
  }
}

import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TablerIconsModule } from 'angular-tabler-icons';
import { TableModule } from 'primeng/table';

import { ManageAwardSponsorDialogComponent } from '../manage-award-sponsor-dialog/manage-award-sponsor-dialog.component';
import { moveItem } from '../move-item.function';

import { type AwardShowDetail, AwardShowService, type AwardSponsor } from 'src/app/services/award-show.service';
import { MessageService } from 'src/app/services/message.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import { EmptyDataMessageComponent } from 'src/app/shared/components/empty-data-message/empty-data-message.component';
import { EMPTY_CELL } from 'src/app/shared/constants/display.constants';
import { trackByRowId } from 'src/app/shared/functions/table-track-by.function';

import { AwardShowDetailStateService } from './award-show-detail-state.service';
import type { AwardShowTabAction, HasAwardShowTabActions } from './award-show-tab-action';

@Component({
  selector: 'app-award-show-sponsors-tab',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TablerIconsModule, TableModule, CommonSharedModule, EmptyDataMessageComponent],
  templateUrl: './award-show-sponsors-tab.component.html',
})
export class AwardShowSponsorsTabComponent implements HasAwardShowTabActions {
  public readonly trackByRowId = trackByRowId;
  private readonly showService = inject(AwardShowService);
  private readonly messageService = inject(MessageService);
  private readonly state = inject(AwardShowDetailStateService);

  public readonly show = this.state.show;
  public readonly isBusy = this.state.isBusy;
  public readonly emptyCell = EMPTY_CELL;
  public readonly headerActions = computed<AwardShowTabAction[]>(() => [{ label: 'Add Sponsor', run: () => this.openDialog() }]);

  public scopeLabel(sponsor: AwardSponsor): string {
    if (sponsor.category_id == null) return 'Whole Show';
    return this.show()?.categories.find((c) => c.id === sponsor.category_id)?.title ?? `Category #${sponsor.category_id}`;
  }

  public openDialog(sponsor?: AwardSponsor): void {
    const show = this.show();
    if (!show) return;
    this.messageService.openDialog<ManageAwardSponsorDialogComponent, AwardShowDetail>(
      ManageAwardSponsorDialogComponent,
      { show, sponsor },
      (detail) => this.state.set(detail),
      { widthSize: 'md', disableClose: true }
    );
  }

  public move(index: number, delta: number): void {
    const show = this.show();
    const next = show && moveItem(show.sponsors, index, delta);
    if (!show || !next) return;
    this.state.run(
      this.showService.reorderSponsors(
        show.id,
        next.map((s) => s.id)
      )
    );
  }

  public confirmDelete(sponsor: AwardSponsor): void {
    this.state.confirmRun(
      'Delete Sponsor?',
      `Delete "${sponsor.name}" and its logo? This cannot be undone.`,
      { acceptText: 'Delete', danger: true },
      () => this.showService.deleteSponsor(sponsor.id)
    );
  }
}

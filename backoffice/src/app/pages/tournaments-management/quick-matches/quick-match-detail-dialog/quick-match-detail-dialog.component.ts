import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { TablerIconsModule } from 'angular-tabler-icons';

import { MessageService } from 'src/app/services/message.service';
import {
  QuickMatchesService,
  type QuickMatchPlayer,
  type QuickMatchRow,
  type QuickMatchSide,
} from 'src/app/services/quick-matches.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import { EMPTY_CELL } from 'src/app/shared/constants/display.constants';
import { injectDialogData, injectDialogRef } from 'src/app/shared/ui/dialog/inject-dialog';
import { environment } from 'src/environments/environment';

export interface QuickMatchDetailDialogData {
  matchId: number;
}

@Component({
  selector: 'app-quick-match-detail-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonSharedModule, TablerIconsModule],
  templateUrl: './quick-match-detail-dialog.component.html',
})
export class QuickMatchDetailDialogComponent implements OnInit {
  public readonly data = injectDialogData<QuickMatchDetailDialogData>();
  public readonly dialogRef = injectDialogRef();
  private readonly quickMatches = inject(QuickMatchesService);
  private readonly messageService = inject(MessageService);

  public match: QuickMatchRow | null = null;
  public readonly isLoading = signal(true);
  public readonly emptyCell = EMPTY_CELL;

  public ngOnInit(): void {
    this.reload();
  }

  public get scorecardUrl(): string {
    if (!this.match) return '';
    return `${environment.appUrl.replace(/\/$/, '')}/scorecard/match/${this.match.id}`;
  }

  public get canCancel(): boolean {
    const status = this.match?.status;
    return status != null && status !== 'completed' && status !== 'cancelled';
  }

  public openScorecard(): void {
    const url = this.scorecardUrl;
    if (!url) return;
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  public playerLabel(player: QuickMatchPlayer): string {
    return player.name || player.nickname || `Player ${player.id}`;
  }

  public sidePlayers(side: QuickMatchSide | null): QuickMatchPlayer[] {
    return side?.players ?? [];
  }

  public cancelMatch(): void {
    if (!this.match || !this.canCancel) return;
    this.messageService.openPromptDialog(
      'Cancel Quick Match?',
      'This cancels the match for abuse or safety. Teams and players are kept.',
      'Cancel Match',
      'Keep',
      () => this.quickMatches.cancel(this.match!.id),
      this.match,
      () => {
        this.dialogRef.close(true);
      }
    );
  }

  private reload(): void {
    this.isLoading.set(true);
    this.quickMatches.getById(this.data.matchId).subscribe({
      next: (res) => {
        this.match = res.data;
        this.isLoading.set(false);
      },
      error: () => {
        this.isLoading.set(false);
        this.messageService.error('Failed to load quick match.');
      },
    });
  }
}

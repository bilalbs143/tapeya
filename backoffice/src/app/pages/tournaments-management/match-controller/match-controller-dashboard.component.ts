import { CommonModule, DOCUMENT } from '@angular/common';
import { Component, DestroyRef, NgZone, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Select } from 'primeng/select';
import { Subject, forkJoin, switchMap } from 'rxjs';

import { BackofficeReverbService } from 'src/app/services/backoffice-reverb.service';
import {
  type GraphicDispatchContext,
  type MatchGraphicPlayerPick,
  formatCommandToken,
  graphicActionKey,
  graphicActionTooltip,
  groupPlayerPickKind,
  hasPlayerPickRoster,
  isGraphicActionDisabled,
  isGraphicActionHidden,
  isPlayerPickGroup as catalogIsPlayerPickGroup,
  playerOfMatchUserIdFromContext,
  resolveGraphicDispatch,
} from 'src/app/services/graphic-command-dispatcher';
import {
  MatchGraphicService,
  type GraphicCatalogAction,
  type GraphicCatalogGroup,
  type GraphicTheme,
  type MatchGraphicCaption,
  type MatchGraphicCommand,
  type MatchGraphicInningsSide,
  type MatchGraphicPlayerListsPayload,
  type MatchGraphicSession,
} from 'src/app/services/match-graphic.service';
import { MessageService } from 'src/app/services/message.service';
import { TournamentMatchesService, type TournamentMatchRow } from 'src/app/services/tournament-matches.service';
import { CommonSharedModule } from 'src/app/shared/common.module';
import { FormFieldComponent } from 'src/app/shared/ui/form/form-field.component';

import {
  ControllerSettingsDialogComponent,
  type ControllerSettingsDialogData,
} from './controller-settings-dialog/controller-settings-dialog.component';
import { LiveMatchStateComponent } from './live-match-state/live-match-state.component';
import { LiveStreamDialogComponent, type LiveStreamDialogData } from './live-stream-dialog/live-stream-dialog.component';
import { LiveStreamHeaderStatusComponent } from './live-stream-header-status/live-stream-header-status.component';
import { MatchCaptionDialogComponent, type MatchCaptionDialogData } from './match-caption-dialog/match-caption-dialog.component';

/** Batter row from graphic session `context.batters` (ids for command payloads). */
export interface LiveBatterContextRow {
  id: number;
  team_id?: number;
  name: string;
  runs: number;
  balls: number;
  on_strike?: boolean;
}

export interface BatterCommandCardView {
  roleLabel: string;
  batter: LiveBatterContextRow | null;
  pick: MatchGraphicPlayerPick | null;
}

/** Controller catalog layout bands (order matches GraphicCommandTypeEnum). */
const CATALOG_LAYOUT_BANDS: ReadonlyArray<{ id: string; groupIds: readonly string[] }> = [
  { id: 'lower-third', groupIds: ['LOWER_THIRD'] },
  { id: 'full-screen', groupIds: ['FULL_SCREEN'] },
  {
    id: 'features',
    groupIds: ['TOUR_HITS', 'FULL_SCREEN_TRANSITION', 'BREAK', 'TOURNAMENT', 'CHART'],
  },
  { id: 'players', groupIds: ['BATSMAN_STATS', 'BOWLER_STATS', 'CAPTION'] },
];

type CatalogLayoutBand = { id: string; groups: GraphicCatalogGroup[] };

@Component({
  selector: 'app-match-controller-dashboard',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    Select,
    LiveMatchStateComponent,
    LiveStreamHeaderStatusComponent,
    CommonSharedModule,
    FormFieldComponent,
  ],
  templateUrl: './match-controller-dashboard.component.html',
  styleUrl: './match-controller-dashboard.component.scss',
})
export class MatchControllerDashboardComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly doc = inject(DOCUMENT);
  private readonly matchRows = inject(TournamentMatchesService);
  private readonly graphicService = inject(MatchGraphicService);
  private readonly reverbService = inject(BackofficeReverbService);
  private readonly messageService = inject(MessageService);
  private readonly ngZone = inject(NgZone);

  /** Serializes context_hash refetches so stale responses cannot overwrite fresher session data. */
  private readonly sessionContextRefresh$ = new Subject<void>();

  public readonly isFullscreen = signal(false);
  /** Bumped when stream config dialog mutates setup so header status reloads. */
  public readonly streamRefreshToken = signal(0);

  private readonly onFullscreenChanged = (): void => {
    this.ngZone.run(() => {
      this.isFullscreen.set(!!this.doc.fullscreenElement);
    });
  };

  public matchId!: number;
  public match: TournamentMatchRow | null = null;
  public session: MatchGraphicSession | null = null;
  public themesList: GraphicTheme[] = [];
  public catalogGroups: GraphicCatalogGroup[] = [];
  public captions: MatchGraphicCaption[] = [];
  public playerLists: MatchGraphicPlayerListsPayload | null = null;
  public selectedBatsman: MatchGraphicPlayerPick | null = null;
  public selectedBowler: MatchGraphicPlayerPick | null = null;
  public readonly loading = signal(true);
  private readonly sendingKeys = signal<ReadonlySet<string>>(new Set());
  public clearingRecent = false;
  private cachedBatsmanPickOptions: { key: string; value: MatchGraphicPlayerPick; label: string }[] = [];
  private cachedBowlerPickOptions: { key: string; value: MatchGraphicPlayerPick; label: string }[] = [];
  /** Cleanup function returned by BackofficeReverbService.listenMatchGraphics. */
  private graphicsChannelCleanup: (() => void) | null = null;

  /** At most one caption per match; API enforces the same. */
  public get caption(): MatchGraphicCaption | null {
    return this.captions[0] ?? null;
  }

  /**
   * Match row or merged graphics context — used to swap live score for a
   * compact result callout after the game ends.
   */
  public get isMatchCompleted(): boolean {
    if (this.match?.status === 'completed') {
      return true;
    }
    const slice = this.session?.context?.['match'] as Record<string, unknown> | undefined;
    return slice?.['is_completed'] === true;
  }

  /** Plain-language result for the description-style callout. */
  public get matchResultDescription(): string {
    const fromRow = this.match?.result_summary?.trim();
    if (fromRow) {
      return fromRow;
    }
    const slice = this.session?.context?.['match'] as Record<string, unknown> | undefined;
    const fromCtx = typeof slice?.['result_summary'] === 'string' ? String(slice['result_summary']).trim() : '';
    if (fromCtx) {
      return fromCtx;
    }
    return 'This match is complete.';
  }

  public get headerSubtitle(): string {
    if (!this.match) {
      return '';
    }
    const home = this.match.home_team?.name ?? 'Home';
    const away = this.match.away_team?.name ?? 'Away';
    const when = [this.match.match_date, this.match.match_time].filter(Boolean).join(' ');
    return when ? `${home} · vs · ${away} — ${when}` : `${home} · vs · ${away}`;
  }

  public ngOnInit(): void {
    this.doc.defaultView?.addEventListener('fullscreenchange', this.onFullscreenChanged);

    // Leave the graphics channel when this component is destroyed.
    this.destroyRef.onDestroy(() => {
      this.doc.defaultView?.removeEventListener('fullscreenchange', this.onFullscreenChanged);
      this.graphicsChannelCleanup?.();
      this.graphicsChannelCleanup = null;
      if (this.doc.fullscreenElement) {
        void this.doc.exitFullscreen().catch(() => undefined);
      }
    });

    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const id = params.get('matchId');
      if (!id) {
        void this.router.navigate(['/tournaments-management/tournaments']);
        return;
      }
      this.matchId = Number(id);
      this.loadAll();
    });

    this.sessionContextRefresh$
      .pipe(
        switchMap(() => this.graphicService.getSession(this.matchId)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (fresh) => {
          const prevInnings = this.session?.context?.['innings_number'];
          this.session = fresh.data;
          const newInnings = fresh.data.context?.['innings_number'];
          if (prevInnings !== newInnings) {
            this.selectedBatsman = null;
            this.selectedBowler = null;
          }
          this.rebuildPickOptionsCache();
        },
        error: (err: unknown) => this.messageService.httpError(err),
      });
  }

  public loadAll(): void {
    this.loading.set(true);
    forkJoin({
      match: this.matchRows.getById(this.matchId),
      session: this.graphicService.getSessionOptional(this.matchId),
      themes: this.graphicService.listThemes(),
      catalog: this.graphicService.getCommandCatalog(),
      captions: this.graphicService.listCaptions(this.matchId),
      playerLists: this.graphicService.getGraphicPlayerLists(this.matchId),
    }).subscribe({
      next: ({ match, session, themes, catalog, captions, playerLists }) => {
        this.match = match.data;
        this.session = session.data;
        this.themesList = themes.data ?? [];
        this.catalogGroups = catalog.data?.groups ?? [];
        this.captions = captions.data ?? [];
        this.playerLists = playerLists.data ?? null;
        this.selectedBatsman = null;
        this.selectedBowler = null;
        this.rebuildPickOptionsCache();
        this.loading.set(false);
        if (this.session) {
          this.subscribeToGraphicsChannel();
        } else {
          this.graphicsChannelCleanup?.();
          this.graphicsChannelCleanup = null;
        }
      },
      error: (err: unknown) => {
        this.loading.set(false);
        this.messageService.httpError(err);
      },
    });
  }

  public openCaptionDialog(): void {
    const data: MatchCaptionDialogData = {
      matchId: this.matchId,
      caption: this.caption ?? undefined,
    };
    this.messageService.openDialog<MatchCaptionDialogComponent, boolean>(
      MatchCaptionDialogComponent,
      data,
      (mutated) => {
        if (mutated) {
          this.refreshCaptions();
        }
      },
      { width: '520px', disableClose: false }
    );
  }

  public captionManageTooltip(): string {
    if (!this.caption) {
      return 'Add a match caption for Custom graphics commands';
    }
    return `${this.caption.title} — ${this.caption.description}`;
  }

  public openSettings(): void {
    if (!this.match) {
      return;
    }
    const data: ControllerSettingsDialogData = {
      matchId: this.matchId,
      match: this.match,
      session: this.session,
      themes: this.themesList,
    };
    this.messageService.openDialog<ControllerSettingsDialogComponent, boolean>(
      ControllerSettingsDialogComponent,
      data,
      (saved) => {
        if (saved) {
          this.loadAll();
        }
      },
      { width: '640px', disableClose: false }
    );
  }

  public openStreamDialog(): void {
    if (!this.match) {
      return;
    }
    const data: LiveStreamDialogData = {
      matchId: this.matchId,
      homeTeamName: this.match.home_team?.name ?? 'Home',
      awayTeamName: this.match.away_team?.name ?? 'Away',
      onStreamMutated: () => this.streamRefreshToken.update((n) => n + 1),
    };
    this.messageService.openDialog<LiveStreamDialogComponent, boolean>(
      LiveStreamDialogComponent,
      data,
      (mutated) => {
        if (mutated) {
          this.streamRefreshToken.update((n) => n + 1);
        }
      },
      { width: '720px', disableClose: false }
    );
  }

  public send(action: GraphicCatalogAction): void {
    const result = resolveGraphicDispatch(action, this.dispatchContext());
    switch (result.kind) {
      case 'backoffice_only':
        if (result.handler === 'open_caption_dialog') {
          this.openCaptionDialog();
        }
        return;
      case 'blocked':
        if (result.message) {
          this.messageService.warning(result.message);
        }
        return;
      case 'send':
        this.dispatchGraphicCommand(action, result.payload);
    }
  }

  /** Only the command in-flight is disabled; avoids dimming the whole catalog. */
  public isActionSending(a: GraphicCatalogAction): boolean {
    return this.sendingKeys().has(graphicActionKey(a));
  }

  public isActionSendingForPick(a: GraphicCatalogAction, pick: MatchGraphicPlayerPick | null): boolean {
    if (!pick) {
      return false;
    }
    return this.sendingKeys().has(`${graphicActionKey(a)}:${pick.user_id}`);
  }

  /** Primary styling only for the graphic currently on air. */
  public isActionOnAir(a: GraphicCatalogAction): boolean {
    const active = this.session?.active_command;
    if (!active) {
      return false;
    }
    return active.command_type === a.command_type && active.command_key === a.command_key;
  }

  public isActionOnAirForPick(a: GraphicCatalogAction, pick: MatchGraphicPlayerPick | null): boolean {
    if (!pick || !this.isActionOnAir(a)) {
      return false;
    }
    const payload = this.session?.active_command?.payload;
    const activeUserId = Number(payload?.['user_id']);
    return activeUserId > 0 && activeUserId === Number(pick.user_id);
  }

  /** Live innings from session context (scoring / Reverb). */
  private liveInningsNumber(): 1 | 2 {
    const inn = this.session?.context?.['innings_number'];
    return inn === 2 ? 2 : 1;
  }

  private dispatchContext(): GraphicDispatchContext {
    const matchSlice = this.session?.context?.['match'] as Record<string, unknown> | undefined;

    return {
      caption: this.caption,
      captionsCount: this.captions.length,
      playerLists: this.playerLists,
      selectedBatsman: this.selectedBatsman,
      selectedBowler: this.selectedBowler,
      playerOfMatchUserId: playerOfMatchUserIdFromContext(matchSlice),
      batsmanPickOptionsCount: this.cachedBatsmanPickOptions.length,
      bowlerPickOptionsCount: this.cachedBowlerPickOptions.length,
    };
  }

  private buildCommandPayloadWithInnings(base: Record<string, unknown> | null): Record<string, unknown> {
    return {
      innings_number: this.liveInningsNumber(),
      ...(base ?? {}),
    };
  }

  private dispatchGraphicCommand(action: GraphicCatalogAction, payload: Record<string, unknown> | null): void {
    const actionKey = graphicActionKey(action);
    const uid = typeof payload?.['user_id'] === 'number' ? payload['user_id'] : null;
    const inflightKey = uid != null ? `${actionKey}:${uid}` : actionKey;
    this.addSendingKey(inflightKey);
    this.graphicService
      .sendCommand(this.matchId, {
        command_type: action.command_type,
        command_key: action.command_key,
        display_mode: action.display_mode,
        activate: true,
        payload: this.buildCommandPayloadWithInnings(payload),
      })
      .subscribe({
        next: (res) => {
          this.removeSendingKey(inflightKey);
          this.messageService.success(`Sent: ${action.label}`);
          this.applyActiveCommandIfFresh(res.data);
        },
        error: () => {
          this.removeSendingKey(inflightKey);
        },
      });
  }

  private addSendingKey(key: string): void {
    this.sendingKeys.update((keys) => {
      const next = new Set(keys);
      next.add(key);
      return next;
    });
  }

  private removeSendingKey(key: string): void {
    this.sendingKeys.update((keys) => {
      if (!keys.has(key)) {
        return keys;
      }
      const next = new Set(keys);
      next.delete(key);
      return next;
    });
  }

  private currentActiveCommandId(): number {
    const fromSession = this.session?.active_command_id;
    if (typeof fromSession === 'number' && fromSession > 0) {
      return fromSession;
    }
    const fromCmd = this.session?.active_command?.id;
    if (typeof fromCmd === 'number' && fromCmd > 0) {
      return fromCmd;
    }
    return 0;
  }

  /** Ignore out-of-order Reverb / HTTP updates when a newer command is already active. */
  private shouldApplyActiveCommand(incomingId: number): boolean {
    if (!incomingId || incomingId <= 0) {
      return true;
    }
    const currentId = this.currentActiveCommandId();
    if (!currentId || currentId <= 0) {
      return true;
    }
    return incomingId >= currentId;
  }

  private applyActiveCommandIfFresh(cmd: MatchGraphicCommand): void {
    const incomingId = cmd.id ?? 0;
    if (!this.shouldApplyActiveCommand(incomingId)) {
      return;
    }
    if (!this.session) {
      return;
    }
    const prev = this.session.recent_commands ?? [];
    const commandId = incomingId > 0 ? incomingId : cmd.id;
    this.session = {
      ...this.session,
      active_command: cmd,
      active_command_id: commandId > 0 ? commandId : this.session.active_command_id,
      recent_commands: [cmd, ...prev.filter((c) => c.id !== cmd.id)].slice(0, 30),
    };
  }

  private subscribeToGraphicsChannel(): void {
    // Leave any previously subscribed channel first.
    this.graphicsChannelCleanup?.();

    // Ensure Echo exists (normally created from the shell header). Match controller
    // can load before the header runs ngOnInit, or operators may deep-link here.
    this.reverbService.connect();

    this.graphicsChannelCleanup = this.reverbService.listenMatchGraphics(
      this.matchId,
      (event) => {
        // Another operator activated a command — update the active graphic chip.
        if (this.session) {
          const prevHash = this.session.context_hash ?? null;
          const nextHash = (event['context_hash'] as string | null | undefined) ?? null;
          const graphicThemeId = event['graphic_theme_id'] as number | null | undefined;
          const config = event['config'] as Record<string, unknown> | null | undefined;
          const pendingPlayers = event['pending_players'] as Record<string, unknown> | null | undefined;
          this.session = {
            ...this.session,
            ...(nextHash != null ? { context_hash: nextHash } : {}),
            ...(graphicThemeId != null ? { graphic_theme_id: graphicThemeId } : {}),
            ...('config' in event ? { config: config ?? null } : {}),
            ...('pending_players' in event ? { pending_players: pendingPlayers ?? null } : {}),
          };
          this.applyActiveCommandIfFresh(this.commandFromGraphicActivatedEvent(event));

          // Full context is not sent on WebSocket (Pusher payload limit).
          if (nextHash != null && nextHash !== prevHash) {
            this.sessionContextRefresh$.next();
          }
        }
      },
      () => {
        // Caption was saved or deleted by another operator — refresh the list.
        this.refreshCaptions();
      }
    );
  }

  public async toggleFullscreen(): Promise<void> {
    const root = this.doc.documentElement;
    try {
      if (this.doc.fullscreenElement) {
        const d = this.doc as Document & { webkitExitFullscreen?: () => Promise<void> | void };
        if (typeof this.doc.exitFullscreen === 'function') {
          await this.doc.exitFullscreen();
        } else if (typeof d.webkitExitFullscreen === 'function') {
          await Promise.resolve(d.webkitExitFullscreen());
        }
      } else {
        const el = root as HTMLElement & {
          webkitRequestFullscreen?: () => Promise<void> | void;
        };
        if (typeof el.requestFullscreen === 'function') {
          await el.requestFullscreen();
        } else if (typeof el.webkitRequestFullscreen === 'function') {
          await Promise.resolve(el.webkitRequestFullscreen());
        } else {
          this.messageService.error('Full screen is not supported in this browser.');
        }
      }
    } catch {
      this.messageService.error('Could not enter or exit full screen.');
    }
  }

  public fullscreenToggleLabel(): string {
    return this.isFullscreen() ? 'Exit Full Screen' : 'Full Screen';
  }

  public confirmClearRecentCommands(): void {
    this.messageService
      .prompt('Clear Recent Commands', 'Remove all command history for this match? The active on-air graphic will be cleared.', {
        acceptText: 'Clear All',
        rejectText: 'Cancel',
      })
      .afterClosed()
      .subscribe((ok) => {
        if (!ok) {
          return;
        }
        this.clearingRecent = true;
        this.graphicService.clearCommandHistory(this.matchId).subscribe({
          next: (res) => {
            this.clearingRecent = false;
            if (res.message) {
              this.messageService.success(res.message);
            }
            if (res.data) {
              this.session = res.data;
            } else {
              this.graphicService.getSession(this.matchId).subscribe({
                next: (s) => {
                  this.session = s.data;
                },
                error: (err: unknown) => this.messageService.httpError(err),
              });
            }
          },
          error: (err: unknown) => {
            this.clearingRecent = false;
            this.messageService.httpError(err);
          },
        });
      });
  }

  private refreshCaptions(): void {
    this.graphicService.listCaptions(this.matchId).subscribe({
      next: (res) => (this.captions = res.data ?? []),
      error: (err: unknown) => this.messageService.httpError(err),
    });
  }

  /**
   * Public Reverb payload uses `command_id`; admin API resources use `id`.
   */
  private commandIdFromGraphicActivatedEvent(event: Record<string, unknown>): number | null {
    const raw = event['command_id'] ?? event['id'];
    return typeof raw === 'number' ? raw : Number(raw) || null;
  }

  private commandFromGraphicActivatedEvent(event: Record<string, unknown>): MatchGraphicCommand {
    const id = this.commandIdFromGraphicActivatedEvent(event);
    const sidRaw = event['session_id'] ?? event['match_graphic_session_id'];
    const sessionId = typeof sidRaw === 'number' ? sidRaw : Number(sidRaw) || 0;
    return {
      id: id ?? 0,
      match_graphic_session_id: sessionId,
      command_type: typeof event['command_type'] === 'string' ? event['command_type'] : '',
      command_key: typeof event['command_key'] === 'string' ? event['command_key'] : '',
      payload: (event['payload'] as Record<string, unknown> | null) ?? null,
      display_mode: (event['display_mode'] as string | null) ?? null,
      created_at: null,
    };
  }

  /** Hide backoffice-only caption slot when a caption already exists. */
  public hideCatalogAction(a: GraphicCatalogAction): boolean {
    return isGraphicActionHidden(a, this.dispatchContext());
  }

  public catalogActionTooltip(a: GraphicCatalogAction): string {
    return graphicActionTooltip(a, this.dispatchContext());
  }

  /** Catalog panels grouped into fixed layout bands for the controller grid. */
  public get catalogBands(): CatalogLayoutBand[] {
    const byId = new Map(this.catalogGroups.map((group) => [group.id, group]));
    const used = new Set<string>();
    const bands: CatalogLayoutBand[] = [];

    for (const band of CATALOG_LAYOUT_BANDS) {
      const groups = band.groupIds.map((id) => byId.get(id)).filter((group): group is GraphicCatalogGroup => group != null);
      if (groups.length === 0) {
        continue;
      }
      for (const group of groups) {
        used.add(group.id);
      }
      bands.push({ id: band.id, groups });
    }

    const rest = this.catalogGroups.filter((group) => !used.has(group.id));
    if (rest.length > 0) {
      bands.push({ id: 'other', groups: rest });
    }

    return bands;
  }

  /** Firing a graphic command for a player-controller card with an explicit pick. */
  public sendWithPick(action: GraphicCatalogAction, pick: MatchGraphicPlayerPick | null): void {
    if (!pick) {
      this.messageService.warning('No player in this slot yet — wait for live line-up or pick pending players in scoring.');
      return;
    }
    this.dispatchGraphicCommand(action, { user_id: pick.user_id, team_id: pick.team_id });
  }

  /** Convenience getter — catalog group whose actions require a batsman pick. */
  public get playerBatsmanGroup(): GraphicCatalogGroup | null {
    return this.catalogGroups.find((g) => groupPlayerPickKind(g) === 'batsman') ?? null;
  }

  /** Convenience getter — catalog group whose actions require a bowler pick. */
  public get playerBowlerGroup(): GraphicCatalogGroup | null {
    return this.catalogGroups.find((g) => groupPlayerPickKind(g) === 'bowler') ?? null;
  }

  /** Live batter array straight from the graphic session context. */
  public get liveBatters(): LiveBatterContextRow[] {
    const raw = this.session?.context?.['batters'];
    return Array.isArray(raw) ? (raw as LiveBatterContextRow[]) : [];
  }

  /** Live bowler straight from the graphic session context. */
  public get liveBowler(): {
    name: string;
    figures: string;
    overs: string;
    user_id?: number;
    team_id?: number;
  } | null {
    return (
      (this.session?.context?.['bowler'] as {
        name: string;
        figures: string;
        overs: string;
        user_id?: number;
        team_id?: number;
      } | null) ?? null
    );
  }

  /**
   * Striker / non-striker quick-action cards: each row uses the live crease batter
   * (from session context), not the manual catalog dropdown.
   */
  public batterCommandCards(): BatterCommandCardView[] {
    const rows = this.liveBatters;
    const striker = rows.find((b) => b.on_strike) ?? rows[0] ?? null;
    const nonStriker =
      rows.length < 2 ? null : (rows.find((b) => striker == null || Number(b.id) !== Number(striker.id)) ?? null);
    return [
      {
        roleLabel: 'Striker',
        batter: striker,
        pick: this.pickFromLiveBatter(striker),
      },
      {
        roleLabel: 'Non-Striker',
        batter: nonStriker,
        pick: this.pickFromLiveBatter(nonStriker),
      },
    ];
  }

  /** Payload pick for the live bowler card (falls back to manual bowler pick). */
  public liveBowlerCommandPick(): MatchGraphicPlayerPick | null {
    const b = this.liveBowler;
    // JSON may stringify ids — `typeof x === 'number'` was too strict for the card buttons.
    const uid = Number(b?.user_id);
    const tid = Number(b?.team_id);
    if (uid > 0 && tid > 0) {
      return { user_id: uid, team_id: tid };
    }
    return this.selectedBowler;
  }

  public playerBatsmanCardTooltip(action: GraphicCatalogAction, card: BatterCommandCardView): string {
    const who = card.batter?.name?.trim() ? ` — ${card.batter.name}` : '';
    return `${action.label}${who}`;
  }

  public playerBowlerCardTooltip(action: GraphicCatalogAction): string {
    const nm = this.liveBowler?.name?.trim();
    const who = nm ? ` — ${nm}` : '';
    return `${action.label}${who}`;
  }

  private pickFromLiveBatter(b: LiveBatterContextRow | null): MatchGraphicPlayerPick | null {
    if (!b) {
      return null;
    }
    const id = Number(b.id);
    if (!Number.isFinite(id) || id <= 0) {
      return null;
    }
    const tid = Number(b.team_id);
    if (Number.isFinite(tid) && tid > 0) {
      return { user_id: id, team_id: tid };
    }
    return this.resolvePickFromRoster(id);
  }

  private resolvePickFromRoster(userId: number): MatchGraphicPlayerPick | null {
    if (!this.playerLists) {
      return null;
    }
    for (const side of [this.playerLists.home_team, this.playerLists.away_team]) {
      if (side.players.some((p) => Number(p.user_id) === userId)) {
        return { user_id: userId, team_id: side.id };
      }
    }
    return null;
  }

  public isPlayerPickGroup(group: GraphicCatalogGroup): boolean {
    return catalogIsPlayerPickGroup(group);
  }

  public onPlayerPickChange(group: GraphicCatalogGroup, value: MatchGraphicPlayerPick | null): void {
    const kind = groupPlayerPickKind(group);
    if (kind === 'batsman') {
      this.selectedBatsman = value;
    } else if (kind === 'bowler') {
      this.selectedBowler = value;
    }
  }

  public playerPickKey(group: GraphicCatalogGroup): string | null {
    const pick = this.playerPickValue(group);
    if (!pick) {
      return null;
    }
    return `${pick.team_id}-${pick.user_id}`;
  }

  public onPlayerPickKeyChange(group: GraphicCatalogGroup, key: string | null): void {
    if (!key) {
      this.onPlayerPickChange(group, null);
      return;
    }
    const [teamRaw, userRaw] = key.split('-');
    const team_id = Number(teamRaw);
    const user_id = Number(userRaw);
    if (!Number.isFinite(team_id) || !Number.isFinite(user_id)) {
      this.onPlayerPickChange(group, null);
      return;
    }
    this.onPlayerPickChange(group, { team_id, user_id });
  }

  public playerPickLabel(group: GraphicCatalogGroup): string {
    const kind = groupPlayerPickKind(group);
    if (kind === 'batsman') {
      return 'Batsman';
    }
    if (kind === 'bowler') {
      return 'Bowler';
    }
    return 'Player';
  }

  public playerPickValue(group: GraphicCatalogGroup): MatchGraphicPlayerPick | null {
    const kind = groupPlayerPickKind(group);
    if (kind === 'batsman') {
      return this.selectedBatsman;
    }
    if (kind === 'bowler') {
      return this.selectedBowler;
    }
    return null;
  }

  private rebuildPickOptionsCache(): void {
    this.cachedBatsmanPickOptions = this.buildBatsmanPickOptions();
    this.cachedBowlerPickOptions = this.buildBowlerPickOptions();
  }

  /** Batting side for the live innings; bowlers are excluded from this list. */
  private buildBatsmanPickOptions(): { key: string; value: MatchGraphicPlayerPick; label: string }[] {
    const side = this.inningsSideForSelection();
    if (!side) {
      return this.buildAllPlayerPickOptions();
    }
    return this.playersOptionsForTeam(side.batting_team_id);
  }

  /** Bowling side for the live innings. */
  private buildBowlerPickOptions(): { key: string; value: MatchGraphicPlayerPick; label: string }[] {
    const side = this.inningsSideForSelection();
    if (!side) {
      return this.buildAllPlayerPickOptions();
    }
    return this.playersOptionsForTeam(side.bowling_team_id);
  }

  public pickOptionsForGroup(group: GraphicCatalogGroup): { key: string; value: MatchGraphicPlayerPick; label: string }[] {
    const kind = groupPlayerPickKind(group);
    if (kind === 'batsman') {
      return this.cachedBatsmanPickOptions;
    }
    if (kind === 'bowler') {
      return this.cachedBowlerPickOptions;
    }
    return [];
  }

  private inningsSideForSelection(): MatchGraphicInningsSide | null {
    const rows = this.playerLists?.innings_sides;
    if (!rows?.length) {
      return null;
    }
    return rows.find((r) => r.innings_number === this.liveInningsNumber()) ?? null;
  }

  private playersOptionsForTeam(teamId: number): { key: string; value: MatchGraphicPlayerPick; label: string }[] {
    if (!this.playerLists) {
      return [];
    }
    const side = [this.playerLists.home_team, this.playerLists.away_team].find((t) => t.id === teamId);
    if (!side) {
      return [];
    }
    const teamName = side.name ?? 'Team';
    return side.players.map((p) => {
      const role = p.playing_role ? ` (${p.playing_role})` : '';
      return {
        key: `${side.id}-${p.user_id}`,
        value: { team_id: side.id, user_id: p.user_id },
        label: `${teamName} — ${p.name}${role}`,
      };
    });
  }

  private buildAllPlayerPickOptions(): { key: string; value: MatchGraphicPlayerPick; label: string }[] {
    if (!this.playerLists) {
      return [];
    }
    const out: { key: string; value: MatchGraphicPlayerPick; label: string }[] = [];
    for (const side of [this.playerLists.home_team, this.playerLists.away_team]) {
      out.push(...this.playersOptionsForTeam(side.id));
    }
    return out;
  }

  public get hasPlayerPickRoster(): boolean {
    return hasPlayerPickRoster(this.playerLists);
  }

  public playerPickActionDisabled(_group: GraphicCatalogGroup, action: GraphicCatalogAction): boolean {
    return isGraphicActionDisabled(action, this.dispatchContext());
  }

  /** Title-case a SNAKE_UPPER API token for display (e.g. `LAST_WICKET` → Last Wicket). */
  public formatCommandToken(token: string): string {
    return formatCommandToken(token);
  }

  // ── Live match state (read from session.context, updated via Reverb) ──────
  // Logic lives in LiveMatchStateComponent; parent only passes session.context.
}

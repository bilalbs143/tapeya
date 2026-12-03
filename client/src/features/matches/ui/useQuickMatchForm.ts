import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import type { TournamentTeam } from '@/features/tournaments';

import { getApiErrorMessage } from '@/shared/api/errors';
import { toast } from '@/shared/ui/toast';

import { useCreateQuickMatchMutation } from '../api/matchesApi';
import { useLazyGetTeamSquadQuery } from '../api/matchSquadApi';
import {
  QUICK_MATCH_DEFAULT_OVERS,
  QUICK_MATCH_DEFAULT_PLAYERS,
  type QuickMatchAddMode,
  quickMatchSetupStatus,
  type QuickMatchSide,
} from '../lib/quickMatchForm';
import { buildQuickMatchPayload, quickMatchGate, type QuickMatchPlayer } from '../lib/quickMatchPayload';
import { matchRoutes } from '../routes';

/** Free overs/players steppers; toss only when both sides are a full XI. */
export function useQuickMatchForm() {
  const navigate = useNavigate();
  const [createMatch, { isLoading }] = useCreateQuickMatchMutation();
  const [homeName, setHomeName] = useState('');
  const [awayName, setAwayName] = useState('');
  // Saved team behind each side; typing a new name drops it (a new side is created on submit).
  const [homeTeamId, setHomeTeamId] = useState<number | null>(null);
  const [awayTeamId, setAwayTeamId] = useState<number | null>(null);
  const [pickingTeam, setPickingTeam] = useState<QuickMatchSide | null>(null);
  const [loadSquad] = useLazyGetTeamSquadQuery();
  const [homePlayers, setHomePlayers] = useState<QuickMatchPlayer[]>([]);
  const [awayPlayers, setAwayPlayers] = useState<QuickMatchPlayer[]>([]);
  const [adding, setAdding] = useState<{ side: QuickMatchSide; mode: QuickMatchAddMode } | null>(null);
  const [overs, setOvers] = useState(QUICK_MATCH_DEFAULT_OVERS);
  const [players, setPlayers] = useState(QUICK_MATCH_DEFAULT_PLAYERS);

  const gate = quickMatchGate({
    overs,
    playersPerSide: players,
    homeName,
    awayName,
    homePlayers,
    awayPlayers,
  });
  const takenIds = [...homePlayers, ...awayPlayers].flatMap((player) => (player.userId != null ? [player.userId] : []));
  const status = quickMatchSetupStatus(gate, homeName, awayName, homePlayers.length, awayPlayers.length, players);

  function setSideSize(next: number) {
    setPlayers(next);
    if (homePlayers.length > next) setHomePlayers((list) => list.slice(0, next));
    if (awayPlayers.length > next) setAwayPlayers((list) => list.slice(0, next));
  }

  function addPlayer(side: QuickMatchSide, player: QuickMatchPlayer) {
    const list = side === 'home' ? homePlayers : awayPlayers;
    if (list.length >= players) {
      toast({ title: `This side already has ${players} players.`, tone: 'error' });
      return;
    }
    if (side === 'home') setHomePlayers((current) => [...current, player]);
    else setAwayPlayers((current) => [...current, player]);
  }

  function renameSide(side: QuickMatchSide, name: string) {
    if (side === 'home') {
      setHomeName(name);
      setHomeTeamId(null);
    } else {
      setAwayName(name);
      setAwayTeamId(null);
    }
  }

  /** Rematch: use a saved team and pre-load its roster (minus anyone already on the other side). */
  async function pickSavedTeam(side: QuickMatchSide, team: TournamentTeam) {
    setPickingTeam(null);
    const otherTeamId = side === 'home' ? awayTeamId : homeTeamId;
    if (otherTeamId === team.id) {
      toast({ title: 'Both sides can’t be the same team.', tone: 'error' });
      return;
    }
    if (side === 'home') {
      setHomeName(team.name);
      setHomeTeamId(team.id);
    } else {
      setAwayName(team.name);
      setAwayTeamId(team.id);
    }
    try {
      const squad = await loadSquad(team.id).unwrap();
      const otherIds = new Set(
        (side === 'home' ? awayPlayers : homePlayers).flatMap((p) => (p.userId != null ? [p.userId] : []))
      );
      const roster = squad
        .filter((p) => !otherIds.has(p.id))
        .slice(0, players)
        .map((p) => ({ name: p.name, userId: p.id }));
      if (side === 'home') setHomePlayers(roster);
      else setAwayPlayers(roster);
    } catch {
      toast({ title: 'Couldn’t load that team’s players — add them below.', tone: 'error' });
    }
  }

  function reset() {
    setHomeName('');
    setAwayName('');
    setHomeTeamId(null);
    setAwayTeamId(null);
    setHomePlayers([]);
    setAwayPlayers([]);
    setOvers(QUICK_MATCH_DEFAULT_OVERS);
    setPlayers(QUICK_MATCH_DEFAULT_PLAYERS);
    setAdding(null);
  }

  async function start(kind: 'save' | 'toss') {
    if (kind === 'toss' && !gate.canToss) return;
    if (kind === 'save' && !gate.canSave) return;
    try {
      const result = await createMatch(
        buildQuickMatchPayload({
          overs,
          playersPerSide: players,
          homeName,
          awayName,
          homeTeamId,
          awayTeamId,
          homePlayers,
          awayPlayers,
        })
      ).unwrap();
      const id = result.data?.id;
      if (!id) {
        toast({ title: 'Match created, but the id was missing.', tone: 'error' });
        navigate(matchRoutes.list());
        return;
      }
      if (kind === 'toss') navigate(matchRoutes.toss(id), { replace: true });
      else {
        toast({ title: 'Match saved. Finish the sides, then toss.', tone: 'success' });
        navigate(matchRoutes.list(), { replace: true });
      }
    } catch (error) {
      toast({ title: getApiErrorMessage(error, 'Could not start the quick match.'), tone: 'error' });
    }
  }

  return {
    navigate,
    isLoading,
    homeName,
    awayName,
    homeTeamId,
    awayTeamId,
    renameSide,
    pickingTeam,
    setPickingTeam,
    pickSavedTeam,
    homePlayers,
    setHomePlayers,
    awayPlayers,
    setAwayPlayers,
    adding,
    setAdding,
    overs,
    setOvers,
    players,
    setSideSize,
    gate,
    takenIds,
    status,
    addPlayer,
    reset,
    start,
  };
}

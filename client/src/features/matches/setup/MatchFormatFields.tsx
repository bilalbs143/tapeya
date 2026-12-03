import { Field } from '@/shared/ui/Field';
import { FormRow } from '@/shared/ui/Form';
import { NumberStepper } from '@/shared/ui/NumberStepper';

export const MATCH_OVERS_MIN = 1;
export const MATCH_OVERS_MAX = 255;
export const MATCH_PLAYERS_MIN = 2;
export const MATCH_PLAYERS_MAX = 20;

type MatchFormatFieldsProps = {
  overs: number;
  players: number;
  onOversChange: (overs: number) => void;
  onPlayersChange: (players: number) => void;
  oversHint?: string | undefined;
  playersHint?: string | undefined;
};

/** Overs + players per side — shared by Quick Match, Start a Match, tournament defaults and fixture edits. Stacks on phone, pairs from `tab`. */
export function MatchFormatFields({
  overs,
  players,
  onOversChange,
  onPlayersChange,
  oversHint,
  playersHint,
}: MatchFormatFieldsProps) {
  return (
    <FormRow>
      <Field label="Overs" required hint={oversHint}>
        <NumberStepper
          value={overs}
          min={MATCH_OVERS_MIN}
          max={MATCH_OVERS_MAX}
          onChange={onOversChange}
          decreaseLabel="Decrease Overs"
          increaseLabel="Increase Overs"
        />
      </Field>
      <Field label="Players Per Side" required hint={playersHint}>
        <NumberStepper
          value={players}
          min={MATCH_PLAYERS_MIN}
          max={MATCH_PLAYERS_MAX}
          onChange={onPlayersChange}
          decreaseLabel="Decrease Players"
          increaseLabel="Increase Players"
        />
      </Field>
    </FormRow>
  );
}

import { useId } from 'react';

import { SectionLabel } from '@/shared/layout';
import { Form } from '@/shared/ui/Form';
import { Textarea } from '@/shared/ui/Input';
import { SwitchRow } from '@/shared/ui/Switch';

import {
  linesOf,
  matchSettingsFooterNote,
  OFFICIAL_FIELDS,
  officialsNameHint,
  wagonWheelStatusHint,
} from '../lib/matchSettings';
import type { useMatchSettings } from './useMatchSettings';

type MatchSettingsFlow = ReturnType<typeof useMatchSettings>;

type MatchSettingsBodyProps = {
  flow: MatchSettingsFlow;
};

/** Scoring toggle + officials textareas — saves on change/blur. */
export function MatchSettingsBody({ flow }: MatchSettingsBodyProps) {
  const { readOnly, wagonWheel, text, updateLoading, onWagonChange, saveField, setOfficialText } = flow;
  const wagonWheelId = useId();

  return (
    <Form density="compact" className="flex-1 px-4 pt-3.5 pb-8" onSubmit={(e) => e.preventDefault()}>
      <SectionLabel>Scoring</SectionLabel>

      <div className="border-border-subtle bg-surface rounded-card border p-3.5">
        <SwitchRow
          id={wagonWheelId}
          label="Wagon Wheel"
          description={wagonWheelStatusHint(wagonWheel)}
          checked={wagonWheel}
          disabled={readOnly || updateLoading}
          onCheckedChange={onWagonChange}
          className="py-0"
        />
        <p className="bg-page-deep text-muted mt-3 rounded-panel px-3 py-2.5 text-2xs leading-relaxed">
          When this is on, every ball that scores runs prompts for shot direction before it stores. That&apos;s what
          fills the wagon wheel and the off-side / leg-side split in Stats — turn it off and those charts stay empty for
          the rest of the match.
        </p>
      </div>

      <SectionLabel>Match Officials</SectionLabel>

      {OFFICIAL_FIELDS.map(([key, label]) => {
        const count = linesOf(text[key]).length;
        return (
          <Textarea
            key={key}
            label={label}
            hint={officialsNameHint(count)}
            value={text[key]}
            readOnly={readOnly}
            onChange={(e) => setOfficialText(key, e.target.value)}
            onBlur={() => saveField(key)}
            placeholder="One Name per Line"
            maxLength={2000}
            className="min-h-15.5"
          />
        );
      })}

      <p className="text-dim text-2xs leading-relaxed">{matchSettingsFooterNote(readOnly)}</p>
    </Form>
  );
}

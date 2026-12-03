import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { ScreenBar } from '@/shared/layout';

import { CREATE_TOURNAMENT_STEPS } from '../lib/createTournamentSteps';
import { tournamentRoutes } from '../tournamentPaths';
import { CreateTournamentWizard } from '../ui/CreateTournamentWizard';

/** Create a tournament — Type D: ScreenBar title/subtitle; step progress lives in the scroll body. */

export default function CreateTournamentPage() {
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [done, setDone] = useState(false);
  const stepMeta = CREATE_TOURNAMENT_STEPS[step] ?? CREATE_TOURNAMENT_STEPS[0];
  const subtitle = done
    ? 'Tournament created'
    : `Step ${step + 1} of ${CREATE_TOURNAMENT_STEPS.length} · ${stepMeta.label}`;

  return (
    <CreateTournamentWizard
      header={
        <ScreenBar title="Create Tournament" subtitle={subtitle} onBack={() => navigate(tournamentRoutes.list())} />
      }
      step={step}
      onStepChange={setStep}
      onSentChange={setDone}
      onCreated={(id) => navigate(tournamentRoutes.manage(id), { replace: true })}
    />
  );
}

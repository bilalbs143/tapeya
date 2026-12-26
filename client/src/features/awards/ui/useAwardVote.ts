import { useRef, useState } from 'react';

import { toast } from '@/shared/ui/toast';

import { useCastAwardVoteMutation } from '../api/awardsApi';
import { parseAwardVoteError } from '../lib/voteError';
import type { AwardCategory, AwardNominee } from '../model/schemas';

/** One vote from tap to done; the sheet stays open through all three phases. */
export type AwardVoteStep = {
  phase: 'confirm' | 'sending' | 'done';
  category: AwardCategory;
  nominee: AwardNominee;
};

/** Ask → confirm → POST → done (or an error toast). Cache updates (voted state) live in the mutation itself. */
export function useAwardVote(slug: string) {
  const [castVote] = useCastAwardVoteMutation();
  // A ref, not state: two taps in one frame must not POST twice.
  const sending = useRef(false);
  const [step, setStep] = useState<AwardVoteStep | null>(null);

  async function confirm() {
    if (!step || step.phase !== 'confirm' || sending.current) return;
    sending.current = true;
    const { category, nominee } = step;
    setStep({ phase: 'sending', category, nominee });
    try {
      await castVote({ slug, categoryId: category.id, nomineeId: nominee.id }).unwrap();
      setStep({ phase: 'done', category, nominee });
    } catch (error) {
      setStep(null);
      const failure = parseAwardVoteError(error);
      toast({
        title: failure.title,
        description: failure.message,
        tone: failure.kind === 'already_voted' ? 'info' : 'error',
      });
    } finally {
      sending.current = false;
    }
  }

  return {
    step,
    ask: (category: AwardCategory, nominee: AwardNominee) => setStep({ phase: 'confirm', category, nominee }),
    confirm,
    dismiss: () => setStep(null),
  };
}

import { DialogBody, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/dialogs/BaseDialog';
import { FormFieldsSkeleton } from '@/shared/ui/states';

import { useGetInterestCampaignQuery } from '../api/interestApi';
import type { InterestShowPayload } from '../model/schemas';
import { InterestCampaignBrandHeader, InterestCampaignWatermark } from './InterestCampaignBrand';
import { InterestFormActions, InterestFormBody } from './InterestFormBody';
import { InterestStatusView } from './InterestStatusView';
import { useInterestForm } from './useInterestForm';

const FORM_ID = 'interest-dialog-form';

/** Title is screen-reader only: the header is just clearance so the close button sits above the banner. */
const BANNER_HEADER = 'h-11 pb-0 tab:h-14';

export type InterestCampaignDialogProps = {
  slug: string;
  tournamentName?: string | undefined;
  /** Invoked by DialogHost when the user dismisses (X / backdrop / Escape). */
  onDismiss?: (() => void) | undefined;
};

/** Global interest dialog — show a light skeleton until the campaign payload is ready. */
export function InterestCampaignDialog({ slug, tournamentName }: InterestCampaignDialogProps) {
  const title = tournamentName?.trim() || 'Interest';
  const { data, isError } = useGetInterestCampaignQuery(slug, {
    skip: !slug,
    // Prefetch warms cache; refetch if older than 30s so admin edits still show.
    refetchOnMountOrArgChange: 30,
  });

  if (!slug || isError) {
    return (
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>This interest form is unavailable right now.</DialogDescription>
      </DialogHeader>
    );
  }

  if (!data) {
    return (
      <>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <DialogBody aria-busy="true" aria-label="Loading interest form">
          <FormFieldsSkeleton rows={5} />
        </DialogBody>
      </>
    );
  }

  return (
    <InterestCampaignDialogBody
      key={`${data.campaign.slug}-${data.mySubmission?.id ?? 'new'}-${data.mySubmission?.status ?? 'none'}`}
      slug={slug}
      title={tournamentName?.trim() || data.campaign.tournamentName}
      payload={data}
    />
  );
}

function InterestCampaignDialogBody({
  slug,
  title,
  payload,
}: {
  slug: string;
  title: string;
  payload: InterestShowPayload;
}) {
  if (payload.mySubmission) {
    return (
      <>
        <DialogHeader className={BANNER_HEADER}>
          <DialogTitle className="sr-only">{title}</DialogTitle>
        </DialogHeader>
        <DialogBody className="relative pt-0">
          <InterestStatusView campaign={payload.campaign} submission={payload.mySubmission} compact />
        </DialogBody>
      </>
    );
  }

  return <InterestCampaignDialogForm slug={slug} title={title} payload={payload} />;
}

function InterestCampaignDialogForm({
  slug,
  title,
  payload,
}: {
  slug: string;
  title: string;
  payload: InterestShowPayload;
}) {
  // Stay open — tag invalidation remounts into InterestStatusView.
  const flow = useInterestForm(slug, payload);
  const { actions, campaign } = flow;

  return (
    <>
      <DialogHeader className={BANNER_HEADER}>
        <DialogTitle className="sr-only">{title}</DialogTitle>
      </DialogHeader>

      <DialogBody className="relative pt-0">
        <InterestCampaignWatermark logoUrl={campaign.logoUrl} />
        <div className="relative z-10 flex flex-col gap-4">
          <InterestCampaignBrandHeader
            title={title}
            description={campaign.description}
            logoUrl={campaign.logoUrl}
            status={campaign.status}
            titleAs="h2"
          />
          <InterestFormBody flow={flow} formId={FORM_ID} />
        </div>
      </DialogBody>

      {actions.showSubmit ? (
        <DialogFooter>
          <InterestFormActions flow={flow} formId={FORM_ID} />
        </DialogFooter>
      ) : null}
    </>
  );
}

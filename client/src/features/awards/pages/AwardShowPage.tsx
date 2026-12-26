import { type ReactNode, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

import { getApiErrorMessage, isNotFoundError } from '@/shared/api/errors';
import { APP_PATHS } from '@/shared/config/paths';
import { DockScreen } from '@/shared/layout';
import { IconButton } from '@/shared/ui';
import { ShareIcon, TrophyIcon } from '@/shared/ui/icons';
import { EmptyState, ErrorState, Skeleton } from '@/shared/ui/states';

import { useGetAwardShowQuery, useGetAwardViewerQuery } from '../api/awardsApi';
import { awardThemeStyle } from '../lib/awardDisplay';
import { type AwardSharePayload, showSharePayload } from '../lib/awardShare';
import { useAwardCeremonyChannel } from '../lib/useAwardCeremonyChannel';
import { useAwardWindowRefresh } from '../lib/useAwardWindowRefresh';
import type { AwardShowDocument } from '../model/schemas';
import { AwardSections } from '../ui/AwardSections';
import { AwardShareSheet } from '../ui/AwardShareSheet';
import { resolveAwardSection } from '../ui/sections/registry';

/**
 * Type E detail — the show's lobby. Sections come from the server in order (design §5); category cards
 * open each category's nominees, where voting happens.
 */
export default function AwardShowPage() {
  const { slug = '' } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const { data: doc, isLoading, isError, error, refetch } = useGetAwardShowQuery(slug, { skip: !slug });
  const { data: viewer, isError: viewerFailed, refetch: refetchViewer } = useGetAwardViewerQuery(slug, { skip: !slug });
  const [share, setShare] = useState<AwardSharePayload | null>(null);
  useAwardCeremonyChannel(doc?.show.realtimeChannel, slug);
  useAwardWindowRefresh(doc ? [doc.show] : []);

  const goBack = () => {
    if (window.history.length > 1) navigate(-1);
    else navigate(APP_PATHS.awards);
  };

  const notFound = !slug || isNotFoundError(error);

  return (
    <DockScreen
      title="Fan Awards"
      subtitle={doc?.show.name ?? 'Award Show'}
      onBack={goBack}
      action={
        doc ? (
          <IconButton label="Share Show" variant="ghost" size="sm" onClick={() => setShare(showSharePayload(doc.show))}>
            <ShareIcon size="sm" />
          </IconButton>
        ) : undefined
      }
    >
      {doc ? (
        <AwardShowBody doc={doc}>
          <AwardSections
            context={{
              doc,
              viewer: viewer ?? null,
              onRetryViewer: viewerFailed && !viewer ? () => void refetchViewer() : undefined,
            }}
          />
          <AwardShareSheet
            payload={share}
            theme={doc.show.theme}
            stageStyle={awardThemeStyle(doc.show.theme)}
            onClose={() => setShare(null)}
          />
        </AwardShowBody>
      ) : isLoading ? (
        <div className="flex flex-col gap-4 pb-6" aria-busy="true" aria-label="Loading Award Show">
          <Skeleton className="h-80 w-full rounded-none" />
          <div className="flex flex-col gap-3 px-4">
            <Skeleton className="h-56 w-full rounded-card" />
          </div>
        </div>
      ) : notFound ? (
        <EmptyState
          size="lg"
          icon={<TrophyIcon size="md" />}
          title="Award Show Not Found"
          description="This show may have ended, or the link is out of date."
          primaryAction={{ label: 'Browse Fan Awards', to: APP_PATHS.awards }}
        />
      ) : isError ? (
        <ErrorState
          page
          title="Couldn't Load This Show"
          description={getApiErrorMessage(error, 'Please try again.')}
          onRetry={() => void refetch()}
        />
      ) : null}
    </DockScreen>
  );
}

/** Theme variables are scoped here, so they never leak into the shell. */
function AwardShowBody({ doc, children }: { doc: AwardShowDocument; children: ReactNode }) {
  const firstKnown = doc.sections.find((s) => resolveAwardSection(s.type) != null);
  return (
    <div
      style={awardThemeStyle(doc.show.theme)}
      className={firstKnown?.type === 'hero' ? 'flex flex-col gap-5 pb-6' : 'flex flex-col gap-5 pt-4 pb-6'}
    >
      {children}
    </div>
  );
}

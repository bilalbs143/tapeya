import { useNavigate } from 'react-router-dom';

import { useMeQuery } from '@/features/auth';

import { confirm } from '@/shared/dialogs';
import { DockScreen } from '@/shared/layout';
import { ErrorState, FormFieldsSkeleton, Skeleton } from '@/shared/ui/states';
import { toast } from '@/shared/ui/toast';

import { profileRoutes } from '../routes';
import { EditProfileForm } from '../ui/EditProfileForm';

/** Edit profile form — strength chips jump to missing fields. */
export default function EditProfilePage() {
  const navigate = useNavigate();
  const { data: me, isLoading, isError, refetch } = useMeQuery();

  async function handleDelete() {
    const ok = await confirm({
      title: 'Delete Account?',
      message: 'We’ll review your request and close the account. This can’t be undone once processed.',
      confirmLabel: 'Submit Request',
      tone: 'danger',
    });
    if (!ok) return;
    toast({
      title: 'We’re Processing Your Request',
      description: 'Our team will close your account shortly. You’ll get a confirmation when it’s done.',
      tone: 'success',
    });
  }

  if (!isLoading && !isError && me) {
    return (
      <EditProfileForm
        key={me.id}
        user={me}
        onDelete={() => void handleDelete()}
        onSaved={() => navigate(profileRoutes.you())}
      />
    );
  }

  return (
    <DockScreen title="Edit Profile" subtitle="Name, photo and bio" onBack={() => navigate(profileRoutes.you())}>
      {isLoading ? (
        <div className="flex flex-col gap-4 pb-6" aria-busy="true" aria-label="Loading Profile Editor">
          <Skeleton className="aspect-[3/1] w-full rounded-none" />
          <div className="-mt-10 flex justify-center px-4">
            <Skeleton className="border-surface h-20 w-20 rounded-full border-4" />
          </div>
          <div className="flex flex-col gap-4 px-4 pt-4">
            <FormFieldsSkeleton rows={5} />
            <Skeleton className="h-12 w-full rounded-field" />
          </div>
        </div>
      ) : (
        <ErrorState page title="Couldn't Load Your Profile" onRetry={() => void refetch()} />
      )}
    </DockScreen>
  );
}

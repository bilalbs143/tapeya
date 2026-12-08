import { type ReactNode, Suspense, useEffect } from 'react';
import { Provider } from 'react-redux';
import { BrowserRouter } from 'react-router-dom';

import { InterestCampaignDialogScheduler } from '@/features/interest';
import { ReelUploadProgressDialog } from '@/features/reels';

import { enumsApi } from '@/shared/api/enumsApi';
import { systemSettingsApi } from '@/shared/api/systemSettingsApi';
import { ThemeProvider } from '@/shared/config/theme';
import { DialogHost } from '@/shared/dialogs/DialogHost';
import { KeyboardInsetProvider } from '@/shared/native/KeyboardInsetProvider';
import { hideNativeSplash } from '@/shared/native/splash';
import { hydrateAuthSession } from '@/shared/store/authSession';
import { selectIsAuthenticated } from '@/shared/store/authSlice';
import { useAppDispatch, useAppSelector } from '@/shared/store/hooks';
import { store } from '@/shared/store/store';
import { ToastHost } from '@/shared/ui/toast';

import { AnalyticsBoot } from './AnalyticsBoot';
import { AppBootLoader } from './AppBootLoader';
import { ErrorBoundary } from './ErrorBoundary';
import { NativeEffects } from './NativeEffects';
import { ProgrammaticDialogPrompts } from './ProgrammaticDialogPrompts';
import { RealtimeEffects } from './RealtimeEffects';

type AppProvidersProps = {
  children: ReactNode;
};

function AuthHydration({ children }: { children: ReactNode }) {
  const dispatch = useAppDispatch();

  useEffect(() => {
    void (async () => {
      try {
        await hydrateAuthSession(dispatch);
      } catch {
        /* ignore */
      }
      await hideNativeSplash();
    })();
  }, [dispatch]);

  return children;
}

/** Warm boot data: system-settings before login (OTP); enums only when signed in. */
function BootPrefetch({ children }: { children: ReactNode }) {
  const dispatch = useAppDispatch();
  const isAuthenticated = useAppSelector(selectIsAuthenticated);

  useEffect(() => {
    void dispatch(systemSettingsApi.util.prefetch('getPublicSystemSettings', undefined, { force: false }));
  }, [dispatch]);

  useEffect(() => {
    if (!isAuthenticated) return;
    void dispatch(enumsApi.util.prefetch('getEnums', undefined, { force: false }));
  }, [dispatch, isAuthenticated]);

  return children;
}

/** App-wide providers once — ThemeProvider before portals; DialogHost for `dialogStore.open`. */

export function AppProviders({ children }: AppProvidersProps) {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <Provider store={store}>
          <BrowserRouter>
            <KeyboardInsetProvider>
              <AuthHydration>
                <BootPrefetch>
                  <Suspense fallback={<AppBootLoader />}>{children}</Suspense>
                  <AnalyticsBoot />
                  <NativeEffects />
                  <RealtimeEffects />
                  <ProgrammaticDialogPrompts />
                  <InterestCampaignDialogScheduler />
                  <DialogHost />
                  <ReelUploadProgressDialog />
                  <ToastHost />
                </BootPrefetch>
              </AuthHydration>
            </KeyboardInsetProvider>
          </BrowserRouter>
        </Provider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

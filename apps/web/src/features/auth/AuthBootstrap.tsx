import { useEffect, useRef, type PropsWithChildren } from 'react';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { useRefreshMutation } from '@/services/api/authApi';
import { setAuthInitialized } from './authSlice';

/**
 * Performs a single silent refresh attempt on app mount when a refresh cookie may be present.
 * Never blocks public pages or throws if the user is signed out.
 */
export function AuthBootstrap({ children }: PropsWithChildren) {
  const dispatch = useAppDispatch();
  const isInitialized = useAppSelector((state) => state.auth.isInitialized);
  const accessToken = useAppSelector((state) => state.auth.accessToken);
  const [refresh] = useRefreshMutation();
  const attemptedRef = useRef(false);

  useEffect(() => {
    if (isInitialized || accessToken || attemptedRef.current) return;
    attemptedRef.current = true;
    void refresh()
      .unwrap()
      .catch(() => {
        dispatch(setAuthInitialized(true));
      });
  }, [accessToken, dispatch, isInitialized, refresh]);

  return <>{children}</>;
}

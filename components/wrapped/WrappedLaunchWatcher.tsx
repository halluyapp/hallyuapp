import AsyncStorage from '@react-native-async-storage/async-storage';
import { usePathname, useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';
import { useAuth } from '../../lib/auth';
import { useApp } from '../../lib/hooks';
import { shouldAutoOpenWrapped2026, wrapped2026SeenKey } from '../../lib/wrapped2026';

/**
 * Silent root watcher: starting December 31, 2026 at 8:00 PM WAT, automatically opens
 * the user's personal Hallyu 2026 Wrapped once on launch, which then leads straight into
 * the Hallyu Awards 2026 Ceremony reveal.
 */
export function WrappedLaunchWatcher() {
  const router = useRouter();
  const pathname = usePathname();
  const auth = useAuth();
  const { state, me } = useApp();
  const checkedUserRef = useRef<string | null>(null);

  useEffect(() => {
    if (auth.status !== 'signedIn' || !state.hydrated || !me.id) return;
    if (checkedUserRef.current === me.id) return;

    let alive = true;
    void AsyncStorage.getItem(wrapped2026SeenKey(me.id))
      .then((seen) => {
        if (!alive) return;
        const alreadySeen = seen === '1';
        if (
          shouldAutoOpenWrapped2026({
            signedIn: auth.status === 'signedIn',
            hydrated: state.hydrated,
            userId: me.id,
            alreadySeen,
            pathname,
          })
        ) {
          checkedUserRef.current = me.id;
          router.push('/wrapped');
        }
      })
      .catch(() => {});

    return () => {
      alive = false;
    };
  }, [auth.status, state.hydrated, me.id, pathname, router]);

  return null;
}

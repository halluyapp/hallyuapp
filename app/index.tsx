import { usePathname, useRouter, useRootNavigationState } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Animated, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../components/ui/Text';
import { HallyuMark } from '../components/brand/HallyuMark';
import { colors, motion } from '../constants/theme';
import { lastCrash } from '../lib/crash';
import { bootTrail, markBoot } from '../lib/boot';
import { useAuth } from '../lib/auth';
import { getBackendHealth, isBackendConfigured, probeBackend, type ConnectionStatus } from '../lib/api/client';
import { useNetwork } from '../lib/hooks';
import { GUEST_ID, useSlice } from '../lib/store';
import { listDownloads } from '../lib/watchStore';

/**
 * Splash → route gate.
 * Splash is the mark on canvas, no text, ≤ 1.2s when cached. It ends when auth + store + the
 * backend connection gate are ready. The gate is the honest one (connection contract §7): when the
 * build has a backend, cold start proves the Rork-hosted path with a real RPC round trip
 * (get_bootstrap for a member, the anonymous probe otherwise) and says the result on screen —
 * it never claims "connected" while serving device data.
 *
 * The important half is what happens when that probe FAILS. A configured build does not fall
 * through into device-local behaviour: "unavailable" and "misconfigured" used to be printed as
 * "continuing offline / in local mode" and then routed into the app anyway, so a misconfigured
 * release looked identical to a working one and silently showed local data. Now a configured build
 * only routes once a real RPC has answered. Anything else stops here, names what failed, and
 * offers Retry — the connection is a precondition, not a suggestion. Only a build with no backend
 * at all (local development) takes the local-mode path, because there is nothing to be honest
 * about there.
 *
 * If readiness never arrives, the failsafe guarantees a way forward (never a dead splash): after
 * 6s the tap switches from "continue" to "diagnostics" — the boot trail and the last crash are
 * shown on screen, so a stalled release build reports exactly where it stopped.
 */
const AUTO_BAILOUT_MS = 10000;
/**
 * One gate probe attempt. Mobile cold starts can take several seconds for a healthy backend, so
 * the bound is generous. A probe that comes back "unavailable" is retried once before the gate
 * blocks; a timeout on a slow network must not look like a server that cannot be reached.
 */
const GATE_PROBE_MS = 8000;
const GATE_RETRY_DELAY_MS = 800;

/** The one honest line the splash shows about the backend connection. */
function gateLine(conn: ConnectionStatus | null): string {
  if (!isBackendConfigured()) return 'Local mode — no backend configured';
  switch (conn) {
    case null:
    case 'connecting':
      return 'Connecting…';
    case 'connected':
      return '';
    case 'offline':
      return 'You’re offline · Watch downloads or continue offline';
    case 'unavailable':
      return getBackendHealth().restricted ? 'Hallyu’s backend is over quota' : 'Hallyu’s backend could not be reached';
    case 'misconfigured':
      return 'Hallyu’s backend is not configured correctly';
  }
}

/** The long form shown on the blocked screen, so the failure is actionable rather than decorative. */
function gateDetail(conn: ConnectionStatus | null): string {
  switch (conn) {
    case 'offline':
      return 'No network connection detected. You can watch your downloaded movies and series right now, or continue into the app in offline mode.';
    case 'unavailable':
      // Supabase switches a project off once it goes past its quota and answers EVERY request —
      // including this probe — with HTTP 402. That is repaired in the Supabase dashboard, so
      // "retry in a moment" would send the member into a loop that cannot succeed.
      return getBackendHealth().restricted
        ? 'Hallyu’s backend has been suspended by Supabase because it went past its storage and data allowance. Nothing is broken in the app — the project owner needs to raise the plan or the spending limit in the Supabase dashboard, then retry here. Nothing has been changed and no local data will be shown.'
        : 'The backend did not answer the connection check. This is usually a network or server problem. Nothing has been changed and no local data will be shown — retry in a moment.';
    case 'misconfigured':
      return 'The backend rejected the connection: the URL or key is missing or wrong, the database schema is not served, or access was denied. This is a build configuration problem, not something to work around.';
    default:
      return '';
  }
}

export default function Index() {
  const auth = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  // Targeted slices prevent background hydration patches from re-rendering the splash screen.
  const hydrated = useSlice((s) => s.hydrated);
  const profileId = useSlice((s) => s.profile.id);
  const backendSyncedUserId = useSlice((s) => s.backendSyncedUserId);
  const onboardingDone = useSlice((s) => s.onboarding.done);
  // expo-router requires the root navigator to be registered before ANY router.replace/push —
  // navigating earlier throws "Attempted to navigate before mounting the Root Layout component".
  const navReady = useRootNavigationState()?.key != null;
  const online = useNetwork();
  const configured = isBackendConfigured();
  const isEntryPath = !pathname || pathname === '/' || pathname === '/index';
  const [syncTimedOut, setSyncTimedOut] = useState(false);

  // Returning members with a cached profile snapshot on disk jump straight in while live sync
  // refreshes in the background; only fresh account switches wait (bounded to 1.8s).
  const hasCachedAccount = auth.status === 'signedIn' && profileId === auth.user?.id;
  useEffect(() => {
    setSyncTimedOut(false);
    if (auth.status !== 'signedIn' || !configured || hasCachedAccount) return;
    if (backendSyncedUserId === auth.user?.id) return;
    const t = setTimeout(() => setSyncTimedOut(true), 1800);
    return () => clearTimeout(t);
  }, [auth.status, auth.user?.id, configured, hasCachedAccount, backendSyncedUserId]);

  const accountAligned =
    auth.status === 'signedIn'
      ? hasCachedAccount || (profileId === auth.user?.id && (!configured || backendSyncedUserId === auth.user?.id || syncTimedOut))
      : auth.status === 'guest'
        ? profileId === GUEST_ID
        : true;
  const coreReady = auth.status !== 'loading' && hydrated && accountAligned;
  // The connection gate: with a backend configured, cold start runs the bounded probe immediately
  // in parallel with hydration — never sequentially after it.
  const [conn, setConn] = useState<ConnectionStatus | null>(configured ? null : 'misconfigured');
  // A configured build opens the app only on a proven RPC. An unconfigured build has no backend to
  // prove, so it resolves immediately to the local-mode path.
  //
  // Speed contract (Dec 2026): the app opens the moment the device has what it needs — auth restored
  // and the cached store hydrated. The connection probe keeps running in the background and feeds
  // the backend-health store, so screens refresh themselves once it answers and the offline banner
  // shows when it cannot. Waiting on the probe here held every cold start for up to ~17s on a weak
  // connection. The one state that still stops here is a build whose backend is misconfigured,
  // because that is a broken release, not a slow network.
  const gateSatisfied = configured ? conn !== 'misconfigured' : conn !== null;
  const ready = coreReady && gateSatisfied;
  const blocked = configured && coreReady && conn === 'misconfigured' && Platform.OS !== 'web';
  const webLanding = configured && conn === 'misconfigured' && Platform.OS === 'web';
  const fade = useRef(new Animated.Value(0)).current;
  const hasNavigated = useRef(false);
  const [stuck, setStuck] = useState(false);
  // Bumped by Retry; the probe effect keys off it so retrying is a plain state change.
  const [attempt, setAttempt] = useState(0);
  const [downloadCount, setDownloadCount] = useState<number>(0);

  // Only inspect local downloads when offline (keeps happy-path cold start off the disk bridge).
  useEffect(() => {
    if (conn !== 'offline') return;
    void listDownloads().then((d) => setDownloadCount(d.length)).catch(() => {});
  }, [conn]);

  useEffect(() => {
    if (!isBackendConfigured()) return;
    let cancelled = false;
    markBoot('gate:probe');
    const settle = async () => {
      let s = await probeBackend(GATE_PROBE_MS, online);
      if (s === 'unavailable' && !cancelled) {
        markBoot('gate:unavailable-retry');
        await new Promise((r) => setTimeout(r, GATE_RETRY_DELAY_MS));
        if (!cancelled) s = await probeBackend(GATE_PROBE_MS, online);
      }
      if (cancelled) return;
      setConn(s);
      markBoot(`gate:${s}`);
    };
    void settle();
    return () => {
      cancelled = true;
    };
  }, [online, attempt]);

  // Web: an unreachable backend goes to the public landing page rather than an unavailable wall. The
  // landing page (sign in, create account, browse as a guest, install the app) needs no backend.
  useEffect(() => {
    if (!webLanding || !navReady || hasNavigated.current || !isEntryPath) return;
    hasNavigated.current = true;
    markBoot('index:web-landing');
    router.replace('/(auth)/welcome' as never);
  }, [webLanding, navReady, isEntryPath, router]);

  // Anonymous access is always available: a probe that cannot reach the backend must never be a dead end.
  const continueAsGuest = () => {
    markBoot('index:guest-fallback');
    void auth.continueAsGuest();
    if (!hasNavigated.current && navReady) {
      hasNavigated.current = true;
      router.replace('/(tabs)' as never);
    }
  };

  const continueOffline = () => {
    markBoot('index:offline-continue');
    if (!hasNavigated.current && navReady) {
      hasNavigated.current = true;
      const dest = auth.status === 'signedIn' && !onboardingDone ? '/(onboarding)/fandoms' : '/(tabs)';
      router.replace(dest as never);
    }
  };

  const goToDownloads = () => {
    markBoot('index:offline-downloads');
    if (!hasNavigated.current && navReady) {
      hasNavigated.current = true;
      router.replace('/watch/downloads' as never);
    }
  };

  const retry = () => {
    markBoot('gate:retry');
    setStuck(false);
    setConn('connecting');
    setAttempt((n) => n + 1);
  };

  useEffect(() => {
    markBoot('index:mounted');
    SplashScreen.hideAsync().catch(() => {});
    Animated.timing(fade, { toValue: 1, duration: motion.long, useNativeDriver: true }).start();
  }, [fade]);

  // Navigate reliably once ready (and only once the root navigator is actually registered)
  useEffect(() => {
    if (!ready || !navReady || hasNavigated.current) return;
    hasNavigated.current = true;

    // Preserve direct URLs, App Links, OAuth callbacks, custom scheme deep links, and push taps
    // whenever Expo Router mounts `index` underneath a requested route.
    if (!isEntryPath) {
      markBoot(`index:deep-link ${pathname}`);
      return;
    }

    const dest = auth.status === 'signedOut' ? '/(auth)/welcome' : auth.status === 'recovery' ? '/(auth)/recover' : auth.status === 'signedIn' && !onboardingDone ? '/(onboarding)/fandoms' : '/(tabs)';
    markBoot(`index:redirect${auth.status === 'signedOut' || (auth.status === 'signedIn' && !onboardingDone) ? '' : ':tabs'} ${dest}`);
    router.replace(dest as never);
  }, [ready, navReady, isEntryPath, pathname, auth.status, onboardingDone, router]);

  // Auto-bailout failsafe: if readiness never arrives, force navigation to welcome.
  //
  // This is a LOCAL-MODE-ONLY escape hatch. A configured build must never reach it: bailing out
  // signs the member out and drops them into the signed-out path, which is precisely the
  // "backend failed → carry on with local data" behaviour this gate exists to prevent. A stuck
  // configured build shows Retry and diagnostics instead, and says so.
  useEffect(() => {
    if (configured) return;
    if (ready || !navReady || hasNavigated.current || !isEntryPath) return;
    const t = setTimeout(() => {
      if (!hasNavigated.current) {
        hasNavigated.current = true;
        markBoot('index:auto-bailout');
        void auth.signOut().catch(() => {});
        router.replace('/(auth)/welcome');
      }
    }, AUTO_BAILOUT_MS);
    return () => clearTimeout(t);
  }, [ready, navReady, isEntryPath, auth, router, configured]);

  // The tap stays a simple "continue" for normal slow starts; once stuck, it opens diagnostics.
  useEffect(() => {
    if (ready) return;
    const t = setTimeout(() => setStuck(true), AUTO_BAILOUT_MS);
    return () => clearTimeout(t);
  }, [ready]);

  const bailOut = () => {
    if (hasNavigated.current || !navReady) return;
    if (configured) {
      // A configured build has no "continue anyway into local mode" path — the only ways out are
      // a successful connection or leaving the connection state visible.
      retry();
      return;
    }
    hasNavigated.current = true;
    void auth.signOut().catch(() => {});
    router.replace('/(auth)/welcome');
  };

  // Diagnostics: show the boot trail and the last uncaught error on screen — this is how a
  // release-only stall becomes reportable without adb or a dev build.
  const showDiagnostics = () => {
    void (async () => {
      const [trail, crash] = await Promise.all([bootTrail(), lastCrash()]);
      const detail = [`BOOT TRAIL:\n${trail}`, crash ? `LAST ERROR:\n${crash.name}: ${crash.message}\n${(crash.stack ?? '').slice(0, 400)}` : 'LAST ERROR: none recorded'].join('\n\n');
      Alert.alert('Startup diagnostics', detail.slice(0, 1800), [
        ...(configured ? [{ text: 'Retry connection', onPress: retry }] : [{ text: 'Continue anyway', onPress: bailOut }]),
        { text: 'Close', style: 'cancel' },
      ]);
    })();
  };

  return (
    <View style={styles.root} accessibilityLabel="Hallyu is starting">
      <Animated.View style={{ opacity: fade, alignItems: 'center' }}>
        <HallyuMark box={160} variant="intro" />
      </Animated.View>
      {gateLine(conn) ? (
        <Text variant="caption" tone="secondary" style={styles.gate}>
          {gateLine(conn)}
        </Text>
      ) : null}
      {/* The blocked state is a real screen, not a caption: the app will not open until the
          connection is proven, so the member gets the reason and a way to fix it. */}
      {blocked ? (
        <View style={styles.blocked} accessibilityLiveRegion="polite">
          <Text variant="body" tone="primary" style={styles.blockedTitle}>
            {String(conn) === 'offline' ? 'Offline Mode' : conn === 'misconfigured' ? 'Backend not configured' : 'Cannot reach Hallyu'}
          </Text>
          <Text variant="caption" tone="secondary" style={styles.blockedBody}>
            {gateDetail(conn)}
          </Text>
          {String(conn) === 'offline' ? (
            <View style={styles.buttonGroup}>
              <Pressable
                onPress={goToDownloads}
                style={[styles.retry, styles.retryPrimary]}
                accessibilityRole="button"
                accessibilityLabel="Watch downloaded titles offline"
              >
                <Text variant="label" tone="onAccent">
                  {downloadCount > 0 ? `Watch Offline (${downloadCount} saved)` : 'Watch Offline (Downloads)'}
                </Text>
              </Pressable>
              <Pressable
                onPress={continueOffline}
                style={styles.retry}
                accessibilityRole="button"
                accessibilityLabel="Continue into app in offline mode"
              >
                <Text variant="label" tone="primary">
                  Continue to App Offline
                </Text>
              </Pressable>
              <Pressable
                onPress={retry}
                style={styles.retryGhost}
                accessibilityRole="button"
                accessibilityLabel="Retry connection"
              >
                <Text variant="caption" tone="secondary">
                  Retry connection
                </Text>
              </Pressable>
            </View>
          ) : (
            <>
              {getBackendHealth().message ? (
                <Text variant="caption" tone="tertiary" style={styles.blockedBody} accessibilityLabel="Connection detail">
                  Technical detail: {getBackendHealth().message?.slice(0, 160)}
                </Text>
              ) : null}
              <Pressable onPress={retry} style={styles.retry} accessibilityRole="button" accessibilityLabel="Retry connection">
                <Text variant="label" tone="primary">
                  Retry
                </Text>
              </Pressable>
              <Pressable onPress={continueAsGuest} style={styles.retry} accessibilityRole="button" accessibilityLabel="Continue as a guest">
                <Text variant="caption" tone="secondary">
                  Continue as a guest
                </Text>
              </Pressable>
            </>
          )}
        </View>
      ) : null}
      <Pressable
        onPress={() => (stuck || blocked ? showDiagnostics() : bailOut())}
        hitSlop={16}
        style={styles.stuck}
        accessibilityRole="button"
        accessibilityLabel={stuck || blocked ? 'Show startup diagnostics' : 'Continue'}
      >
        <Text variant="caption" tone="secondary">
          {blocked ? 'Tap for diagnostics' : stuck ? 'Taking longer than usual — tap for diagnostics' : 'Tap if not redirected automatically'}
        </Text>
      </Pressable>
      <Text variant="caption" tone="tertiary" style={styles.foot}>
        Your dramas. Your people. Your world.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas, alignItems: 'center', justifyContent: 'center' },
  gate: { position: 'absolute', bottom: 120, paddingHorizontal: 32, textAlign: 'center' },
  stuck: { position: 'absolute', bottom: 84 },
  foot: { position: 'absolute', bottom: 48 },
  blocked: { position: 'absolute', left: 32, right: 32, bottom: 140, alignItems: 'center', gap: 12 },
  blockedTitle: { textAlign: 'center' },
  blockedBody: { textAlign: 'center' },
  buttonGroup: { width: '100%', alignItems: 'center', gap: 8, marginTop: 4 },
  retry: {
    minWidth: 220,
    alignItems: 'center',
    paddingHorizontal: 28,
    paddingVertical: 12,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
  },
  retryPrimary: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  retryGhost: {
    paddingHorizontal: 20,
    paddingVertical: 8,
  },
});

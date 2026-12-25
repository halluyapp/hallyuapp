// Must be the first import in the app. lib/textEncoding installs the TextEncoder/TextDecoder
// globals Hermes lacks — the previous watermark chain (fast-png → iobuffer, now removed) constructed
// them at module scope and killed cold boot with "Cannot read property 'ErrorBoundary' of
// undefined". lib/crash then installs the global error trap before any other module can evaluate,
// so a release-mode JS exception can never silently kill the process. See lib/crash.ts.
import '../lib/textEncoding';
import '../lib/crash';
import '../lib/webFonts';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFonts } from 'expo-font';
import { Stack, usePathname, useRootNavigationState, useRouter } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useRef, useState } from 'react';
import { AppState as RNAppState, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { LiveGuideOverlay } from '../components/guide/LiveGuideOverlay';
import { MilestoneWatcher } from '../components/moments/MilestoneWatcher';
import { ErrorBoundary } from '../components/ui/ErrorBoundary';
import { ToastProvider, toast } from '../components/ui/Toast';
import { colors } from '../constants/theme';
import { reportError } from '../lib/analytics';
import { downloadAndInstallApk } from '../lib/appUpdater';
import {
  maybeAutoApplyPendingOtaOnResume,
  runAndroidAutoUpdateCycle,
  runNativeOtaUpdateCycle,
  startWebAutoUpdater,
} from '../lib/autoUpdate';
import { nariBackgroundManager } from '../lib/nariBackground';
import { installBackendAnalyticsSink } from '../lib/api/analyticsSink';
import { registerCatalogLookup } from '../lib/api/social';
import { installPushTokenRotationListener, registerDevicePushToken } from '../lib/api/pushToken';
import { AuthProvider, useAuth } from '../lib/auth';
import { SeasonalProvider } from '../lib/seasonal';
import { SeasonalMoment } from '../components/seasonal/SeasonalMoment';
import { WrappedLaunchWatcher } from '../components/wrapped/WrappedLaunchWatcher';
import { markBoot } from '../lib/boot';
import { ensureAndroidNotificationChannels, installNotificationHandler, presentServerNotificationBanner, reminderUrl, remindersSupported, syncEpisodeReminders, syncLivePulseBanner } from '../lib/reminders';
import { catalog } from '../lib/catalog';
import {
  evaluateAiredEpisodeNotifications,
  mergeEpisodeNotifications,
  persistNotifiedEpisodeKeys,
  presentWebEpisodeNotification,
  readNotifiedEpisodeKeys,
} from '../lib/episodeNotifications';
import { setDownloadScope } from '../lib/media';
import {
  dispatch as storeDispatch,
  freshMemberState,
  getState,
  GUEST_ID,
  guestState,
  reset as storeReset,
  sanitizePersistedState,
  serialisePersisted,
  StoreProvider,
  useHallyu,
  useSlice,
} from '../lib/store';
import {
  adoptBackendState,
  adoptLocal,
  adoptNotifications,
  adoptPublicState,
  getSyncFailures,
  subscribeBackendRealtime,
  subscribeSyncFailures,
  type SyncFailure,
} from '../lib/sync';

SplashScreen.preventAutoHideAsync().catch(() => {});

export const unstable_settings = { initialRouteName: 'index' };

/**
 * Hard ceiling on the font gate. Fonts normally resolve in well under a second from the APK's
 * bundled assets, but a wedged font load must never hold the whole tree hostage behind an empty
 * View (that is the release-only "splash forever" symptom: Index — the only splash-hider — never
 * mounts). After this timeout we proceed on system fonts and drop the native splash ourselves.
 */
const FONT_GATE_MS = 1200;

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    ...Ionicons.font,
    'Pretendard-Regular': require('../assets/fonts/Pretendard-Regular.otf'),
    'Pretendard-Medium': require('../assets/fonts/Pretendard-Medium.otf'),
    'Pretendard-SemiBold': require('../assets/fonts/Pretendard-SemiBold.otf'),
    'Pretendard-Bold': require('../assets/fonts/Pretendard-Bold.otf'),
    'Pretendard-ExtraBold': require('../assets/fonts/Pretendard-ExtraBold.otf'),
    // Display serif for ceremonial surfaces (Hallyu Awards).
    'PlayfairDisplay-Medium': require('../assets/fonts/PlayfairDisplay-Medium.ttf'),
    'PlayfairDisplay-Bold': require('../assets/fonts/PlayfairDisplay-Bold.ttf'),
  });

  const [gateTimedOut, setGateTimedOut] = useState(false);
  const fontsSettled = fontsLoaded || !!fontError;

  useEffect(() => {
    const t = setTimeout(() => setGateTimedOut(true), FONT_GATE_MS);
    return () => clearTimeout(t);
  }, []);

  // markBoot for the font phase is fired from the splash effect below.

  // Backend analytics: forwards track() to the record_event RPC once a backend is configured;
  // a no-op in device-local builds (the in-memory buffer behaves exactly as before).
  useEffect(() => {
    installBackendAnalyticsSink();
    registerCatalogLookup(
      (id) => getState().importedDramas.find((d) => d.id === id),
      (id) => getState().importedActors.find((a) => a.id === id),
    );
  }, []);

  // Hide the native splash as soon as fonts settle OR the gate times out — whichever comes first.
  // Index keeps its own hideAsync call as a safety net, but we no longer depend on Index mounting.
  useEffect(() => {
    if (fontsSettled || gateTimedOut) {
      markBoot(gateTimedOut && !fontsSettled ? 'layout:font-gate-timeout' : 'layout:fonts-settled');
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [fontsSettled, gateTimedOut]);

  // CRITICAL: the navigator (Stack) must render on the FIRST render — never swap it out for a
  // placeholder View while fonts load. expo-router hard-requires the root layout to mount its
  // navigator immediately; returning a View first made every early router.replace/push (splash
  // redirect, recovery deep link, notification tap) throw "Attempted to navigate before mounting
  // the Root Layout component" — a guaranteed cold-boot crash in release builds. The font gate is
  // now only a splash-hiding policy: Index (the branded splash screen) renders behind the native
  // splash and takes over visually, so nothing regresses while fonts finish loading.
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
    <SafeAreaProvider>
      <StoreProvider>
        <AuthProvider>
          <SeasonalProvider>
          <ToastProvider>
            {/*
              Crash isolation. The root boundary sits high enough to protect the whole application
              tree (the Stack and every screen). The non-visual startup components each get their own
              `silent` boundary, so an exception in AccountSync / ReminderSync / MilestoneWatcher is
              logged and swallowed instead of taking the app down. Startup components also catch
              their own async failures (see reportError).
            */}
            <ErrorBoundary scope="Hallyu">
              <StatusBar style="light" backgroundColor={colors.canvas} />
              <ErrorBoundary scope="AccountSync" silent>
                <AccountSync />
                <SyncFailureToasts />
                <NariBackgroundToasts />
              </ErrorBoundary>
              <ErrorBoundary scope="ReminderSync" silent>
                <ReminderSync />
              </ErrorBoundary>
              <ErrorBoundary scope="MilestoneWatcher" silent>
                <MilestoneWatcher />
              </ErrorBoundary>
              <ErrorBoundary scope="SeasonalMoment" silent>
                <SeasonalMoment />
              </ErrorBoundary>
              <ErrorBoundary scope="WrappedLaunchWatcher" silent>
                <WrappedLaunchWatcher />
              </ErrorBoundary>
              <ErrorBoundary scope="AppAutoUpdater" silent>
                <AppAutoUpdater />
              </ErrorBoundary>
              <Stack
                screenOptions={{
                  headerShown: false,
                  contentStyle: { backgroundColor: colors.canvas },
                  animation: 'slide_from_right',
                  animationDuration: 260,
                }}
              >
                <Stack.Screen name="index" options={{ animation: 'fade' }} />
                <Stack.Screen name="(auth)" options={{ animation: 'fade' }} />
                <Stack.Screen name="(onboarding)" options={{ animation: 'fade' }} />
                <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
                <Stack.Screen name="messages/index" />
                <Stack.Screen name="messages/[handle]" />
                <Stack.Screen name="communities" />
                <Stack.Screen name="community/[id]" />
                <Stack.Screen name="events" />
                <Stack.Screen name="awards" />
                <Stack.Screen name="watch-party/[eventId]" />
                <Stack.Screen name="notifications" />
                <Stack.Screen name="diary" />
                <Stack.Screen name="tracker" />
                <Stack.Screen name="shelf" />
                <Stack.Screen name="library" />
                <Stack.Screen name="import" />
                <Stack.Screen name="admin" />
                <Stack.Screen name="operator" />
                <Stack.Screen name="settings/moderation" />
                <Stack.Screen name="settings/bug-report" />
                <Stack.Screen name="settings/updates" />
                <Stack.Screen
                  name="create/[type]"
                  options={{
                    presentation: 'modal',
                    animation: 'slide_from_bottom',
                  }}
                />
                                <Stack.Screen name="shorts"
                  options={{
                    presentation: 'fullScreenModal',
                    animation: 'fade',
                  }}
                />
                {/* The tour is a full-screen film. It MUST be registered: an unregistered
                    route still resolves, but it inherits the default push animation and no
                    presentation policy, which made the route feel like a broken screen. */}
                <Stack.Screen
                  name="tour"
                  options={{
                    presentation: 'fullScreenModal',
                    animation: 'fade',
                    gestureEnabled: false,
                  }}
                />
                <Stack.Screen
                  name="wrapped"
                  options={{
                    presentation: 'fullScreenModal',
                    animation: 'fade',
                  }}
                />
                <Stack.Screen
                  name="media"
                  options={{
                    presentation: 'transparentModal',
                    animation: 'fade',
                  }}
                />
                <Stack.Screen
                  name="report"
                  options={{
                    presentation: 'modal',
                    animation: 'slide_from_bottom',
                  }}
                />
                <Stack.Screen
                  name="collection/new"
                  options={{
                    presentation: 'modal',
                    animation: 'slide_from_bottom',
                  }}
                />
                <Stack.Screen
                  name="edit-profile"
                  options={{
                    presentation: 'modal',
                    animation: 'slide_from_bottom',
                  }}
                />
              </Stack>
              <ErrorBoundary scope="LiveGuide" silent>
                <LiveGuideOverlay />
              </ErrorBoundary>
            </ErrorBoundary>
          </ToastProvider>
          </SeasonalProvider>
        </AuthProvider>
      </StoreProvider>
    </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

/**
 * Keeps the local store in step with the signed-in account:
 *  - a real account starts from a fresh member state — a new account is genuinely empty
 *  - guests/signed-out visitors get the empty guest state; device-only prefs are carried over
 */
function AccountSync() {
  const auth = useAuth();
  // Subscribe only to the fields this component reacts to. Reading the whole store here re-rendered
  // the root sync component on every single change (every tap, reaction, scroll-loaded page).
  const hydrated = useSlice((s) => s.hydrated);
  const profileId = useSlice((s) => s.profile.id);
  const reduceMotion = useSlice((s) => s.prefs.reduceMotion);
  const trueBlack = useSlice((s) => s.prefs.trueBlack);
  const autoUpdate = useSlice((s) => s.prefs.autoUpdate);
  const state = { hydrated, profile: { id: profileId }, prefs: { reduceMotion, trueBlack, autoUpdate } };
  const { reset, dispatch } = { reset: storeReset, dispatch: storeDispatch };
  // `applied` = the account whose sync has COMPLETED (not merely started). `inFlight` = the account
  // currently syncing (prevents re-entrancy while the first sync is still running). `gen` is bumped on
  // every identity change (sign-in, sign-out, account switch) so any in-flight continuation from a
  // previous account can detect it is stale and bail before touching the store.
  const applied = useRef<string | null>(null);
  const inFlight = useRef<string | null>(null);
  const gen = useRef(0);

  // Save per-account state snapshot so signing out and back in (or reloading) never loses
  // onboarding completion, watchlist progress, follows, saves, posts, or profile edits.
  // Previously this serialised the ENTIRE store (every imported title, every post) 200ms after every
  // change, on the JS thread, on top of the store's own persistence — the main cause of taps feeling
  // ignored. Now it writes the same trimmed payload the store persists, at most every 2.5s, outside
  // React's render cycle.
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | null = null;
    const write = () => {
      t = null;
      const s = getState();
      if (!s.hydrated || !s.profile.id || s.profile.id === GUEST_ID) return;
      AsyncStorage.setItem(`hallyu.account.v4.${s.profile.id}`, serialisePersisted(s)).catch(() => {});
    };
    const unsub = useHallyu.subscribe((s) => {
      if (!s.hydrated || !s.profile.id || s.profile.id === GUEST_ID) return;
      if (!t) t = setTimeout(write, 5000);
    });
    return () => {
      unsub();
      if (t) {
        clearTimeout(t);
        write();
      }
    };
  }, []);

  // Guests and signed-out visitors browse the public world with no personal layer. Device-only
  // prefs (reduceMotion / trueBlack) are the viewer's, not the account's — carry them over.
  useEffect(() => {
    if (!state.hydrated) return;

    // Any non-signed-in state invalidates pending account work: a late response from the previous
    // account must never be applied after a sign-out (or while the app is at the guest gate).
    if (auth.status !== 'signedIn' || !auth.user) {
      gen.current++;
      inFlight.current = null;
      applied.current = null;
      if ((auth.status === 'guest' || auth.status === 'signedOut') && state.profile.id !== GUEST_ID) {
        const prevId = state.profile.id;
        if (prevId) {
          AsyncStorage.setItem(`hallyu.account.v4.${prevId}`, serialisePersisted(getState())).catch(() => {});
        }
        const device = { reduceMotion: state.prefs.reduceMotion, trueBlack: state.prefs.trueBlack, autoUpdate: state.prefs.autoUpdate };
        setDownloadScope(null);
        reset(guestState());
        adoptLocal({ type: 'prefs', patch: device });
      }
      if (auth.status === 'guest' || auth.status === 'signedOut') {
        void adoptPublicState({
          getState,
          apply: (patch) => adoptLocal({ type: 'hydrate', state: patch }),
          addPosts: (posts) => {
            for (const post of posts) adoptLocal({ type: 'addPost', post });
          },
        });
      }
      return;
    }

    const u = auth.user;
    // Already fully synced for this account and the store holds it.
    if (applied.current === u.id && state.profile.id === u.id) return;
    // A sync for this account is already running — don't start a second one.
    if (inFlight.current === u.id) return;

    inFlight.current = u.id;
    const myGen = ++gen.current;
    // A continuation is stale if a newer identity change happened, or the signed-in account is no
    // longer this one. Checked before every store write below.
    const stale = () => myGen !== gen.current || auth.user?.id !== u.id || auth.status !== 'signedIn';
    setDownloadScope(u.id);
    const device = { reduceMotion: state.prefs.reduceMotion, trueBlack: state.prefs.trueBlack, autoUpdate: state.prefs.autoUpdate };
    const key = `hallyu.account.${u.id}`;
    const snapKey = `hallyu.account.v4.${u.id}`;
    const alreadyHoldingAccount = state.profile.id === u.id;

    void (async () => {
      try {
        const [seen, rawSnap] = await Promise.all([AsyncStorage.getItem(key), alreadyHoldingAccount ? Promise.resolve(null) : AsyncStorage.getItem(snapKey)]);
        if (stale()) return;
        if (!seen) AsyncStorage.setItem(key, '1').catch((e) => reportError('AccountSync.markSeen', e));
        if (!alreadyHoldingAccount) {
          let restored = false;
          if (rawSnap) {
            try {
              const parsed = sanitizePersistedState(JSON.parse(rawSnap));
              if (parsed && parsed.profile?.id === u.id) {
                reset({ ...(freshMemberState(parsed.profile)), ...parsed, hydrated: true, backendSyncedUserId: null });
                restored = true;
              }
            } catch {
              /* ignore corrupt snapshot */
            }
          }
          if (!restored) {
            reset(
              freshMemberState({
                id: u.id,
                handle: u.handle,
                displayName: u.displayName,
                avatarUrl: u.avatarUrl,
                favoriteGenres: [],
                favoriteDramaIds: [],
                followers: 0,
                following: 0,
                joinedAt: new Date().toISOString(),
              }),
            );
          }
          adoptLocal({ type: 'prefs', patch: device });
        }
        if (stale()) return;
        // Server-side push registration so episode alerts can reach this device (local reminders
        // stay in addition — §6.4 of the connection contract). Silent no-op on any failure.
        void registerDevicePushToken();
        // Adopt the member's real backend state. A small bounded retry handles transient cold-start
        // failures without creating parallel hydrations or spinning forever.
        let hydrated = false;
        let lastFailure: unknown;
        for (let attempt = 0; attempt < 3 && !hydrated; attempt += 1) {
          try {
            await adoptBackendState({
              getState,
              apply: (patch) => {
                if (!stale()) adoptLocal({ type: 'hydrate', state: patch });
              },
              addPosts: (posts) => {
                if (stale()) return;
                for (const post of posts) adoptLocal({ type: 'addPost', post });
              },
              isStale: stale,
            });
            hydrated = true;
          } catch (e) {
            lastFailure = e;
            if (stale()) return;
            if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** attempt));
          }
        }
        if (!hydrated) throw lastFailure ?? new Error('Backend hydration failed');
        if (stale()) return;
        // Completion is a success marker, never a finally/cleanup action.
        applied.current = u.id;
        if (getState().backendSyncedUserId !== u.id) {
          adoptLocal({ type: 'hydrate', state: { backendSyncedUserId: u.id } });
        }
      } catch (e) {
        // Expected async failures: log diagnostics, keep the app usable.
        reportError('AccountSync.sync', e, { account: u.id });
      } finally {
        if (myGen === gen.current) inFlight.current = null;
      }
    })();
  }, [auth.status, auth.user, state.hydrated, state.profile.id, reset, state.prefs.reduceMotion, state.prefs.trueBlack, state.prefs.autoUpdate, dispatch]);

  const [realtimeEpoch, setRealtimeEpoch] = React.useState(0);

  useEffect(() => {
    if (!state.hydrated) return;
    return subscribeBackendRealtime(
      {
        getState,
        apply: (patch) => adoptLocal({ type: 'hydrate', state: patch }),
        addPosts: (posts) => {
          for (const post of posts) adoptLocal({ type: 'addPost', post });
        },
      },
      auth.status === 'signedIn' ? auth.user?.id : null,
    );
  }, [state.hydrated, auth.status, auth.user?.id, realtimeEpoch]);

  useEffect(() => {
    const detachRotation = auth.status === 'signedIn' && auth.user ? installPushTokenRotationListener() : () => {};
    let backgroundedAt = 0;
    const fg = RNAppState.addEventListener('change', (st) => {
      if (st === 'background' || st === 'inactive') {
        backgroundedAt = Date.now();
        return;
      }
      if (st === 'active') {
        const awayMs = backgroundedAt ? Date.now() - backgroundedAt : 0;
        if (awayMs > 60_000) {
          setRealtimeEpoch((n) => n + 1);
        }
        if (auth.status === 'signedIn' && auth.user) {
          void registerDevicePushToken();
          if (awayMs > 60_000) {
            const expectedUserId = auth.user.id;
            void adoptBackendState({
              getState,
              apply: (patch) => {
                if (getState().profile.id === expectedUserId) adoptLocal({ type: 'hydrate', state: patch });
              },
              addPosts: (posts) => {
                if (getState().profile.id !== expectedUserId) return;
                for (const post of posts) adoptLocal({ type: 'addPost', post });
              },
              isStale: () => getState().profile.id !== expectedUserId,
            }).catch((e) => reportError('AccountSync.foreground', e));
          } else if (awayMs > 8_000) {
            void adoptNotifications({
              getState,
              apply: (patch) => adoptLocal({ type: 'hydrate', state: patch }),
            });
          }
        }
      }
    });
    return () => {
      detachRotation();
      fg.remove();
    };
  }, [auth.status, auth.user]);

  return null;
}

/**
 * Turns a rejected backend write into something the member can see.
 *
 * lib/sync.ts rolls the optimistic cache back when the server refuses a mutation; without this the
 * rollback would be invisible and the app would look like it had simply ignored the tap. Every
 * failure therefore raises one toast that names what did not save and says the change was undone,
 * so a "successful" UI can never outlive a failed backend write.
 */
function SyncFailureToasts() {
  const seen = useRef(new Set<SyncFailure>());
  useEffect(() => {
    const flush = () => {
      for (const failure of getSyncFailures()) {
        if (seen.current.has(failure)) continue;
        seen.current.add(failure);
        toast.show({ message: `${failure.message}. It was not saved and has been undone.`, tone: 'danger', icon: 'alert-circle' });
      }
    };
    // A toast raised before the provider mounted would be dropped, so replay on mount too.
    flush();
    return subscribeSyncFailures(flush);
  }, []);
  return null;
}

function NariBackgroundToasts() {
  const pathname = usePathname();
  const router = useRouter();
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;

  useEffect(() => {
    return nariBackgroundManager.subscribeCompletion(({ run, outcome }) => {
      const current = pathnameRef.current ?? '';
      if (current === '/messages/hallyu.ai' || current === '/nari') return;
      const dest = run.scope === 'nari' ? '/nari' : '/messages/hallyu.ai';
      toast.show({
        message: outcome === 'completed' ? 'Nari finished working' : run.errorMessage || 'Nari could not finish that task',
        tone: outcome === 'completed' ? 'success' : 'danger',
        icon: outcome === 'completed' ? 'sparkles' : 'alert-circle',
        actionLabel: 'Open',
        onAction: () => router.push(dest as never),
        duration: 5000,
      });
    });
  }, [router]);

  return null;
}

/**
 * Keeps the OS notification queue in step with follows + per-drama alerts, and opens the episode
 * room when a reminder is tapped (warm or cold start).
 */
function ReminderSync() {
  const hydrated = useSlice((s) => s.hydrated);
  const router = useRouter();
  const navReady = useRootNavigationState()?.key != null;
  const navReadyRef = useRef(navReady);
  const pendingUrlRef = useRef<string | undefined>(undefined);
  const handledResponseIds = useRef(new Set<string>());
  const notifiedEpisodesRef = useRef<Set<string> | null>(null);
  const enrichedIdsRef = useRef(new Set<string>());
  navReadyRef.current = navReady;

  useEffect(() => {
    if (navReady && pendingUrlRef.current) {
      const target = pendingUrlRef.current;
      pendingUrlRef.current = undefined;
      setTimeout(() => router.push(target as never), 250);
    }
  }, [navReady, router]);

  useEffect(() => {
    if (!hydrated) return;
    if (remindersSupported) {
      installNotificationHandler();
      void ensureAndroidNotificationChannels();
    }

    let timer: ReturnType<typeof setTimeout> | undefined;
    let alive = true;

    const evaluateAndSync = async () => {
      if (!alive) return;
      const cur = getState();

      // 1. Ensure followed dramas with episode alerts ON have episode air dates loaded
      if (catalog.available && cur.prefs.notifications.episodes !== false) {
        const followedToEnrich = cur.importedDramas
          .filter(
            (d) =>
              cur.follows.dramas.includes(d.id) &&
              cur.dramaNotify[d.id] !== false &&
              d.mediaType !== 'movie' &&
              d.provider &&
              !d.episodes.some((ep) => ep.airDate) &&
              !enrichedIdsRef.current.has(d.id),
          )
          .slice(0, 4);

        if (followedToEnrich.length) {
          for (const d of followedToEnrich) enrichedIdsRef.current.add(d.id);
          const loaded = await Promise.all(
            followedToEnrich.map((d) =>
              catalog.getDrama(d.provider!.id, d.mediaType ?? 'tv').catch(() => null),
            ),
          );
          const valid = loaded.filter((x): x is NonNullable<typeof x> => Boolean(x));
          if (valid.length && alive) {
            adoptLocal({ type: 'import', dramas: valid });
          }
        }
      }

      // 2. Evaluate newly aired episodes across followed dramas (Web + Native)
      const latest = getState();
      if (!notifiedEpisodesRef.current) {
        notifiedEpisodesRef.current = await readNotifiedEpisodeKeys();
      }
      const candidates = evaluateAiredEpisodeNotifications({
        state: latest,
        alreadyNotifiedKeys: notifiedEpisodesRef.current,
      });

      if (candidates.length && alive) {
        for (const c of candidates) {
          notifiedEpisodesRef.current.add(c.key);
        }
        await persistNotifiedEpisodeKeys(notifiedEpisodesRef.current);

        adoptLocal({
          type: 'hydrate',
          state: {
            notifications: mergeEpisodeNotifications(
              latest.notifications,
              candidates.map((c) => c.notification),
            ),
          },
        });

        const lead = candidates[0]!;
        toast.show({
          message: lead.notification.title ?? lead.toastTitle,
          icon: 'notifications',
          tone: 'success',
          actionLabel: 'Open',
          onAction: () => router.push(lead.deepLink as never),
          duration: 6000,
        });

        for (const c of candidates.slice(0, 3)) {
          presentWebEpisodeNotification(c);
          if (remindersSupported) {
            void presentServerNotificationBanner({
              id: c.key,
              group: 'drama',
              title: c.notification.title,
              body: c.notification.body,
              deepLink: c.deepLink,
            });
          }
        }
      }

      // 3. Reconcile upcoming local OS scheduled episode reminders & Android Live Pulse
      if (remindersSupported && alive) {
        void syncEpisodeReminders(getState()).catch((e) => reportError('ReminderSync.schedule', e));
        void syncLivePulseBanner(getState()).catch(() => {});
      }
    };

    const schedule = (delay = 1500) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        void evaluateAndSync().catch((e) => reportError('ReminderSync.evaluate', e));
      }, delay);
    };

    schedule(2000);
    const periodic = setInterval(() => schedule(200), 5 * 60_000);

    const unsub = useHallyu.subscribe((s, prev) => {
      if (
        s.follows.dramas !== prev.follows.dramas ||
        s.dramaNotify !== prev.dramaNotify ||
        s.prefs.notifications !== prev.prefs.notifications ||
        s.prefs.livePulseBanner !== prev.prefs.livePulseBanner ||
        s.importedDramas !== prev.importedDramas
      ) {
        schedule(600);
      }
    });

    const fg = RNAppState.addEventListener('change', (st) => st === 'active' && schedule(600));

    let tapped: { remove: () => void } | null = null;
    if (remindersSupported) {
      const openResponse = (r: Notifications.NotificationResponse | null | undefined, fromTap = false) => {
        if (!r) return;
        const responseId = r.notification.request.identifier;
        if (responseId && handledResponseIds.current.has(responseId)) return;
        const url = reminderUrl(r) ?? (fromTap ? '/(tabs)/activity' : undefined);
        if (!url) return;
        if (responseId) handledResponseIds.current.add(responseId);
        if (!navReadyRef.current) {
          pendingUrlRef.current = url;
          return;
        }
        setTimeout(() => router.push(url as never), 300);
      };
      tapped = Notifications.addNotificationResponseReceivedListener((r) => openResponse(r, true));
      Notifications.getLastNotificationResponseAsync()
        .then(openResponse)
        .catch((e) => reportError('ReminderSync.lastResponse', e));
    }

    return () => {
      alive = false;
      clearTimeout(timer);
      clearInterval(periodic);
      unsub();
      fg.remove();
      tapped?.remove();
    };
  }, [hydrated, router]);
  return null;
}

/**
 * Automatic update manager:
 *  - On Web: watches Service Worker updates + `version.json` and smoothly reloads when idle.
 *  - On Android: checks for signed updates on launch + foreground, quietly pre-stages & verifies
 *    the APK in the background, and prompts with a one-tap Install action.
 */
function AppAutoUpdater() {
  const hydrated = useSlice((s) => s.hydrated);
  const autoUpdateEnabled = useSlice((s) => s.prefs.autoUpdate !== false);
  const dataSaver = useSlice((s) => Boolean(s.prefs.dataSaver));
  const router = useRouter();
  const autoRef = useRef(autoUpdateEnabled);
  const dataSaverRef = useRef(dataSaver);
  autoRef.current = autoUpdateEnabled;
  dataSaverRef.current = dataSaver;

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const isDev = typeof __DEV__ !== 'undefined' && __DEV__;
    return startWebAutoUpdater({
      isDev,
      getAutoUpdateEnabled: () => autoRef.current,
      notifyUpdating: (onManualAction, autoApplying) => {
        toast.show({
          message: autoApplying
            ? 'Updating Hallyu to the latest version…'
            : 'A new version of Hallyu is ready',
          icon: 'rocket',
          tone: 'success',
          actionLabel: autoApplying ? undefined : 'Update',
          onAction: autoApplying ? undefined : onManualAction,
          duration: autoApplying ? 1200 : 7000,
        });
      },
    });
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web' || !hydrated) return;

    const triggerNativeCycle = (force = false) => {
      void runNativeOtaUpdateCycle({
        autoUpdateEnabled: autoRef.current,
        dataSaver: dataSaverRef.current,
        force,
        onOtaReady: ({ applyNow }) => {
          toast.show({
            message: 'A quick update is ready — restarts on next open',
            icon: 'sparkles',
            tone: 'success',
            actionLabel: 'Restart',
            onAction: () => {
              void applyNow();
            },
            duration: 8000,
          });
        },
      });
      if (Platform.OS === 'android') {
        void runAndroidAutoUpdateCycle({
          autoUpdateEnabled: autoRef.current,
          dataSaver: dataSaverRef.current,
          force,
          onUpdateReady: (info, cachedReady) => {
            toast.show({
              message: cachedReady
                ? `Hallyu v${info.latest.versionName} verified & ready to install`
                : `Hallyu v${info.latest.versionName} update is available`,
              icon: 'rocket',
              tone: 'success',
              actionLabel: cachedReady ? 'Install' : 'Update',
              onAction: () => {
                if (cachedReady) {
                  void downloadAndInstallApk(info.latest).catch(() => {
                    router.push('/settings/updates');
                  });
                } else {
                  router.push('/settings/updates');
                }
              },
              duration: 8000,
            });
          },
        });
      }
    };

    let backgroundedAtMs: number | null = null;
    const bootTimer = setTimeout(() => triggerNativeCycle(false), 2600);
    const fg = RNAppState.addEventListener('change', (st) => {
      if (st === 'background' || st === 'inactive') {
        if (backgroundedAtMs === null) backgroundedAtMs = Date.now();
        return;
      }
      if (st === 'active') {
        const bgMs = backgroundedAtMs !== null ? Date.now() - backgroundedAtMs : 0;
        backgroundedAtMs = null;
        void maybeAutoApplyPendingOtaOnResume({
          autoUpdateEnabled: autoRef.current,
          backgroundDurationMs: bgMs,
        }).then((reloaded) => {
          if (!reloaded) triggerNativeCycle(false);
        });
      }
    });

    return () => {
      clearTimeout(bootTimer);
      fg.remove();
    };
  }, [hydrated, router]);

  return null;
}


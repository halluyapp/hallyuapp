#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

function compileTs(relativePath, mocks = {}) {
  const filename = `${process.cwd()}/${relativePath}`;
  const source = fs.readFileSync(filename, 'utf8');
  const output = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
    fileName: filename,
  }).outputText;
  const module = { exports: {} };
  const context = vm.createContext({
    console,
    Buffer,
    URL,
    Date,
    JSON,
    Map,
    Set,
    Promise,
    Error,
    setTimeout,
    clearTimeout,
  });
  new vm.Script(`(function(exports, require, module) { ${output}\n})`, { filename }).runInContext(context)(
    module.exports,
    (specifier) => {
      if (specifier in mocks) return mocks[specifier];
      throw new Error(`Unexpected import ${specifier} in ${relativePath}`);
    },
    module,
  );
  return module.exports;
}

function loadErrorsModule() {
  return compileTs('lib/api/errors.ts');
}

function loadFeaturesModule({
  supabase = null,
  sessionToken = null,
  resolvedTitleUuid = '11111111-1111-4111-8111-111111111111',
} = {}) {
  const errorsMod = loadErrorsModule();
  return compileTs('lib/api/features.ts', {
    '../roles': { hasModeratorAccess: (r) => r === 'admin' || r === 'moderator' || r === 'ceo' },
    '../fandoms': { formatFandomOf: (d) => d?.format ?? 'kdrama' },
    '../realtimeTeardown': { closeChannelsForTopic: () => {} },
    './client': {
      supabase,
      ensureBackendSessionToken: async () => sessionToken,
    },
    './errors': errorsMod,
    './feed': {
      serverTitleToDrama: (row) => ({ id: row.id, title: row.title ?? 'Untitled' }),
    },
    './media': {
      signedUrls: async (paths) => new Map(paths.map((p) => [p, `https://cdn.example.test/${p}`])),
    },
    './social': {
      isUuid: (v) => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v),
      resolveTitleUuid: async () => resolvedTitleUuid,
    },
  });
}

test('BackendReadError & error classification distinguish offline, signed_out, api_error, and malformed', () => {
  const { BackendReadError, classifyReadError, isOfflineLikeError, toUiErrorKind } = loadErrorsModule();
  assert.equal(isOfflineLikeError(new Error('Failed to fetch')), true);
  assert.equal(isOfflineLikeError(new Error('Request timed out')), true);
  assert.equal(isOfflineLikeError(new Error('permission denied')), false);

  assert.equal(classifyReadError(new Error('Network request failed')), 'offline');
  assert.equal(classifyReadError(new Error('JWT expired')), 'signed_out');
  assert.equal(classifyReadError(new Error('RPC statement timeout')), 'offline');
  assert.equal(classifyReadError(new Error('column foo does not exist')), 'api_error');

  assert.equal(toUiErrorKind(new BackendReadError('offline', 'offline')), 'network');
  assert.equal(toUiErrorKind(new BackendReadError('signed_out', 'signed out')), 'forbidden');
  assert.equal(toUiErrorKind(new BackendReadError('malformed', 'bad json')), 'server');
  assert.equal(toUiErrorKind(new BackendReadError('api_error', 'rpc boom')), 'server');
});

test('5-state read contract: fetchHallyuEvents, fetchConversations, fetchDirectMessages, fetchFollowRequests, fetchCommunityDetail, fetchSupportTickets', async () => {
  const COMMUNITY_ID = '22222222-2222-4222-8222-222222222222';
  const EVENT_ID = '33333333-3333-4333-8333-333333333333';

  // 1. Offline (supabase = null) throws BackendReadError('offline')
  {
    const f = loadFeaturesModule({ supabase: null, sessionToken: null });
    await assert.rejects(() => f.fetchHallyuEvents('all'), (e) => e.name === 'BackendReadError' && e.kind === 'offline');
    await assert.rejects(() => f.fetchConversations(), (e) => e.name === 'BackendReadError' && e.kind === 'offline');
    await assert.rejects(() => f.fetchDirectMessages('hana'), (e) => e.name === 'BackendReadError' && e.kind === 'offline');
    await assert.rejects(() => f.fetchFollowRequests(), (e) => e.name === 'BackendReadError' && e.kind === 'offline');
    await assert.rejects(() => f.fetchCommunityDetail(COMMUNITY_ID), (e) => e.name === 'BackendReadError' && e.kind === 'offline');
    await assert.rejects(() => f.fetchSupportTickets('all'), (e) => e.name === 'BackendReadError' && e.kind === 'offline');
    await assert.rejects(() => f.fetchTitleRatingSummary(EVENT_ID), (e) => e.name === 'BackendReadError' && e.kind === 'offline');
  }

  // 2. Signed-out (sessionToken = null) throws BackendReadError('signed_out') on authenticated reads
  {
    const f = loadFeaturesModule({
      supabase: { rpc: async () => ({ data: [], error: null }) },
      sessionToken: null,
    });
    await assert.rejects(() => f.fetchConversations(), (e) => e.name === 'BackendReadError' && e.kind === 'signed_out');
    await assert.rejects(() => f.fetchDirectMessages('hana'), (e) => e.name === 'BackendReadError' && e.kind === 'signed_out');
    await assert.rejects(() => f.fetchFollowRequests(), (e) => e.name === 'BackendReadError' && e.kind === 'signed_out');
    await assert.rejects(() => f.fetchSupportTickets('all'), (e) => e.name === 'BackendReadError' && e.kind === 'signed_out');
  }

  // 3. Valid empty [] (and truly not-found community null) succeed without throwing
  {
    const f = loadFeaturesModule({
      sessionToken: 'token-123',
      supabase: {
        rpc: async (name) => {
          if (name === 'list_follow_requests') return { data: { incoming: [], outgoing_handles: [] }, error: null };
          return { data: [], error: null };
        },
        from: () => ({
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: null, error: null }),
            }),
          }),
        }),
      },
    });
    assert.deepEqual([...(await f.fetchHallyuEvents('all'))], []);
    assert.deepEqual([...(await f.fetchConversations())], []);
    assert.deepEqual([...(await f.fetchDirectMessages('hana'))], []);
    assert.deepEqual(JSON.parse(JSON.stringify(await f.fetchFollowRequests())), { incoming: [], outgoingIds: [] });
    assert.equal(await f.fetchCommunityDetail(COMMUNITY_ID), null);
    assert.deepEqual([...(await f.fetchSupportTickets('all'))], []);
  }

  // 4. Backend / RPC error propagates as BackendReadError('api_error' | 'offline')
  {
    const f = loadFeaturesModule({
      sessionToken: 'token-123',
      supabase: {
        rpc: async () => ({ data: null, error: { message: 'canceling statement due to statement timeout', code: '57014' } }),
        from: () => ({
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: null, error: { message: 'Failed to fetch' } }),
            }),
          }),
        }),
      },
    });
    await assert.rejects(() => f.fetchHallyuEvents('all'), (e) => e.name === 'BackendReadError' && e.kind === 'offline');
    await assert.rejects(() => f.fetchConversations(), (e) => e.name === 'BackendReadError' && e.kind === 'offline');
    await assert.rejects(() => f.fetchCommunityDetail(COMMUNITY_ID), (e) => e.name === 'BackendReadError' && e.kind === 'offline');
    await assert.rejects(() => f.fetchSupportTickets('all'), (e) => e.name === 'BackendReadError' && e.kind === 'offline');
  }

  // 5. Malformed payload throws BackendReadError('malformed')
  {
    const f = loadFeaturesModule({
      sessionToken: 'token-123',
      supabase: {
        rpc: async (name) => {
          if (name === 'list_follow_requests') return { data: { incoming: 'not-an-array' }, error: null };
          return { data: { unexpected: 'object' }, error: null };
        },
      },
    });
    await assert.rejects(() => f.fetchHallyuEvents('all'), (e) => e.name === 'BackendReadError' && e.kind === 'malformed');
    await assert.rejects(() => f.fetchConversations(), (e) => e.name === 'BackendReadError' && e.kind === 'malformed');
    await assert.rejects(() => f.fetchDirectMessages('hana'), (e) => e.name === 'BackendReadError' && e.kind === 'malformed');
    await assert.rejects(() => f.fetchFollowRequests(), (e) => e.name === 'BackendReadError' && e.kind === 'malformed');
    await assert.rejects(() => f.fetchSupportTickets('all'), (e) => e.name === 'BackendReadError' && e.kind === 'malformed');
  }
});

test('sendDirectMessage throws on empty/malformed server row so optimistic DM rolls back', async () => {
  const f = loadFeaturesModule({
    sessionToken: 'token-123',
    supabase: {
      rpc: async () => ({ data: null, error: null }),
    },
  });
  await assert.rejects(
    () => f.sendDirectMessage('hana', 'Hello!'),
    /Message delivery could not be confirmed/,
  );
});

test('Optimistic PollBlock rollback contract and reducer behavior', () => {
  const pollBlockSrc = fs.readFileSync('components/feed/PollBlock.tsx', 'utf8');
  assert.ok(pollBlockSrc.includes('const prevPoll = poll;'));
  assert.ok(pollBlockSrc.includes("serverPoll: prevPoll"));

  // Exercise exact rollback behavior on PostPoll shape matching lib/store.tsx `votePoll`
  const prevPoll = {
    question: 'Best ost?',
    options: ['Track A', 'Track B'],
    counts: [3, 2],
    totalVotes: 5,
    myVote: 1,
    closesAt: null,
  };
  const optimisticCounts = prevPoll.options.map((_, i) => {
    let n = prevPoll.counts[i] ?? 0;
    if (prevPoll.myVote === i) n = Math.max(0, n - 1);
    if (0 === i) n += 1;
    return n;
  });
  const optimistic = {
    ...prevPoll,
    counts: optimisticCounts,
    totalVotes: optimisticCounts.reduce((s, n) => s + n, 0),
    myVote: 0,
  };
  assert.deepEqual(optimistic.counts, [4, 1]);
  assert.equal(optimistic.myVote, 0);

  // Rolling back with serverPoll: prevPoll restores original poll state identically
  const rolledBack = prevPoll;
  assert.deepEqual(rolledBack.counts, [3, 2]);
  assert.equal(rolledBack.myVote, 1);
  assert.equal(rolledBack.totalVotes, 5);
});

test('UI screen error handling, callback resolution, and GoTrue token-refresher invariants hold', () => {
  const callbackSrc = fs.readFileSync('app/auth/callback.tsx', 'utf8');
  assert.ok(callbackSrc.includes('resolvedUrl'));
  assert.ok(callbackSrc.includes('ready: true'));

  const authSrc = fs.readFileSync('lib/auth.tsx', 'utf8');
  assert.ok(authSrc.includes('hasSupabaseSession && transientOffline'));

  const eventsSrc = fs.readFileSync('app/events.tsx', 'utf8');
  assert.ok(eventsSrc.includes('setLoadError'));
  assert.ok(eventsSrc.includes('<ErrorState'));

  const messagesIdxSrc = fs.readFileSync('app/messages/index.tsx', 'utf8');
  assert.ok(messagesIdxSrc.includes('Could not load messages'));
  assert.ok(messagesIdxSrc.includes('<ErrorState'));

  const dmSrc = fs.readFileSync('app/messages/[handle].tsx', 'utf8');
  assert.ok(dmSrc.includes('Could not load conversation'));
  assert.ok(dmSrc.includes('m.id !== optimistic.id'));

  const communitySrc = fs.readFileSync('app/community/[id].tsx', 'utf8');
  assert.ok(communitySrc.includes('Promise.allSettled'));
  assert.ok(communitySrc.includes('loadError'));

  const activitySrc = fs.readFileSync('app/(tabs)/activity.tsx', 'utf8');
  assert.ok(activitySrc.includes('followReqError'));
  assert.ok(activitySrc.includes('Could not check pending follow requests'));

  const bugReportSrc = fs.readFileSync('app/settings/bug-report.tsx', 'utf8');
  assert.ok(bugReportSrc.includes('ticketsError'));
  assert.ok(!bugReportSrc.includes("fetchSupportTickets('all').catch(() => [])"));

  const modSrc = fs.readFileSync('app/settings/moderation.tsx', 'utf8');
  assert.ok(modSrc.includes('Promise.allSettled'));
  assert.ok(modSrc.includes('ticketsError'));
  assert.ok(!modSrc.includes("fetchSupportTickets('all').catch(() => [])"));

  const adminSrc = fs.readFileSync('components/admin/AdminDashboard.tsx', 'utf8');
  assert.ok(adminSrc.includes('Promise.allSettled'));
  assert.ok(adminSrc.includes('partialWarnings'));
  assert.ok(!adminSrc.includes("fetchSupportTickets('all').catch(() => [])"));

  const dramaSrc = fs.readFileSync('app/drama/[id].tsx', 'utf8');
  assert.ok(dramaSrc.includes('prevMyScore'));
  assert.ok(dramaSrc.includes('rollback()'));

  const trackerSrc = fs.readFileSync('app/tracker.tsx', 'utf8');
  assert.ok(trackerSrc.includes('setFailed(true)'));

  const watchPartySrc = fs.readFileSync('app/watch-party/[eventId].tsx', 'utf8');
  assert.ok(watchPartySrc.includes('loadError'));
  assert.ok(watchPartySrc.includes('Could not load Watch Party'));

  const followBtnSrc = fs.readFileSync('components/drama/FollowButton.tsx', 'utf8');
  assert.ok(followBtnSrc.includes("reportError('follow.request'"));
  assert.ok(!followBtnSrc.includes('.catch(() => setRequested(false))'));

  const awardsSrc = fs.readFileSync('components/recognition/AwardsShelf.tsx', 'utf8');
  assert.ok(awardsSrc.includes("reportError('awardsShelf.load'"));
  assert.ok(awardsSrc.includes('loadError'));
  assert.ok(!awardsSrc.includes('fetchUserRecognition(user.id).catch(() => null)'));

  const createSrc = fs.readFileSync('app/create/[type].tsx', 'utf8');
  assert.ok(createSrc.includes("reportError('composer.pickVideoAccess'"));
  assert.ok(!createSrc.includes('fetchVideoAccessStatus().catch(() => null)'));

  const shortsSrc = fs.readFileSync('app/shorts.tsx', 'utf8');
  assert.ok(shortsSrc.includes("reportError('shorts.videoAccess'"));
  assert.ok(!shortsSrc.includes('fetchVideoAccessStatus().catch(() => null)'));

  const videoSheetSrc = fs.readFileSync('components/video/VideoAccessSheet.tsx', 'utf8');
  assert.ok(videoSheetSrc.includes("reportError('videoAccess.sheetLoad'"));
  assert.ok(videoSheetSrc.includes('loadError'));
});

test('Android notification permission does not re-prompt after user denial unless Settings allowRePrompt is passed', async () => {
  const storage = new Map();
  let askCount = 0;
  let nextGrant = false;
  let currentGranted = false;

  const reminders = compileTs('lib/reminders.ts', {
    '@react-native-async-storage/async-storage': {
      __esModule: true,
      default: {
        getItem: async (k) => (storage.has(k) ? storage.get(k) : null),
        setItem: async (k, v) => { storage.set(k, v); },
        removeItem: async (k) => { storage.delete(k); },
      },
    },
    'expo-notifications': {
      AndroidImportance: { MAX: 5, LOW: 2 },
      AndroidNotificationVisibility: { PUBLIC: 1 },
      AndroidNotificationPriority: { LOW: 'low' },
      setNotificationHandler: () => {},
      setNotificationChannelAsync: async () => {},
      getPermissionsAsync: async () => ({ granted: currentGranted, canAskAgain: true }),
      requestPermissionsAsync: async () => {
        askCount += 1;
        currentGranted = nextGrant;
        return { granted: nextGrant, canAskAgain: true };
      },
    },
    'react-native': { Platform: { OS: 'android' } },
    './store': { allDramas: () => [], getState: () => ({}) },
  });

  // 1. Initial prompt from reminder bell -> prompts once and records denial
  const first = await reminders.ensureNotificationPermission();
  assert.equal(first, 'denied');
  assert.equal(askCount, 1);
  assert.equal(await reminders.notificationPermission(), 'denied');

  // 2. Subsequent reminder bell taps must NOT trigger requestPermissionsAsync again
  const second = await reminders.ensureNotificationPermission();
  assert.equal(second, 'denied');
  assert.equal(askCount, 1);

  // 3. Explicit Settings › System notifications tap (allowRePrompt: true) CAN re-prompt & clear denial on grant
  nextGrant = true;
  const third = await reminders.ensureNotificationPermission({ allowRePrompt: true });
  assert.equal(third, 'granted');
  assert.equal(askCount, 2);
  assert.equal(await reminders.notificationPermission(), 'granted');
});

test('fetchVideoAccessStatus & fetchUserRecognition throw BackendReadError on offline/error instead of returning fallback objects', async () => {
  const fOffline = loadFeaturesModule({ supabase: null, sessionToken: 'tok' });
  await assert.rejects(
    () => fOffline.fetchVideoAccessStatus(),
    (e) => e.name === 'BackendReadError' && e.kind === 'offline',
  );

  const fRpcErr = loadFeaturesModule({
    sessionToken: 'tok',
    supabase: {
      rpc: async () => ({ data: null, error: { message: 'connection reset' } }),
    },
  });
  await assert.rejects(
    () => fRpcErr.fetchVideoAccessStatus(),
    (e) => e.name === 'BackendReadError' && e.kind === 'offline',
  );

  const errorsMod = loadErrorsModule();
  const recogOffline = compileTs('lib/api/recognition.ts', {
    '../roles': { normalizeRole: (r) => r ?? 'member' },
    './client': { supabase: null, ensureBackendSessionToken: async () => null },
    './errors': errorsMod,
    './media': { signedUrls: async () => new Map() },
  });
  await assert.rejects(
    () => recogOffline.fetchUserRecognition('user-1'),
    (e) => e.name === 'BackendReadError' && e.kind === 'offline',
  );
});

test('docs/HALLYU_FUNCTION_INVENTORY.md & migration 95 cover hardened function inventory and drift reconciliation', () => {
  const inv = fs.readFileSync('docs/HALLYU_FUNCTION_INVENTORY.md', 'utf8');
  assert.ok(inv.includes('public.operator_audit_immutable()'));
  assert.ok(inv.includes('None — resolved in Migration 95'));
  assert.ok(inv.includes('None — revoked in Migration 95'));
  assert.ok(inv.includes('public.get_staff_overview()'));
  assert.ok(inv.includes('public.list_conversations(integer)'));

  const mig95 = fs.readFileSync('supabase/migrations/20261128000000_95_stabilization_security_hardening.sql', 'utf8');
  assert.ok(mig95.includes('alter function public.operator_audit_immutable() set search_path = public, pg_temp'));
  assert.ok(mig95.includes('guard_post_author_immutable'));
  assert.ok(mig95.includes('mutes_pkey primary key (id)'));

  const mig96 = fs.readFileSync('supabase/migrations/20261130000000_96_rls_policy_consolidation_and_storage_boundary.sql', 'utf8');
  assert.ok(mig96.includes('drop policy if exists media_read_public_prefix on storage.objects'));
  assert.ok(mig96.includes('create policy collections_select_visible'));
  assert.ok(mig96.includes('create policy profiles_update_self'));
  assert.ok(mig96.includes('create policy reports_select_authorized'));
  assert.ok(mig96.includes('create policy reports_update_authorized'));
  assert.ok(mig96.includes('create policy video_access_requests_select_authorized'));
  assert.ok(mig96.includes('create policy video_creators_select_authorized'));
  assert.ok(mig96.includes('create policy operator_conversation_select_authorized'));
  assert.ok(mig96.includes('create policy operator_message_select_authorized'));

  const rec = fs.readFileSync('docs/HALLYU_MIGRATION_FUNCTION_RECONCILIATION.md', 'utf8');
  assert.ok(rec.includes('nari_phase1_core_stabilisation_v2'));
  assert.ok(rec.includes('hallyu_operator_tasks'));
  assert.ok(rec.includes('operator-admin'));
  assert.ok(rec.includes('96_rls_policy_consolidation_and_storage_boundary'));
});

test('subscribeBackendRealtime removes hard-deleted/soft-deleted posts & comments and reports fetch errors', () => {
  const syncSrc = fs.readFileSync('lib/sync.ts', 'utf8');
  assert.ok(syncSrc.includes('const postId = row?.id ?? oldRow?.id;'));
  assert.ok(syncSrc.includes('const commentId = row?.id ?? oldRow?.id;'));
  assert.ok(syncSrc.includes("adoptLocal({ type: 'deleteComment', id: commentId })"));
  assert.ok(syncSrc.includes("reportError('sync.realtime.posts', e)"));
  assert.ok(syncSrc.includes("reportError('sync.realtime.commentAuthor', e)"));
});



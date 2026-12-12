/**
 * Headless render smoke test for the cinematic tour (components/tour).
 *
 * Renders every scene plus the full self-playing film under jsdom with
 * react-test-renderer, drives the master clock through the entire timeline, and
 * verifies: scene order, caption sync, pause/resume, skip, restart, mute, the finale
 * CTAs, and that no animation frames keep running after unmount.
 *
 * Prerequisites (dev-only, not part of the app bundle):
 *   npm i --no-save jsdom react-test-renderer@18.2.0
 * Run:
 *   node scripts/test-tour-smoke.mjs
 *
 * Native-only modules (expo-*, safe-area, storage, net, vector icons) are stubbed at
 * require-time; react-native is aliased to react-native-web. No network, no store
 * mutations, and no Supabase traffic can happen from this test.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const appReactPath = path.join(repoRoot, 'node_modules/react/index.js');
const stubDir = '/tmp/tour-smoke-stubs';
fs.mkdirSync(stubDir, { recursive: true });

// ── Stubs (written once) ─────────────────────────────────────────────────────
const writeStub = (name, src) => {
  const p = path.join(stubDir, name);
  fs.writeFileSync(p, src);
  return p;
};
const reactRequireLine = `const React = require(${JSON.stringify(appReactPath)});`;

const GENERIC_STUB = writeStub(
  'generic.cjs',
  `${reactRequireLine}
function Generic(props) { return React.createElement('GenericStub', { label: typeof props === 'object' && props ? (props.name || props.label) : undefined }, props && props.children); }
module.exports = new Proxy(Generic, {
  get(target, prop) {
    if (prop === '__esModule') return true;
    if (prop === 'default') return target;
    if (typeof prop === 'symbol' || prop === 'then' || prop === 'prototype') return target[prop];
    return Generic;
  },
});
`,
);

const ICONS_STUB = writeStub(
  'icons.cjs',
  `${reactRequireLine}
function Ionicons({ name, size = 16, color, style }) {
  return React.createElement('IoniconsStub', { name, size, color, style });
}
module.exports = new Proxy({ Ionicons }, {
  get(target, prop) {
    if (prop === '__esModule') return true;
    if (prop === 'default') return target;
    if (prop in target) return target[prop];
    if (typeof prop === 'symbol') return undefined;
    return Ionicons;
  },
});
`,
);

const ROUTER_STUB = writeStub(
  'router.cjs',
  `${reactRequireLine}
const router = {
  push() {}, replace() {}, back() {}, forward() {},
  canGoBack() { return false; }, navigate() {}, setParams() {}, preload() {},
};
exports.useRouter = () => router;
exports.useLocalSearchParams = () => ({});
exports.useGlobalSearchParams = () => ({});
exports.usePathname = () => '/tour';
exports.useSegments = () => [];
exports.Link = ({ children, ...rest }) => React.createElement('LinkStub', rest, children);
exports.Redirect = () => null;
exports.ExpoRoot = ({ children }) => children;
exports.Stack = { Screen: () => null };
exports.default = exports;
`,
);

const SAFE_AREA_STUB = writeStub(
  'safeArea.cjs',
  `${reactRequireLine}
const insets = { top: 0, right: 0, bottom: 0, left: 0 };
exports.SafeAreaView = ({ children, ...rest }) => React.createElement('SafeAreaViewStub', rest, children);
exports.SafeAreaProvider = ({ children }) => children;
exports.SafeAreaInsetsContext = React.createContext(insets);
exports.useSafeAreaInsets = () => insets;
exports.useSafeAreaFrame = () => ({ x: 0, y: 0, width: 1024, height: 768 });
exports.initialWindowMetrics = null;
`,
);

const ASYNC_STORAGE_STUB = writeStub(
  'asyncStorage.cjs',
  `const storage = {
  getItem: async () => null,
  setItem: async () => {},
  removeItem: async () => {},
  multiGet: async () => [],
  multiSet: async () => {},
  multiRemove: async () => {},
  getAllKeys: async () => [],
};
module.exports = { __esModule: true, default: storage, ...storage };
`,
);

const NETINFO_STUB = writeStub(
  'netInfo.cjs',
  `const netinfo = {
  addEventListener: () => () => {},
  fetch: async () => ({ isConnected: true, isInternetReachable: true, type: 'wifi' }),
};
module.exports = { __esModule: true, default: netinfo, ...netinfo };
`,
);

// ── Module resolution overrides ──────────────────────────────────────────────
const Module = require('node:module');
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, isMain, options) {
  if (request === 'react-native') {
    return origResolve.call(this, 'react-native-web', parent, isMain, options);
  }
  if (request === 'expo-router') return ROUTER_STUB;
  if (request === '@expo/vector-icons') return ICONS_STUB;
  if (request.startsWith('expo-')) return GENERIC_STUB;
  if (request === 'react-native-safe-area-context') return SAFE_AREA_STUB;
  if (request === '@react-native-async-storage/async-storage') return ASYNC_STORAGE_STUB;
  if (request === '@react-native-community/netinfo') return NETINFO_STUB;
  if (request === 'react-native-svg') return GENERIC_STUB;
  return origResolve.call(this, request, parent, isMain, options);
};

// ── TypeScript transpile hook (.ts / .tsx under the repo) ────────────────────
const ts = require(path.join(repoRoot, 'node_modules/typescript'));
const compile = (module, filename) => {
  const source = fs.readFileSync(filename, 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
      allowJs: false,
    },
    fileName: filename,
  });
  module._compile(outputText, filename);
};
require.extensions['.ts'] = compile;
require.extensions['.tsx'] = compile;
// Metro-style asset handling: images/fonts resolve to their path string.
for (const ext of ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.otf', '.ttf', '.mp3', '.mp4']) {
  require.extensions[ext] = (module, filename) => {
    module.exports = filename;
  };
}

// ── jsdom + controlled clock ─────────────────────────────────────────────────
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<!doctype html><html><body></body></html>', {
  url: 'http://localhost/',
  pretendToBeVisual: false,
});
global.window = dom.window;
global.document = dom.window.document;
Object.defineProperty(global, 'navigator', { value: dom.window.navigator, configurable: true, writable: true });
// jsdom has no layout engine: give it a viewport so width-dependent UI (film header) renders.
Object.defineProperty(dom.window.document.documentElement, 'clientWidth', { value: 1024, configurable: true });
Object.defineProperty(dom.window.document.documentElement, 'clientHeight', { value: 768, configurable: true });
global.HTMLElement = dom.window.HTMLElement;
global.Element = dom.window.Element;
global.Node = dom.window.Node;
global.Text = dom.window.Text;
global.getComputedStyle = dom.window.getComputedStyle.bind(dom.window);
global.IS_REACT_ACT_ENVIRONMENT = true;
for (const key of [
  'ShadowRoot',
  'CSSStyleSheet',
  'MutationObserver',
  'SVGElement',
  'HTMLInputElement',
  'HTMLTextAreaElement',
  'HTMLIFrameElement',
  'CustomEvent',
  'Event',
  'InputEvent',
  'KeyboardEvent',
  'MouseEvent',
  'requestIdleCallback',
  'cancelIdleCallback',
]) {
  if (global[key] === undefined && dom.window[key] !== undefined) {
    global[key] = dom.window[key];
  }
}

let simNow = 0;
let rafSeq = 0;
let rafQueue = [];
const simPerformance = { now: () => simNow };
Object.defineProperty(global, 'performance', { value: simPerformance, configurable: true, writable: true });
// react-native-web's TimingAnimation measures elapsed time with Date.now(); keep it on the
// simulated clock too, so component animations advance with the pumped frames.
const realDateNow = Date.now.bind(Date);
const epochBase = realDateNow();
Date.now = () => epochBase + simNow;
const raf = (cb) => {
  const id = ++rafSeq;
  rafQueue.push({ id, cb, stack: process.env.TOUR_DEBUG ? new Error('raf').stack : undefined });
  return id;
};
const caf = (id) => {
  rafQueue = rafQueue.filter((t) => t.id !== id);
};
global.requestAnimationFrame = raf;
global.cancelAnimationFrame = caf;
dom.window.requestAnimationFrame = raf;
dom.window.cancelAnimationFrame = caf;
try {
  Object.defineProperty(dom.window, 'performance', { value: simPerformance, configurable: true });
} catch {
  /* jsdom may expose it read-only; components use the global anyway */
}

/** Advance simulated time by stepMs and flush one animation frame. */
function frame(stepMs = 250) {
  simNow += stepMs;
  const q = rafQueue;
  rafQueue = [];
  for (const { cb } of q) {
    try {
      cb(simNow);
    } catch (e) {
      throw e;
    }
  }
}
const idleFrames = () => rafQueue.length;

// ── React test renderer ──────────────────────────────────────────────────────
const React = require(path.join(repoRoot, 'node_modules/react'));
const TestRenderer = require(path.join(repoRoot, 'node_modules/react-test-renderer'));
const { act } = TestRenderer;
const h = React.createElement;

// ── Assertions helpers ───────────────────────────────────────────────────────
let failures = 0;
const ok = (cond, msg) => {
  if (cond) {
    console.log(`  ✓ ${msg}`);
  } else {
    failures += 1;
    console.error(`  ✗ ${msg}`);
  }
};

function collectStrings(instance, out = []) {
  if (!instance) return out;
  for (const child of instance.children ?? []) {
    if (typeof child === 'string') out.push(child);
    else if (child && typeof child === 'object') collectStrings(child, out);
  }
  return out;
}

function chapterOf(root) {
  return collectStrings(root).find((s) => /^\d\d · /.test(s)) ?? null;
}

function press(root, label) {
  const nodes = root.findAll(
    (n) => n.props && n.props.accessibilityLabel === label && typeof n.props.onPress === 'function',
  );
  if (!nodes.length) throw new Error(`pressable not found: ${label}`);
  act(() => {
    nodes[0].props.onPress();
  });
}

const SCENE_FILES = [
  ['SceneOpening', 'scenes/SceneOpening.tsx'],
  ['SceneAppOpen', 'scenes/SceneAppOpen.tsx'],
  ['SceneOnboarding', 'scenes/SceneOnboarding.tsx'],
  ['SceneFeed', 'scenes/SceneFeed.tsx'],
  ['SceneCreatePost', 'scenes/SceneCreatePost.tsx'],
  ['SceneComments', 'scenes/SceneComments.tsx'],
  ['SceneExplore', 'scenes/SceneExplore.tsx'],
  ['SceneProfile', 'scenes/SceneProfile.tsx'],
  ['SceneMessages', 'scenes/SceneMessages.tsx'],
  ['SceneNariStudio', 'scenes/SceneNariStudio.tsx'],
  ['SceneFinale', 'scenes/SceneFinale.tsx'],
];

async function pump(n, stepMs = 250) {
  for (let i = 0; i < n; i++) {
    await act(async () => {
      frame(stepMs);
    });
  }
}

async function main() {
  console.log('\n1) Choreography math (tourScript)');
  const script = require(path.join(repoRoot, 'components/tour/tourScript.ts'));
  const { TOUR_SCENES, SCENE_STARTS, TOTAL_DURATION_MS, sceneIndexAt, cueCountAt } = script;
  ok(TOTAL_DURATION_MS === 180_000, `total duration is 180s (got ${TOTAL_DURATION_MS}ms)`);
  ok(TOUR_SCENES.length === 11, `11 scenes (got ${TOUR_SCENES.length})`);
  ok(
    TOUR_SCENES.every((s, i) => s.cues.every((c, j) => j === 0 || c.at >= s.cues[j - 1].at)),
    'every scene lists cues in ascending time order',
  );
  ok(
    TOUR_SCENES.every((s) => !s.narration || s.narration.end < s.durationMs),
    'every narration window ends inside its scene',
  );
  ok(sceneIndexAt(0) === 0 && sceneIndexAt(179_999) === 10, 'scene lookup covers both ends');
  ok(
    sceneIndexAt(SCENE_STARTS[4] + 100) === 4 &&
      cueCountAt(TOUR_SCENES[4], -1) === 0 &&
      cueCountAt(TOUR_SCENES[4], TOUR_SCENES[4].durationMs) === TOUR_SCENE_CUES(4),
    'cue counting matches the script',
  );
  function TOUR_SCENE_CUES(i) {
    return TOUR_SCENES[i].cues.length;
  }

  console.log('\n2) Every scene renders headlessly (5 frames each)');
  const { TourClockProvider } = require(path.join(repoRoot, 'components/tour/tourClock.tsx'));
  const finaleProps = { onGetStarted() {}, onOpenFeed() {}, onSignIn() {} };
  for (const [name, rel] of SCENE_FILES) {
    const mod = require(path.join(repoRoot, 'components/tour', rel));
    const Comp = mod[name];
    let renderer;
    await act(async () => {
      renderer = TestRenderer.create(h(TourClockProvider, null, h(Comp, name === 'SceneFinale' ? finaleProps : null)));
    });
    await pump(5);
    const strings = collectStrings(renderer.root);
    ok(strings.length > 4, `${name} renders content (${strings.length} text nodes)`);
    await act(async () => renderer.unmount());
    if (process.env.TOUR_DEBUG) console.log(`  DEBUG after ${name}: pending=${idleFrames()}`);
  }

  console.log('\n3) Full film: autoplay, captions, chapter order');
  const { HallyuMotionTour } = require(path.join(repoRoot, 'components/onboarding/HallyuMotionTour.tsx'));
  let joins = 0;
  let feeds = 0;
  let signs = 0;
  let closes = 0;
  let tour;
  await act(async () => {
    tour = TestRenderer.create(
      h(HallyuMotionTour, {
        onClose: () => (closes += 1),
        onGetStarted: () => (joins += 1),
        onOpenFeed: () => (feeds += 1),
        onSignIn: () => (signs += 1),
      }),
    );
  });

  if (process.env.TOUR_DEBUG) {
    console.log('DEBUG innerWidth=', dom.window.innerWidth, 'docClientWidth=', dom.window.document.documentElement.clientWidth);
    console.log('DEBUG strings:', collectStrings(tour.root).slice(0, 60).join(' | '));
  }

  if (process.env.TOUR_DEBUG) console.log('DEBUG after mount: pending=', idleFrames());
  const seenChapters = [];
  const seenText = new Set();
  const sample = () => {
    const c = chapterOf(tour.root);
    if (c && !seenChapters.includes(c)) seenChapters.push(c);
    for (const s of collectStrings(tour.root)) seenText.add(s);
  };

  // Run until the film reaches scene 02 (proves autoplay + first chapter cut + captions).
  for (let i = 0; i < 90 && !seenChapters.some((c) => c.startsWith('02')); i++) {
    await pump(1);
    sample();
  }
  ok(seenChapters[0]?.startsWith('01'), `starts on scene 01 (got ${seenChapters[0]})`);
  ok(seenChapters.some((c) => c.startsWith('02')), `auto-advances to scene 02 (saw: ${seenChapters.join(' | ')})`);
  ok(
    [...seenText].some((t) => t.includes('Every story creates a connection')),
    'scene 01 narration caption was on screen in sync',
  );

  if (process.env.TOUR_DEBUG) console.log('DEBUG after phase3: pending=', idleFrames());
  console.log('\n4) Pause freezes the film; resume continues');
  press(tour.root, 'Pause the film');
  const frozenChapter = chapterOf(tour.root);
  await pump(12);
  ok(chapterOf(tour.root) === frozenChapter, `paused chapter stays ${frozenChapter}`);
  press(tour.root, 'Play the film');
  let resumed = false;
  for (let i = 0; i < 80 && !resumed; i++) {
    await pump(1);
    resumed = chapterOf(tour.root) !== frozenChapter;
  }
  ok(resumed, 'resume continues playback');

  console.log('\n5) Skip lands on the finale; CTAs are live and wired');
  press(tour.root, 'Skip the introduction to the end');
  // The tier decides how many chapters play (lite 6, standard 8, full 11), so assert the last
  // chapter on screen is the finale instead of a fixed scene number.
  const skipChapter = chapterOf(tour.root);
  ok(
    /final/i.test(skipChapter ?? ''),
    `skip jumps to the finale chapter (got ${skipChapter})`,
  );
  await pump(40); // ≥8.2s of scene-local time → CTA cue
  sample();
  press(tour.root, 'Join Hallyu — create your account');
  ok(joins === 1, 'JOIN HALLYU routes to registration');
  press(tour.root, 'Explore the community as a guest');
  ok(feeds === 1, 'EXPLORE THE COMMUNITY enters the feed');
  press(tour.root, 'Sign in to Hallyu');
  ok(signs === 1, 'Sign-in entry point works');

  if (process.env.TOUR_DEBUG) console.log('DEBUG after phase5: pending=', idleFrames());
  console.log('\n6) Mute + restart + close');
  press(tour.root, 'Mute narration');
  ok(
    tour.root.findAll((n) => n.props?.accessibilityLabel === 'Unmute narration').length > 0,
    'mute toggles to unmute',
  );
  press(tour.root, 'Restart from the beginning');
  ok(chapterOf(tour.root)?.startsWith('01'), `restart returns to scene 01 (got ${chapterOf(tour.root)})`);
  press(tour.root, 'Close the film');
  ok(closes === 1, 'close returns to the previous screen');

  if (process.env.TOUR_DEBUG) console.log('DEBUG before unmount: pending=', idleFrames());
  await act(async () => tour.unmount());

  console.log('\n7) No animation frames keep running after leaving the tour');
  for (let i = 0; i < 20 && rafQueue.length > 0; i++) await pump(1);
  if (rafQueue.length) {
    for (const t of rafQueue.slice(0, 25)) {
      console.log('  pending rAF ←', (t.stack || '?').split('\n').slice(1, 4).join(' | '));
    }
  }
  ok(idleFrames() === 0, `rAF queue drained after unmount (${idleFrames()} pending)`);

  console.log(failures === 0 ? '\nALL TOUR SMOKE CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('\nSMOKE TEST CRASHED:\n', err);
  process.exit(1);
});

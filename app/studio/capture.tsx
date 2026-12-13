import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { colors, radius, space } from '../../constants/theme';
import { AudioSheet } from '../../components/studio/AudioSheet';
import { Button } from '../../components/ui/Button';
import { Chip } from '../../components/ui/Chip';
import { Screen } from '../../components/ui/Screen';
import { Sheet } from '../../components/ui/Sheet';
import { Text } from '../../components/ui/Text';
import { useToast } from '../../components/ui/Toast';
import { probeDurationMs, STILL_DURATION_MS } from '../../lib/studio/probe';
import { emptyProject, uid, type ClipModel } from '../../lib/studio/project';
import { clipThumb } from '../../lib/studio/thumbs';
import { getStudioProject, startStudioProject, updateStudioProject, useStudioProject } from '../../lib/studio/session';

const TIMER_STEPS = [0, 3, 10] as const;
const SPEED_STEPS = [0.5, 1, 2] as const;

/**
 * Capture, rebuilt to the locked mockup: full-bleed camera with thirds grid and
 * focus reticle, flash/settings circles up top, the flip/timer/speed/grid pill on
 * the right, the clip tray with duration thumbs, and Import · record ring · Sound.
 */
export default function StudioCapture() {
  const router = useRouter();
  const params = useLocalSearchParams<{ mode?: string }>();
  const toast = useToast();
  const project = useStudioProject();
  const [camPerm, requestCamPerm] = useCameraPermissions();

  const [facing, setFacing] = useState<'back' | 'front'>('back');
  const [flash, setFlash] = useState<'off' | 'on' | 'auto'>('off');
  const [grid, setGrid] = useState(true);
  const [timerIdx, setTimerIdx] = useState(0);
  const [speedIdx, setSpeedIdx] = useState(1);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [soundOpen, setSoundOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [busy, setBusy] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const camRef = useRef<CameraView>(null);
  const recPromiseRef = useRef<Promise<{ uri?: string } | null> | null>(null);
  const recStartedRef = useRef(0);
  const speedRef = useRef(SPEED_STEPS[speedIdx]);

  useEffect(() => {
    if (!getStudioProject()) startStudioProject(emptyProject());
  }, []);

  // Hub can hand us straight into the gallery.
  const autoGallery = useRef(false);
  useEffect(() => {
    if (params.mode === 'gallery' && !autoGallery.current) {
      autoGallery.current = true;
      void pickFromGallery();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.mode]);

  // Recording elapsed ticker.
  useEffect(() => {
    if (!recording) {
      setElapsed(0);
      return;
    }
    const t = setInterval(() => setElapsed(Math.floor((Date.now() - recStartedRef.current) / 1000)), 500);
    return () => clearInterval(t);
  }, [recording]);

  const ensureProject = () => {
    if (!getStudioProject()) startStudioProject(emptyProject());
    return getStudioProject()!;
  };

  const addClip = async (uri: string, opts: { still?: boolean } = {}) => {
    ensureProject();
    setBusy(true);
    try {
      const durationMs = opts.still ? STILL_DURATION_MS : await probeDurationMs(uri, opts.still);
      const clip: ClipModel = {
        id: uid('c'),
        uri,
        still: opts.still,
        sourceDurationMs: durationMs,
        inMs: 0,
        outMs: durationMs,
        speed: opts.still ? 1 : speedRef.current,
        volume: 1,
        muted: false,
        filterId: 'none',
        grade: null,
        effects: [],
        rotate: 0,
        flipH: false,
        flipV: false,
        kenBurns: opts.still ? { from: 1, to: 1.08 } : null,
        transitionOut: null,
      };
      updateStudioProject((p) => ({ ...p, clips: [...p.clips, clip] }));
      setSelectedId(clip.id);
    } catch {
      toast.show({ message: 'Could not read that clip', tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };

  const beginRecording = async () => {
    if (recording || busy || countdown !== null) return;
    if (!camPerm?.granted) {
      const res = await requestCamPerm();
      if (!res.granted) {
        toast.show({ message: 'Camera permission is needed to record', tone: 'danger' });
        return;
      }
    }
    const timerSec = TIMER_STEPS[timerIdx]!;
    if (timerSec > 0) {
      for (let n = timerSec; n > 0; n--) {
        setCountdown(n);
        await new Promise((r) => setTimeout(r, 1000));
      }
      setCountdown(null);
    }
    const cam = camRef.current;
    if (!cam) return;
    setRecording(true);
    recStartedRef.current = Date.now();
    const promise = cam.recordAsync() as Promise<{ uri?: string } | null>;
    recPromiseRef.current = promise;
    try {
      const res = await promise;
      if (res?.uri) await addClip(res.uri);
    } catch {
      toast.show({ message: 'Recording failed', tone: 'danger' });
    } finally {
      setRecording(false);
      recPromiseRef.current = null;
    }
  };

  const stopRecording = () => {
    void camRef.current?.stopRecording();
  };

  const pickFromGallery = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      toast.show({ message: 'Photo library access is needed to import clips', tone: 'danger' });
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.All,
      allowsMultipleSelection: true,
      orderedSelection: true,
      quality: 1,
    });
    if (res.canceled || !res.assets?.length) return;
    for (const a of res.assets) {
      await addClip(a.uri, { still: a.type === 'image' });
    }
    toast.show({
      message: `Added ${res.assets.length} ${res.assets.length === 1 ? 'clip' : 'clips'}`,
      icon: 'add-circle',
      tone: 'success',
    });
  };

  const removeClip = (id: string) => {
    updateStudioProject((p) => ({ ...p, clips: p.clips.filter((c) => c.id !== id) }));
    if (selectedId === id) setSelectedId(null);
  };

  const clips = project?.clips ?? [];
  const showPermission = camPerm?.granted === false;

  return (
    <Screen style={styles.screen}>
      {/* Camera */}
      <View style={styles.cameraBox}>
        {showPermission ? (
          <View style={styles.permissionCard}>
            <Ionicons name="camera-outline" size={44} color={colors.textSecondary} />
            <Text variant="titleSmall" style={styles.permTitle}>
              Camera access
            </Text>
            <Text variant="bodySmall" tone="secondary" align="center">
              Hallyu needs the camera to record your reaction clips. Import works either way.
            </Text>
            <Button label="Enable camera" icon="camera" onPress={() => void requestCamPerm()} style={styles.permBtn} />
            <Button label="Import from gallery" variant="ghost" size="sm" onPress={() => void pickFromGallery()} />
          </View>
        ) : (
          <>
            <CameraView ref={camRef} style={StyleSheet.absoluteFill} facing={facing} mode="video" flash={flash} />

            {/* Thirds grid */}
            {grid ? (
              <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                {[1, 2].map((i) => (
                  <View key={`h${i}`} style={[styles.gridLine, { top: `${(i * 100) / 3}%`, width: '100%', height: 1 }]} />
                ))}
                {[1, 2].map((i) => (
                  <View key={`v${i}`} style={[styles.gridLine, { left: `${(i * 100) / 3}%`, height: '100%', width: 1 }]} />
                ))}
              </View>
            ) : null}

            {/* Focus reticle */}
            <View pointerEvents="none" style={styles.reticle}>
              <View style={styles.reticleBox} />
            </View>

            {/* Countdown */}
            {countdown !== null ? (
              <View style={styles.countdownWrap} pointerEvents="none">
                <Text style={styles.countdownText}>{countdown}</Text>
              </View>
            ) : null}
          </>
        )}
      </View>

      {/* Top controls */}
      <View style={styles.topRow}>
        <Pressable onPress={() => router.back()} style={styles.circleBtn} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={22} color="#fff" />
        </Pressable>
        <View style={{ flex: 1 }} />
        <Pressable
          onPress={() => setFlash((f) => (f === 'off' ? 'on' : f === 'on' ? 'auto' : 'off'))}
          style={styles.circleBtn}
          accessibilityRole="button"
          accessibilityLabel={`Flash ${flash}`}
        >
          <Ionicons name={flash === 'off' ? 'flash-off' : 'flash'} size={20} color={flash === 'off' ? '#fff' : colors.accent} />
          {flash === 'auto' ? <Text style={styles.tinyBadge}>A</Text> : null}
        </Pressable>
        <Pressable onPress={() => setSettingsOpen(true)} style={styles.circleBtn} accessibilityRole="button" accessibilityLabel="Camera settings">
          <Ionicons name="settings-outline" size={20} color="#fff" />
        </Pressable>
      </View>

      {/* Right pill */}
      <View style={styles.rightPill}>
        <Pressable onPress={() => setFacing((f) => (f === 'back' ? 'front' : 'back'))} style={styles.pillItem} accessibilityLabel="Flip camera">
          <Ionicons name="camera-reverse-outline" size={22} color="#fff" />
        </Pressable>
        <Pressable onPress={() => setTimerIdx((i) => (i + 1) % TIMER_STEPS.length)} style={styles.pillItem} accessibilityLabel={`Timer ${TIMER_STEPS[timerIdx]} seconds`}>
          <Ionicons name="stopwatch-outline" size={22} color={TIMER_STEPS[timerIdx] ? colors.accent : '#fff'} />
          {TIMER_STEPS[timerIdx] ? <Text style={styles.pillLabel}>{TIMER_STEPS[timerIdx]}s</Text> : null}
        </Pressable>
        <Pressable
          onPress={() => {
            setSpeedIdx((i) => (i + 1) % SPEED_STEPS.length);
          }}
          style={styles.pillItem}
          accessibilityLabel={`Record speed ${SPEED_STEPS[speedIdx]}×`}
        >
          <Text style={styles.pillSpeed}>{SPEED_STEPS[speedIdx]}×</Text>
        </Pressable>
        <Pressable onPress={() => setGrid((g) => !g)} style={styles.pillItem} accessibilityLabel="Toggle grid">
          <Ionicons name="grid-outline" size={22} color={grid ? colors.accent : '#fff'} />
        </Pressable>
      </View>

      {/* Clip tray */}
      {clips.length ? (
        <View style={styles.tray}>
          <Pressable onPress={() => router.push('/studio/edit')} style={styles.nextPill} accessibilityRole="button" accessibilityLabel="Next: edit the cut">
            <Text variant="label" tone="onAccent">
              Next
            </Text>
            <Ionicons name="arrow-forward" size={14} color={colors.onAccent} />
          </Pressable>
          {clips.map((c, i) => (
            <TrayTile
              key={c.id}
              uri={c.uri}
              index={i}
              selected={selectedId === c.id}
              onSelect={() => setSelectedId(selectedId === c.id ? null : c.id)}
              onRemove={() => removeClip(c.id)}
            />
          ))}
          {busy ? (
            <View style={styles.busyPill}>
              <ActivityIndicator size="small" color={colors.accent} />
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Bottom controls: Import · record ring · Sound */}
      <View style={styles.bottomBar}>
        <Pressable onPress={() => void pickFromGallery()} style={styles.sideAction} accessibilityRole="button" accessibilityLabel="Import from gallery">
          <View style={styles.sideCircle}>
            <Ionicons name="images-outline" size={24} color="#fff" />
          </View>
          <Text variant="caption" tone="secondary">
            Import
          </Text>
        </Pressable>

        <Pressable
          onPress={recording ? stopRecording : () => void beginRecording()}
          style={[styles.recordRing, recording && styles.recordRingActive]}
          accessibilityRole="button"
          accessibilityLabel={recording ? 'Stop recording' : 'Start recording'}
        >
          {recording ? <View style={styles.recordStop} /> : <View style={styles.recordDot} />}
        </Pressable>
        {recording ? (
          <View style={styles.elapsedPill}>
            <Text variant="caption" tone="onMedia" numeric style={styles.elapsedText}>
              {String(Math.floor(elapsed / 60)).padStart(2, '0')}:{String(elapsed % 60).padStart(2, '0')}
            </Text>
          </View>
        ) : null}

        <Pressable onPress={() => setSoundOpen(true)} style={styles.sideAction} accessibilityRole="button" accessibilityLabel="Add sound">
          <View style={styles.sideCircle}>
            <Ionicons name="musical-notes-outline" size={24} color="#fff" />
          </View>
          <Text variant="caption" tone="secondary">
            Sound
          </Text>
        </Pressable>
      </View>

      {/* Settings sheet */}
      <Sheet visible={settingsOpen} onClose={() => setSettingsOpen(false)} title="Camera settings">
        <Text variant="label" style={styles.settingLabel}>
          Flash
        </Text>
        <View style={styles.chipRow}>
          {(['off', 'on', 'auto'] as const).map((f) => (
            <Chip key={f} label={f[0]!.toUpperCase() + f.slice(1)} selected={flash === f} onPress={() => setFlash(f)} />
          ))}
        </View>
        <Text variant="label" style={styles.settingLabel}>
          Grid lines
        </Text>
        <View style={styles.chipRow}>
          <Chip label="On" selected={grid} onPress={() => setGrid(true)} />
          <Chip label="Off" selected={!grid} onPress={() => setGrid(false)} />
        </View>
        <Text variant="caption" tone="tertiary" style={styles.settingHint}>
          Recordings are never length-capped — only your 100 MB storage ceiling and monthly budget apply.
        </Text>
      </Sheet>

      {/* Sound sheet (pre-edit soundtrack) */}
      <AudioSheet visible={soundOpen} onClose={() => setSoundOpen(false)} project={project ?? emptyProject()} update={(fn) => updateStudioProject(fn)} currentMs={0} />
    </Screen>
  );
}

function TrayTile({
  uri,
  index,
  selected,
  onSelect,
  onRemove,
}: {
  uri: string;
  index: number;
  selected: boolean;
  onSelect: () => void;
  onRemove: () => void;
}) {
  const [thumb, setThumb] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    clipThumb(uri, 400).then((v) => {
      if (alive) setThumb(v);
    });
    return () => {
      alive = false;
    };
  }, [uri]);
  return (
    <Pressable onPress={onSelect} style={[styles.trayTile, selected && styles.trayTileSelected]} accessibilityLabel={`Clip ${index + 1}`}>
      {thumb ? <Image source={{ uri: thumb }} style={StyleSheet.absoluteFill} contentFit="cover" /> : <View style={styles.trayFallback} />}
      <View style={styles.trayIndex}>
        <Text variant="caption" tone="onMedia" style={styles.trayIndexText}>
          {index + 1}
        </Text>
      </View>
      {selected ? (
        <Pressable onPress={onRemove} style={styles.trayRemove} hitSlop={8} accessibilityLabel="Remove clip">
          <Ionicons name="close" size={12} color="#fff" />
        </Pressable>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: '#000' },
  cameraBox: { flex: 1, margin: space.x3, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: '#000', justifyContent: 'center' },
  gridLine: { position: 'absolute', backgroundColor: 'rgba(255,255,255,0.28)' },
  reticle: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  reticleBox: {
    width: 58,
    height: 58,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.85)',
    borderRadius: 8,
  },
  countdownWrap: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  countdownText: { color: '#fff', fontSize: 88, fontWeight: '800', textShadowColor: 'rgba(0,0,0,0.5)', textShadowRadius: 12 },
  permissionCard: {
    alignItems: 'center',
    gap: space.x3,
    paddingHorizontal: space.x6,
    paddingVertical: space.x6,
    backgroundColor: colors.surface1,
    margin: space.x4,
    borderRadius: radius.md,
  },
  permTitle: { textAlign: 'center' },
  permBtn: { marginTop: space.x2 },
  topRow: {
    position: 'absolute',
    top: space.x4,
    left: space.x5,
    right: space.x5,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x3,
    zIndex: 10,
  },
  circleBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(20,20,24,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tinyBadge: { position: 'absolute', bottom: 3, right: 6, color: colors.accent, fontSize: 9, fontWeight: '800' },
  rightPill: {
    position: 'absolute',
    right: space.x5,
    top: '26%',
    backgroundColor: 'rgba(20,20,24,0.55)',
    borderRadius: radius.full,
    paddingVertical: space.x3,
    gap: space.x3,
    alignItems: 'center',
    zIndex: 10,
  },
  pillItem: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.x3, paddingVertical: space.x1, gap: 2 },
  pillLabel: { color: colors.accent, fontSize: 9, fontWeight: '800' },
  pillSpeed: { color: '#fff', fontSize: 14, fontWeight: '800' },
  tray: {
    flexDirection: 'row',
    gap: space.x2,
    paddingHorizontal: space.x4,
    paddingVertical: space.x3,
    alignItems: 'center',
    flexWrap: 'wrap',
  },
  nextPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.accent,
    borderRadius: radius.full,
    paddingHorizontal: space.x4,
    paddingVertical: space.x2,
    marginRight: space.x1,
  },
  trayTile: {
    width: 54,
    height: 74,
    borderRadius: radius.sm,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'transparent',
    backgroundColor: colors.surface2,
  },
  trayTileSelected: { borderColor: colors.accent },
  trayFallback: { flex: 1, backgroundColor: colors.surface2 },
  trayIndex: { position: 'absolute', left: 3, top: 3, backgroundColor: 'rgba(10,10,12,0.7)', borderRadius: 4, paddingHorizontal: 4 },
  trayIndexText: { color: '#fff', fontSize: 9 },
  trayRemove: {
    position: 'absolute',
    top: 3,
    right: 3,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  busyPill: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(10,10,12,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: space.x6,
    paddingBottom: space.x4,
    paddingTop: space.x2,
  },
  sideAction: { alignItems: 'center', gap: 5, width: 76 },
  sideCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: 'rgba(30,30,36,0.9)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  recordRing: {
    width: 82,
    height: 82,
    borderRadius: 41,
    borderWidth: 5,
    borderColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  recordRingActive: { borderColor: colors.accent },
  recordDot: { width: 62, height: 62, borderRadius: 31, backgroundColor: colors.accent },
  recordStop: { width: 30, height: 30, borderRadius: 7, backgroundColor: colors.accent },
  elapsedPill: {
    position: 'absolute',
    top: -14,
    alignSelf: 'center',
    left: '50%',
    marginLeft: -30,
    backgroundColor: colors.accent,
    borderRadius: radius.full,
    paddingHorizontal: space.x2,
    paddingVertical: 2,
    width: 60,
    alignItems: 'center',
  },
  elapsedText: { color: '#fff', fontSize: 11, fontWeight: '800' },
  settingLabel: { marginTop: space.x3, marginBottom: space.x2 },
  chipRow: { flexDirection: 'row', gap: space.x2, flexWrap: 'wrap' },
  settingHint: { marginTop: space.x4, textAlign: 'center' },
});

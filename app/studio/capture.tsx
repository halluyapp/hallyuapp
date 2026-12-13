import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { colors, radius, space } from '../../constants/theme';
import { Button } from '../../components/ui/Button';
import { Chip } from '../../components/ui/Chip';
import { Screen } from '../../components/ui/Screen';
import { Text } from '../../components/ui/Text';
import { useToast } from '../../components/ui/Toast';
import { TopBar } from '../../components/ui/TopBar';
import { probeDurationMs, STILL_DURATION_MS } from '../../lib/studio/probe';
import { emptyProject, uid, type ClipModel } from '../../lib/studio/project';
import { getStudioProject, startStudioProject, updateStudioProject, useStudioProject } from '../../lib/studio/session';

/**
 * Capture: camera recording and gallery import both feed the same cut. Clips are
 * probed for real duration on entry — there is deliberately no seconds ceiling here,
 * only what the device and the 100 MB budget can carry.
 */
export default function StudioCapture() {
  const router = useRouter();
  const params = useLocalSearchParams<{ mode?: string }>();
  const toast = useToast();
  const project = useStudioProject();
  const [camPerm, requestCamPerm] = useCameraPermissions();
  const [mode, setMode] = useState<'camera' | 'gallery'>(params.mode === 'gallery' ? 'gallery' : 'camera');
  const [facing, setFacing] = useState<'back' | 'front'>('back');
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const camRef = useRef<CameraView>(null);
  const recPromiseRef = useRef<Promise<{ uri?: string } | null> | null>(null);

  useEffect(() => {
    if (!getStudioProject()) startStudioProject(emptyProject());
  }, []);

  const ensureProject = () => {
    if (!getStudioProject()) startStudioProject(emptyProject());
    return getStudioProject()!;
  };

  const addClip = async (uri: string, opts: { still?: boolean; width?: number | null; height?: number | null } = {}) => {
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
        speed: 1,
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
    } catch {
      toast.show({ message: 'Could not read that clip', tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };

  const startRecording = async () => {
    if (recording || busy) return;
    if (!camPerm?.granted) {
      const res = await requestCamPerm();
      if (!res.granted) {
        toast.show({ message: 'Camera permission is needed to record', tone: 'danger' });
        return;
      }
    }
    const cam = camRef.current;
    if (!cam) return;
    setRecording(true);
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
      const isImage = a.type === 'image';
      await addClip(a.uri, { still: isImage, width: a.width, height: a.height });
    }
    toast.show({
      message: `Added ${res.assets.length} ${res.assets.length === 1 ? 'clip' : 'clips'}`,
      icon: 'add-circle',
      tone: 'success',
    });
  };

  const removeClip = (id: string) =>
    updateStudioProject((p) => ({
      ...p,
      clips: p.clips.filter((c) => c.id !== id),
    }));

  const clips = project?.clips ?? [];

  return (
    <Screen>
      <TopBar
        mode="stack"
        title="Add clips"
        subtitle={clips.length ? `${clips.length} in this cut` : 'Camera or gallery — your call'}
        onBack={() => router.back()}
        right={<Chip label="Next" tone="accent" size="sm" onPress={() => router.push('/studio/edit')} accessibilityLabel="Next: open the editor" />}
      />

      <View style={styles.stage}>
        {mode === 'camera' ? (
          camPerm?.granted === false ? (
            <View style={styles.permissionCard}>
              <Ionicons name="camera-outline" size={44} color={colors.textSecondary} />
              <Text variant="titleSmall" style={styles.permTitle}>
                Camera access
              </Text>
              <Text variant="bodySmall" tone="secondary" align="center">
                Hallyu needs the camera to record your reaction clips. Gallery import works either way.
              </Text>
              <Button label="Enable camera" icon="camera" onPress={() => void requestCamPerm()} style={styles.permBtn} />
            </View>
          ) : (
            <>
              <CameraView ref={camRef} style={StyleSheet.absoluteFill} facing={facing} mode="video" />
              <View style={styles.cameraChrome} pointerEvents="box-none">
                <View style={styles.cameraTopRow}>
                  <Chip
                    label={facing === 'back' ? 'Rear' : 'Front'}
                    icon="camera-reverse-outline"
                    tone="default"
                    onPress={() => setFacing((f) => (f === 'back' ? 'front' : 'back'))}
                    accessibilityLabel="Flip camera"
                  />
                  <Chip label="No length limit" tone="warm" accessibilityLabel="Recordings are not capped" />
                </View>
                <Pressable
                  onPress={recording ? stopRecording : () => void startRecording()}
                  style={[styles.recordBtn, recording && styles.recordBtnActive]}
                  accessibilityRole="button"
                  accessibilityLabel={recording ? 'Stop recording' : 'Start recording'}
                >
                  <View style={[styles.recordInner, recording && styles.recordInnerSquare]} />
                </Pressable>
                {recording ? <Text variant="label" tone="onMedia" style={styles.recHint}>Recording… tap to stop</Text> : null}
              </View>
            </>
          )
        ) : (
          <View style={styles.galleryCard}>
            <Ionicons name="images-outline" size={44} color={colors.textSecondary} />
            <Text variant="titleSmall" style={styles.permTitle}>
              Import from your gallery
            </Text>
            <Text variant="bodySmall" tone="secondary" align="center">
              Videos and photos — photos become Ken Burns slides. Multiple selection is on.
            </Text>
            <Button label="Choose clips" icon="images" onPress={() => void pickFromGallery()} style={styles.permBtn} />
            <Button label="Use the camera instead" variant="ghost" size="sm" onPress={() => setMode('camera')} />
          </View>
        )}
        {busy ? (
          <View style={styles.busyPill}>
            <ActivityIndicator size="small" color={colors.accent} />
            <Text variant="caption">Reading clip…</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.modeRow}>
        <Chip label="Camera" icon="camera-outline" selected={mode === 'camera'} onPress={() => setMode('camera')} />
        <Chip label="Gallery" icon="images-outline" selected={mode === 'gallery'} onPress={() => setMode('gallery')} />
        <View style={{ flex: 1 }} />
        <Button label="Next" iconRight="arrow-forward" size="sm" disabled={!clips.length} onPress={() => router.push('/studio/edit')} />
      </View>

      <View style={styles.tray}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.trayRow}>
          {clips.map((c, i) => (
            <Pressable
              key={c.id}
              onLongPress={() => removeClip(c.id)}
              style={styles.trayTile}
              accessibilityLabel={`Clip ${i + 1}${c.still ? ', photo' : ''} — hold to remove`}
              accessibilityRole="button"
            >
              {c.still ? (
                <Image source={{ uri: c.uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
              ) : (
                <View style={styles.trayVideo}>
                  <Ionicons name="film-outline" size={22} color={colors.textTertiary} />
                </View>
              )}
              <View style={styles.trayBadge}>
                <Text variant="caption" tone="onMedia" style={styles.trayIndex}>
                  {i + 1}
                </Text>
              </View>
            </Pressable>
          ))}
          {!clips.length ? (
            <Text variant="caption" tone="secondary" style={styles.trayEmpty}>
              Your clips land here. Hold a tile to remove it.
            </Text>
          ) : null}
        </ScrollView>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  stage: {
    flex: 1,
    margin: space.x4,
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: '#000',
    justifyContent: 'center',
  },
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
  cameraChrome: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'space-between',
    padding: space.x4,
  },
  cameraTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  recordBtn: {
    alignSelf: 'center',
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 4,
    borderColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.25)',
  },
  recordBtnActive: { borderColor: colors.accent },
  recordInner: { width: 58, height: 58, borderRadius: 29, backgroundColor: colors.accent },
  recordInnerSquare: { width: 30, height: 30, borderRadius: 6, backgroundColor: '#fff' },
  recHint: { alignSelf: 'center', marginBottom: space.x2, textShadowColor: 'rgba(0,0,0,0.6)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4 },
  galleryCard: {
    alignItems: 'center',
    gap: space.x3,
    paddingHorizontal: space.x6,
    paddingVertical: space.x6,
    backgroundColor: colors.surface1,
    margin: space.x4,
    borderRadius: radius.md,
  },
  busyPill: {
    position: 'absolute',
    top: space.x3,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    backgroundColor: 'rgba(10,10,12,0.78)',
    paddingHorizontal: space.x3,
    paddingVertical: space.x2,
    borderRadius: radius.full,
  },
  modeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    paddingHorizontal: space.x4,
    paddingBottom: space.x2,
  },
  tray: { paddingBottom: space.x4, minHeight: 96 },
  trayRow: { gap: space.x2, paddingHorizontal: space.x4, alignItems: 'center' },
  trayTile: {
    width: 58,
    height: 84,
    borderRadius: radius.sm,
    overflow: 'hidden',
    backgroundColor: colors.surface2,
    borderWidth: 1.5,
    borderColor: colors.borderSubtle,
  },
  trayVideo: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  trayBadge: {
    position: 'absolute',
    left: 4,
    top: 4,
    backgroundColor: 'rgba(10,10,12,0.7)',
    borderRadius: radius.xs,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  trayIndex: { color: '#fff', fontSize: 10 },
  trayEmpty: { paddingHorizontal: space.x2 },
});

import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, space } from '../../constants/theme';
import {
  cancelVoiceNote,
  playVoiceAudio,
  startVoiceNote,
  stopVoiceNote,
  stopVoicePlayback,
  voiceApi,
  type VoiceTurnHistoryItem,
} from '../../lib/api/voice';
import { haptic } from '../../lib/hooks';
import type { DirectMessage } from '../../lib/model';
import { Snowfall } from '../seasonal/Snowfall';
import { Text } from '../ui/Text';
import { VoiceOrb, type OrbMode } from './VoiceOrb';

type Phase = 'starting' | 'listening' | 'sending' | 'thinking' | 'speaking' | 'paused';
type Caption = { who: 'you' | 'nari' | 'system'; text: string } | null;

/** Speech level (0…1) that counts as talking, and how long a pause ends your turn. */
const SPEECH_LEVEL = 0.18;
const END_OF_TURN_MS = 1300;
const MAX_TURN_MS = 45_000;
const REPLY_TIMEOUT_MS = 90_000;

function plainText(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_`#>|~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatCallDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const STATUS: Record<Phase, { title: string; hint: string }> = {
  starting: { title: 'Connecting', hint: 'Getting your microphone ready' },
  listening: { title: 'Listening', hint: "Start talking. Pause when you're done, or tap the orb" },
  sending: { title: 'Got it', hint: 'Sending to Nari' },
  thinking: { title: 'Thinking', hint: 'Nari is working on a reply' },
  speaking: { title: 'Nari is speaking', hint: 'Tap the orb to interrupt' },
  paused: { title: 'Paused', hint: 'Tap the microphone to keep talking' },
};

/**
 * Full-screen audio-only live voice call with Nari. Hands-free loop:
 * listen -> you pause -> audio goes to Nari through `operator-voice` with rolling session history ->
 * her reply is spoken back -> listen again.
 */
export function NariVoiceCall({
  visible,
  onClose,
  latestNari,
  onTurnSent,
}: {
  visible: boolean;
  onClose: () => void;
  latestNari: DirectMessage | null;
  onTurnSent: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [phase, setPhaseState] = useState<Phase>('starting');
  const [level, setLevel] = useState(0);
  const [caption, setCaption] = useState<Caption>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const phaseRef = useRef<Phase>('starting');
  const activeRef = useRef(false);
  const speechRef = useRef({ started: false, lastLoud: 0, startedAt: 0 });
  const awaitingFromRef = useRef<string | null | undefined>(undefined);
  const latestRef = useRef<DirectMessage | null>(latestNari);
  const historyRef = useRef<VoiceTurnHistoryItem[]>([]);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  latestRef.current = latestNari;

  const setPhase = useCallback((p: Phase) => {
    phaseRef.current = p;
    setPhaseState(p);
  }, []);

  const later = (fn: () => void, ms: number) => {
    timers.current.push(setTimeout(fn, ms));
  };
  const clearTimers = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };

  const finishTurnRef = useRef<() => void>(() => {});

  const startListening = useCallback(async () => {
    if (!activeRef.current) return;
    speechRef.current = { started: false, lastLoud: 0, startedAt: Date.now() };
    setLevel(0);
    setPhase('listening');
    try {
      await startVoiceNote({
        onLevel: (l) => {
          if (phaseRef.current !== 'listening') return;
          setLevel(l);
          const now = Date.now();
          const s = speechRef.current;
          if (l >= SPEECH_LEVEL) {
            s.started = true;
            s.lastLoud = now;
          }
          if ((s.started && now - s.lastLoud > END_OF_TURN_MS) || now - s.startedAt > MAX_TURN_MS) {
            finishTurnRef.current();
          }
        },
      });
    } catch (err) {
      setPhase('paused');
      setCaption({ who: 'system', text: err instanceof Error ? err.message : 'Microphone unavailable.' });
    }
  }, [setPhase]);

  const speakTextOrAudio = useCallback(
    async (text: string, preloadedAudio?: { base64?: string | null; mimeType?: string | null; synthesized?: boolean }) => {
      setPhase('speaking');
      setCaption({ who: 'nari', text });
      const spoken = plainText(text).slice(0, 1500);
      const resumeAfterReading = () =>
        later(() => {
          if (phaseRef.current === 'speaking') void startListening();
        }, Math.min(8000, 1500 + spoken.split(' ').length * 220));
      try {
        if (preloadedAudio?.synthesized && preloadedAudio.base64) {
          await playVoiceAudio(preloadedAudio.base64, preloadedAudio.mimeType || 'audio/wav', () => {
            if (phaseRef.current === 'speaking') void startListening();
          });
          return;
        }
        const res = await voiceApi.synthesize(spoken);
        if (!activeRef.current || phaseRef.current !== 'speaking') return;
        if (res.tts_synthesized && res.audio_base64) {
          await playVoiceAudio(res.audio_base64, res.audio_mime_type || 'audio/wav', () => {
            if (phaseRef.current === 'speaking') void startListening();
          });
        } else {
          resumeAfterReading();
        }
      } catch {
        resumeAfterReading();
      }
    },
    [setPhase, startListening],
  );

  const finishTurn = useCallback(async () => {
    if (phaseRef.current !== 'listening') return;
    setPhase('sending');
    setLevel(0);
    haptic.light();
    try {
      const clip = await stopVoiceNote();
      if (!activeRef.current) return;
      if (clip.durationMs < 500) {
        void startListening();
        return;
      }
      awaitingFromRef.current = latestRef.current?.id ?? null;
      setPhase('thinking');
      const res = await voiceApi.turn({
        audioBase64: clip.audioBase64,
        mimeType: clip.mimeType,
        history: historyRef.current.slice(-12),
      });
      if (!activeRef.current) return;
      if (res.ok === false && res.error) throw new Error(res.error);
      const userTranscript = res.transcript?.trim();
      if (userTranscript) {
        setCaption({ who: 'you', text: userTranscript });
        historyRef.current = [...historyRef.current, { role: 'user' as const, content: userTranscript }].slice(-12);
      }

      if (typeof res.reply === 'string' && res.reply.trim()) {
        const cleanReply = res.reply.trim();
        historyRef.current = [...historyRef.current, { role: 'assistant' as const, content: cleanReply }].slice(-12);
        awaitingFromRef.current = undefined;
        clearTimers();
        onTurnSent();
        await speakTextOrAudio(cleanReply, {
          synthesized: Boolean(res.tts_synthesized),
          base64: res.audio_base64 ?? null,
          mimeType: res.audio_mime_type ?? null,
        });
        return;
      }

      onTurnSent();
      later(() => {
        if (phaseRef.current === 'thinking' && activeRef.current) {
          awaitingFromRef.current = undefined;
          setCaption({ who: 'system', text: 'Nari is taking longer than usual. Her reply will show up in the chat.' });
          void startListening();
        }
      }, REPLY_TIMEOUT_MS);
    } catch (err) {
      awaitingFromRef.current = undefined;
      if (!activeRef.current) return;
      setPhase('paused');
      setCaption({ who: 'system', text: err instanceof Error ? err.message : 'That turn could not be sent.' });
    }
  }, [onTurnSent, setPhase, speakTextOrAudio, startListening]);

  finishTurnRef.current = () => void finishTurn();

  const speak = useCallback(
    async (text: string) => speakTextOrAudio(text),
    [speakTextOrAudio],
  );

  // Nari's reply lands in the thread -> speak it.
  useEffect(() => {
    if (phaseRef.current !== 'thinking' || awaitingFromRef.current === undefined || !latestNari) return;
    if (latestNari.id === awaitingFromRef.current) return;
    awaitingFromRef.current = undefined;
    clearTimers();
    historyRef.current = [...historyRef.current, { role: 'assistant' as const, content: latestNari.body }].slice(-12);
    void speak(latestNari.body);
  }, [latestNari, speak]);

  // Call duration timer while modal is open.
  useEffect(() => {
    if (!visible) return;
    setElapsedSeconds(0);
    const interval = setInterval(() => setElapsedSeconds((s) => s + 1), 1000);
    return () => clearInterval(interval);
  }, [visible]);

  // Open / close the call.
  useEffect(() => {
    if (!visible) return;
    activeRef.current = true;
    historyRef.current = [];
    setCaption(null);
    setPhase('starting');
    void startListening();
    return () => {
      activeRef.current = false;
      clearTimers();
      awaitingFromRef.current = undefined;
      void cancelVoiceNote();
      void stopVoicePlayback();
    };
  }, [visible, setPhase, startListening]);

  const onOrbPress = async () => {
    const p = phaseRef.current;
    if (p === 'listening') {
      speechRef.current.started = true;
      void finishTurn();
    } else if (p === 'speaking') {
      haptic.light();
      await stopVoicePlayback();
      void startListening();
    } else if (p === 'paused') {
      void startListening();
    }
  };

  const toggleMic = async () => {
    haptic.select();
    const p = phaseRef.current;
    if (p === 'paused') {
      setCaption(null);
      void startListening();
      return;
    }
    if (p === 'listening') await cancelVoiceNote();
    if (p === 'speaking') await stopVoicePlayback();
    if (p === 'listening' || p === 'speaking') setPhase('paused');
  };

  const orbMode: OrbMode =
    phase === 'listening' ? 'listening' : phase === 'speaking' ? 'speaking' : phase === 'paused' ? 'paused' : phase === 'starting' ? 'idle' : 'thinking';
  const status = STATUS[phase];

  return (
    <Modal visible={visible} animationType="fade" onRequestClose={onClose} statusBarTranslucent presentationStyle="fullScreen">
      <View style={styles.root}>
        <Snowfall intensity="light" />

        <View style={[styles.top, { paddingTop: insets.top + space.x3 }]}>
          <View style={styles.pill}>
            <View style={[styles.liveDot, { backgroundColor: phase === 'paused' ? colors.textTertiary : colors.live }]} />
            <Text variant="label">Nari · Voice Call</Text>
          </View>
          <View style={styles.pill}>
            <Text variant="caption" tone="secondary" numeric>
              {formatCallDuration(elapsedSeconds)}
            </Text>
          </View>
        </View>

        <View style={styles.center}>
          <Pressable onPress={() => void onOrbPress()} accessibilityRole="button" accessibilityLabel={`${status.title}. ${status.hint}`}>
            <VoiceOrb size={200} mode={orbMode} level={level} />
          </Pressable>
          <Text variant="titleLarge" align="center" style={{ marginTop: space.x2 }}>
            {status.title}
          </Text>
          <Text variant="bodySmall" tone="secondary" align="center" style={{ marginTop: 4, paddingHorizontal: space.x6 }}>
            {status.hint}
          </Text>
        </View>

        <View style={styles.captionWrap}>
          {caption ? (
            <View style={styles.caption}>
              <Text variant="caption" tone={caption.who === 'system' ? 'warm' : 'tertiary'}>
                {caption.who === 'you' ? 'You' : caption.who === 'nari' ? 'Nari' : 'Note'}
              </Text>
              <Text variant="body" numberOfLines={4}>
                {caption.who === 'nari' ? plainText(caption.text) : caption.text}
              </Text>
            </View>
          ) : null}
        </View>

        <View style={[styles.controls, { paddingBottom: insets.bottom + space.x6 }]}>
          <Pressable
            onPress={() => void toggleMic()}
            style={[styles.ctrl, phase === 'paused' && { backgroundColor: colors.textPrimary }]}
            accessibilityRole="button"
            accessibilityLabel={phase === 'paused' ? 'Unmute and keep talking' : 'Mute'}
          >
            <Ionicons
              name={phase === 'paused' ? 'mic-off' : 'mic-outline'}
              size={26}
              color={phase === 'paused' ? colors.canvas : colors.textPrimary}
            />
          </Pressable>
          <Pressable
            onPress={() => {
              haptic.medium();
              onClose();
            }}
            style={[styles.ctrl, { backgroundColor: colors.dangerFill }]}
            accessibilityRole="button"
            accessibilityLabel="End voice call"
          >
            <Ionicons name="close" size={30} color="#FFFFFF" />
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.x4 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    paddingHorizontal: space.x3,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  liveDot: { width: 8, height: 8, borderRadius: 4 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  captionWrap: { paddingHorizontal: space.x5, minHeight: 96, justifyContent: 'flex-end' },
  caption: {
    gap: 4,
    padding: space.x4,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.06)',
    ...(Platform.OS === 'web' ? ({ backdropFilter: 'blur(12px)' } as object) : null),
  },
  controls: { flexDirection: 'row', justifyContent: 'center', gap: space.x6, paddingTop: space.x5 },
  ctrl: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.12)' },
});

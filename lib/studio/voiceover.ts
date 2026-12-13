import { Audio } from 'expo-av';
import { Platform } from 'react-native';

/**
 * Voiceover capture for the studio. Web records from the microphone with MediaRecorder;
 * native uses expo-av. Returns a playable URI plus its length — no duration cap beyond
 * what the platform itself allows.
 */

export interface VoiceTake {
  uri: string;
  durationMs: number;
}

export interface VoiceoverRecorder {
  stop: () => Promise<VoiceTake | null>;
  cancel: () => void;
}

export async function startVoiceover(): Promise<VoiceoverRecorder> {
  if (Platform.OS === 'web') {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((m) => {
      try {
        return MediaRecorder.isTypeSupported(m);
      } catch {
        return false;
      }
    });
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    const chunks: BlobPart[] = [];
    const startedAt = performance.now();
    rec.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    rec.start();
    return {
      stop: () =>
        new Promise((resolve) => {
          rec.onstop = () => {
            stream.getTracks().forEach((t) => t.stop());
            if (!chunks.length) return resolve(null);
            const blob = new Blob(chunks, { type: mime ?? 'audio/webm' });
            resolve({ uri: URL.createObjectURL(blob), durationMs: Math.round(performance.now() - startedAt) });
          };
          rec.stop();
        }),
      cancel: () => {
        try {
          rec.stop();
        } catch {
          /* already stopped */
        }
        stream.getTracks().forEach((t) => t.stop());
      },
    };
  }

  await Audio.requestPermissionsAsync();
  await Audio.setAudioModeAsync({ allowsRecordingIOS: true, playsInSilentModeIOS: true });
  const { recording } = await Audio.Recording.createAsync(Audio.RecordingOptionsPresets.HIGH_QUALITY);
  return {
    stop: async () => {
      try {
        await recording.stopAndUnloadAsync();
        await Audio.setAudioModeAsync({ allowsRecordingIOS: false });
        const uri = recording.getURI();
        const status = await recording.getStatusAsync();
        if (!uri) return null;
        return { uri, durationMs: status.durationMillis ?? 1000 };
      } catch {
        return null;
      }
    },
    cancel: () => {
      void recording.stopAndUnloadAsync().catch(() => undefined);
    },
  };
}

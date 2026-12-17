import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { colors, radius, space } from '../../constants/theme';
import { GatewayError, NARI_DEFAULT_MODEL, NARI_MODELS } from '../../lib/api/aiGateway';
import { useSeasonal } from '../../lib/seasonal';
import {
  applyNariProposal,
  planNariCut,
  type NariEditProposal,
  type NariTurnMessage,
} from '../../lib/studio/nariCut';
import { formatDuration, type StudioProject } from '../../lib/studio/project';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { Sheet } from '../ui/Sheet';
import { Text } from '../ui/Text';
import { TextField } from '../ui/TextField';

interface Props {
  visible: boolean;
  onClose: () => void;
  project: StudioProject;
  update?: (fn: (draft: StudioProject) => StudioProject) => void;
  selectedClipId?: string | null;
  currentMs?: number;
  onGenerated: (next: StudioProject) => void;
}

const QUICK_PROMPTS = [
  'Punchy fan reaction cut',
  'Warm K-Drama romance dissolve',
  'Sync pace with fewer effects',
  'Neon dance stage hype',
];

const FOLLOWUP_CHIPS = [
  'Use fewer effects',
  'Shorter tighter trim',
  'Warm nostalgic color look',
];

/**
 * Genuine Multimodal Nari Cut Co-Editor:
 * - Explicit footage inspection consent toggle (real sampled JPEG frames + beat peaks)
 * - Honest multimodal vs metadata_only reporting
 * - Proposal review screen with individual per-clip / per-overlay approval toggles
 * - Explicit opt-in Autopilot toggle + Cancel button + Nari Action Log
 */
const EDITING_MODELS = NARI_MODELS.filter((m) => !m.id.includes('transcribe'));

export function NariCutSheet({ visible, onClose, project, onGenerated }: Props) {
  useSeasonal();
  const router = useRouter();
  const [prompt, setPrompt] = useState('');
  const [selectedModel, setSelectedModel] = useState(NARI_DEFAULT_MODEL);
  const [inspectFootage, setInspectFootage] = useState(true);
  const [autopilot, setAutopilot] = useState(false);
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState('Sampling frames…');
  const [error, setError] = useState<string | null>(null);
  const [authNeeded, setAuthNeeded] = useState(false);
  const [proposal, setProposal] = useState<NariEditProposal | null>(null);
  const [beatMarkersMs, setBeatMarkersMs] = useState<number[]>([]);
  const [approvedClips, setApprovedClips] = useState<Set<string>>(new Set());
  const [approvedFx, setApprovedFx] = useState<Set<number>>(new Set());
  const [approvedOverlays, setApprovedOverlays] = useState<Set<number>>(new Set());
  const [applyRatio, setApplyRatio] = useState(true);
  const [applyBeatSync, setApplyBeatSync] = useState(false);
  const [turns, setTurns] = useState<NariTurnMessage[]>([]);

  const abortRef = useRef<AbortController | null>(null);

  const cancel = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setBusy(false);
    setStage('Cancelled');
  };

  const runPlan = async (customPrompt?: string) => {
    const pText = (customPrompt ?? prompt).trim();
    if (!pText || busy) return;
    setBusy(true);
    setError(null);
    setAuthNeeded(false);
    setStage(inspectFootage ? 'Sampling frames from your clips…' : 'Reading timeline metadata…');
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    try {
      const { proposal: plan, evidence } = await planNariCut({
        prompt: pText,
        base: project,
        inspectFootage,
        model: selectedModel,
        history: turns,
        signal: ctrl.signal,
        onStage: (s) => setStage(s),
      });

      const nextClips = new Set(plan.clipDecisions.map((c) => c.clipId));
      const nextFx = new Set(plan.timelineEffects.map((_, idx) => idx));
      const nextOverlays = new Set(plan.overlayDecisions.map((_, idx) => idx));
      setTurns((prev) => [
        ...prev.slice(-4),
        { role: 'user', content: pText },
        { role: 'assistant', content: plan.creativeDirection },
      ]);

      if (autopilot) {
        const next = applyNariProposal(
          project,
          plan,
          {
            clips: nextClips,
            timelineEffects: nextFx,
            overlays: nextOverlays,
            applyRatio: true,
            applyBeatSync: plan.audioPlan.syncToBeats,
            beatMarkersMs: evidence.beatMarkersMs,
          },
          'autopilot',
          pText,
        );
        onGenerated(next);
        setProposal(null);
        onClose();
        return;
      }

      setProposal(plan);
      setBeatMarkersMs(evidence.beatMarkersMs);
      setApprovedClips(nextClips);
      setApprovedFx(nextFx);
      setApprovedOverlays(nextOverlays);
      setApplyRatio(true);
      setApplyBeatSync(plan.audioPlan.syncToBeats);
    } catch (e) {
      if ((e as { name?: string })?.name === 'AbortError' || String(e).includes('Cancelled')) {
        setError('Nari request cancelled.');
      } else {
        const msg = e instanceof Error ? e.message : 'Nari could not build an edit plan.';
        const needsAuth =
          (e instanceof GatewayError && (e.status === 401 || e.status === 403)) ||
          /sign in|authorization required|authenticated profile/i.test(msg);
        setAuthNeeded(needsAuth);
        setError(msg);
      }
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  };

  const applySelected = () => {
    if (!proposal) return;
    const next = applyNariProposal(
      project,
      proposal,
      {
        clips: approvedClips,
        timelineEffects: approvedFx,
        overlays: approvedOverlays,
        applyRatio,
        applyBeatSync,
        beatMarkersMs,
      },
      'review',
      prompt || proposal.title,
    );
    onGenerated(next);
    setProposal(null);
    setPrompt('');
    onClose();
  };

  const toggleClipApproval = (clipId: string) => {
    setApprovedClips((prev) => {
      const next = new Set(prev);
      if (next.has(clipId)) next.delete(clipId);
      else next.add(clipId);
      return next;
    });
  };

  const toggleFxApproval = (idx: number) => {
    setApprovedFx((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const toggleOverlayApproval = (idx: number) => {
    setApprovedOverlays((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const recentLogs = project.nariHistory ?? [];

  const footer = proposal ? (
    <View style={styles.footerRow}>
      <Button label="Discard" variant="ghost" size="sm" onPress={() => setProposal(null)} style={{ flex: 1 }} />
      <Button
        label={`Apply Selected (${approvedClips.size + approvedFx.size + approvedOverlays.size})`}
        icon="checkmark"
        size="sm"
        onPress={applySelected}
        style={{ flex: 2 }}
      />
    </View>
  ) : (
    <Button
      label={busy ? 'Planning…' : autopilot ? 'Plan & Apply (Autopilot)' : 'Plan Edit for Review'}
      block
      size="md"
      icon="sparkles"
      loading={busy}
      disabled={!prompt.trim() || busy}
      onPress={() => void runPlan()}
    />
  );

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Nari Cut"
      subtitle={proposal ? 'Review every proposed cut before applying' : 'Multimodal co-editor · you keep final approval'}
      detent="full"
      scroll
      footer={footer}
    >
      {proposal ? (
        <>
          {/* Analysis mode & compatibility */}
          <View style={[styles.modeBanner, { borderColor: proposal.analysisMode === 'multimodal' ? colors.success : colors.warning }]}>
            <Ionicons
              name={proposal.analysisMode === 'multimodal' ? 'eye-outline' : 'document-text-outline'}
              size={18}
              color={proposal.analysisMode === 'multimodal' ? colors.success : colors.warning}
            />
            <View style={{ flex: 1 }}>
              <Text variant="label">
                {proposal.analysisMode === 'multimodal'
                  ? `Multimodal · Inspected ${proposal.sampledFrameCount} sampled frames`
                  : 'Metadata-only plan (no video frames read)'}
              </Text>
              {proposal.unavailableReason ? (
                <Text variant="caption" tone="secondary">{proposal.unavailableReason}</Text>
              ) : null}
            </View>
          </View>

          <View style={styles.summaryCard}>
            <Text variant="titleSmall">{proposal.title}</Text>
            <Text variant="bodySmall" tone="secondary">{proposal.creativeDirection}</Text>
            <View style={styles.metaRow}>
              <Text variant="caption" tone="tertiary">Target {formatDuration(proposal.targetDurationMs)}</Text>
              <Text variant="caption" tone="tertiary">·</Text>
              <Text variant="caption" tone="tertiary">Ratio {proposal.ratio}</Text>
            </View>
            <Pressable onPress={() => setApplyRatio((v) => !v)} style={styles.checkRow}>
              <Ionicons name={applyRatio ? 'checkbox' : 'square-outline'} size={18} color={colors.accent} />
              <Text variant="caption">Switch canvas ratio to {proposal.ratio}</Text>
            </Pressable>
            <Pressable onPress={() => setApplyBeatSync((v) => !v)} style={styles.checkRow}>
              <Ionicons name={applyBeatSync ? 'checkbox' : 'square-outline'} size={18} color={colors.accent} />
              <Text variant="caption">
                Sync clip cuts to {beatMarkersMs.length > 0 ? `${beatMarkersMs.length} music beats` : 'rhythm grid'}
              </Text>
            </Pressable>
          </View>

          {proposal.unsupportedOps.length > 0 ? (
            <View style={styles.warnBox}>
              <Text variant="label" tone="warm">Adjusted / Unsupported Requests</Text>
              {proposal.unsupportedOps.map((u, i) => (
                <Text key={i} variant="caption" tone="secondary">• {u}</Text>
              ))}
            </View>
          ) : null}

          {proposal.compatibilityNotes.length > 0 ? (
            <View style={styles.warnBox}>
              <Text variant="label">Engine Compatibility Notes</Text>
              {proposal.compatibilityNotes.map((n, i) => (
                <Text key={i} variant="caption" tone="secondary">• {n}</Text>
              ))}
            </View>
          ) : null}

          <Text variant="label" style={styles.secTitle}>
            Clip Changes ({approvedClips.size}/{proposal.clipDecisions.length} selected)
          </Text>
          {proposal.clipDecisions.map((d) => {
            const on = approvedClips.has(d.clipId);
            return (
              <Pressable
                key={d.clipId}
                onPress={() => toggleClipApproval(d.clipId)}
                style={[styles.decCard, on && { borderColor: colors.accent, backgroundColor: colors.accentSoft }]}
              >
                <View style={styles.decHead}>
                  <Ionicons name={on ? 'checkbox' : 'square-outline'} size={18} color={on ? colors.accent : colors.textTertiary} />
                  <Text variant="label" style={{ flex: 1 }}>Clip {d.index + 1}</Text>
                  <Text variant="caption" tone="tertiary">{d.confidence} confidence</Text>
                </View>
                <Text variant="caption" tone="secondary">{d.reason}</Text>
                <Text variant="caption" tone="tertiary">
                  {[
                    d.inMs !== undefined && d.outMs !== undefined ? `Trim ${d.inMs}–${d.outMs}ms` : null,
                    d.speed ? `${d.speed}×` : null,
                    d.filterId ? `Filter: ${d.filterId}` : null,
                    d.effects?.length ? `FX: ${d.effects.join(', ')}` : null,
                    d.transitionOut ? `Join: ${d.transitionOut.id}` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ') || 'No parameter change'}
                </Text>
              </Pressable>
            );
          })}

          {proposal.timelineEffects.length > 0 ? (
            <>
              <Text variant="label" style={styles.secTitle}>
                Timed FX Track Strips ({approvedFx.size}/{proposal.timelineEffects.length})
              </Text>
              {proposal.timelineEffects.map((fx, idx) => {
                const on = approvedFx.has(idx);
                return (
                  <Pressable
                    key={`${fx.effectId}-${idx}`}
                    onPress={() => toggleFxApproval(idx)}
                    style={[styles.decCard, on && { borderColor: colors.accent, backgroundColor: colors.accentSoft }]}
                  >
                    <View style={styles.decHead}>
                      <Ionicons name={on ? 'checkbox' : 'square-outline'} size={18} color={on ? colors.accent : colors.textTertiary} />
                      <Text variant="label" numberOfLines={1} style={{ flex: 1 }}>
                        FX: {fx.effectId}
                      </Text>
                      <Text variant="caption" tone="tertiary">
                        {fx.startMs === 0 ? '0:00 Intro' : formatDuration(fx.startMs)} – {formatDuration(fx.endMs)}
                      </Text>
                    </View>
                    <Text variant="caption" tone="secondary">{fx.reason}</Text>
                  </Pressable>
                );
              })}
            </>
          ) : null}

          {proposal.overlayDecisions.length > 0 ? (
            <>
              <Text variant="label" style={styles.secTitle}>
                Overlays & Captions ({approvedOverlays.size}/{proposal.overlayDecisions.length})
              </Text>
              {proposal.overlayDecisions.map((o, idx) => {
                const on = approvedOverlays.has(idx);
                return (
                  <Pressable
                    key={`${o.text}-${idx}`}
                    onPress={() => toggleOverlayApproval(idx)}
                    style={[styles.decCard, on && { borderColor: colors.accent, backgroundColor: colors.accentSoft }]}
                  >
                    <View style={styles.decHead}>
                      <Ionicons name={on ? 'checkbox' : 'square-outline'} size={18} color={on ? colors.accent : colors.textTertiary} />
                      <Text variant="label" numberOfLines={1} style={{ flex: 1 }}>
                        “{o.text}”
                      </Text>
                      <Text variant="caption" tone="tertiary">{formatDuration(o.startMs)}</Text>
                    </View>
                    <Text variant="caption" tone="secondary">{o.reason}</Text>
                  </Pressable>
                );
              })}
            </>
          ) : null}

          {/* Follow-up refinement */}
          <Text variant="label" style={styles.secTitle}>Refine Before Applying</Text>
          <View style={styles.chipWrap}>
            {FOLLOWUP_CHIPS.map((c) => (
              <Chip key={c} label={c} size="sm" onPress={() => void runPlan(c)} />
            ))}
          </View>
        </>
      ) : (
        <>
          <TextField
            value={prompt}
            onChangeText={setPrompt}
            placeholder="Describe pacing, vibe, captions, or beat sync…"
            multiline
            multilineHeight={64}
            label="Creative Direction"
          />

          <View style={styles.chipWrap}>
            {QUICK_PROMPTS.map((q) => (
              <Chip key={q} label={q} size="sm" onPress={() => setPrompt(q)} />
            ))}
          </View>

          <Text variant="caption" tone="tertiary" style={styles.modelLabel}>AI Model (Free Tier)</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.modelRow}>
            {EDITING_MODELS.map((m) => (
              <Chip
                key={m.id}
                label={m.label}
                size="sm"
                selected={selectedModel === m.id}
                onPress={() => setSelectedModel(m.id)}
              />
            ))}
          </ScrollView>

          <View style={styles.switchRow}>
            <View style={{ flex: 1, gap: 1 }}>
              <Text variant="label">Inspect Sampled Clip Frames</Text>
              <Text variant="caption" tone="secondary">
                Samples up to 4 lightweight frames + audio beats.
              </Text>
            </View>
            <Switch value={inspectFootage} onValueChange={setInspectFootage} trackColor={{ true: colors.accent }} />
          </View>

          <View style={styles.switchRow}>
            <View style={{ flex: 1, gap: 1 }}>
              <Text variant="label">Autopilot (apply without review)</Text>
              <Text variant="caption" tone="secondary">
                Applies directly with undo history support.
              </Text>
            </View>
            <Switch value={autopilot} onValueChange={setAutopilot} trackColor={{ true: colors.accent }} />
          </View>

          {busy ? (
            <View style={styles.busyBox}>
              <Text variant="label">{stage}</Text>
              <Button label="Cancel" variant="ghost" size="sm" onPress={cancel} />
            </View>
          ) : null}

          {error ? (
            <View style={styles.warnBox}>
              <Text variant="caption" tone="danger">
                {error}
              </Text>
              <View style={styles.actionRow}>
                {authNeeded ? (
                  <Button
                    label="Sign in to unlock Nari Cut"
                    icon="person-circle-outline"
                    size="sm"
                    onPress={() => {
                      onClose();
                      router.push({ pathname: '/(auth)/gate', params: { reason: 'create' } });
                    }}
                    style={{ flex: 1 }}
                  />
                ) : (
                  <Button label="Retry" variant="secondary" size="sm" onPress={() => void runPlan()} style={{ flex: 1 }} />
                )}
              </View>
            </View>
          ) : null}

          {recentLogs.length > 0 ? (
            <View style={styles.logBox}>
              <Text variant="caption" tone="tertiary" style={{ fontWeight: '700' }}>Recent Nari Actions</Text>
              {recentLogs.slice(0, 3).map((l) => (
                <Text key={l.id} variant="caption" tone="secondary" numberOfLines={1}>
                  • [{l.analysisMode === 'multimodal' ? 'Vision' : 'Meta'}] {l.summary} — “{l.prompt}”
                </Text>
              ))}
            </View>
          ) : null}
        </>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  modeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    borderWidth: 1,
    borderRadius: radius.sm,
    backgroundColor: colors.surface2,
    padding: space.x3,
    marginBottom: space.x3,
  },
  summaryCard: {
    backgroundColor: colors.surface2,
    borderRadius: radius.sm,
    padding: space.x3,
    gap: 6,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  metaRow: { flexDirection: 'row', gap: 6 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  warnBox: {
    marginTop: space.x2,
    backgroundColor: colors.surface2,
    borderRadius: radius.sm,
    padding: space.x3,
    gap: 3,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  secTitle: { marginTop: space.x3, marginBottom: space.x2 },
  decCard: {
    backgroundColor: colors.surface2,
    borderWidth: 1.5,
    borderColor: colors.borderSubtle,
    borderRadius: radius.sm,
    padding: space.x3,
    gap: 4,
    marginBottom: space.x2,
  },
  decHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: space.x2 },
  modelLabel: { marginTop: space.x2, marginBottom: 4, fontWeight: '700' },
  modelRow: { flexDirection: 'row', gap: 6, paddingBottom: 4 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    backgroundColor: colors.surface2,
    borderRadius: radius.sm,
    paddingHorizontal: space.x3,
    paddingVertical: 8,
    marginTop: space.x2,
  },
  busyBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface2,
    borderRadius: radius.sm,
    padding: space.x3,
    marginTop: space.x2,
  },
  footerRow: { flexDirection: 'row', gap: space.x2 },
  actionRow: { flexDirection: 'row', gap: space.x2, marginTop: space.x2 },
  logBox: {
    marginTop: space.x2,
    backgroundColor: colors.surface2,
    borderRadius: radius.sm,
    padding: space.x3,
    gap: 4,
  },
});

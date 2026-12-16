import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Screen } from '../components/ui/Screen';
import { TopBar } from '../components/ui/TopBar';
import { HallyuCutStudio } from '../components/studio/HallyuCutStudio';
import { NariEditAssistSheet } from '../components/studio/NariEditAssistSheet';
import { parseOstParam, serializeOstParam } from '../lib/api/ost';
import { buildBeatCutTimeline, type CutClip, type CutSubtitle } from '../lib/hallyuCut';
import { setPendingCutExport } from '../lib/hallyuCutTransfer';
import { useApp } from '../lib/hooks';

export default function HallyuCutScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ dramaId?: string; ost?: string }>();
  const { getDrama } = useApp();
  const drama = getDrama(params.dramaId);
  const initialSound = useMemo(() => parseOstParam(params.ost), [params.ost]);
  const [nariOpen, setNariOpen] = useState(false);
  const [nariApplier, setNariApplier] = useState<
    ((clips: CutClip[], subs: CutSubtitle[]) => void) | null
  >(null);
  const [nariMusicOpener, setNariMusicOpener] = useState<((query?: string) => void) | null>(null);

  return (
    <Screen>
      <TopBar title="Hallyu Cut" />
      <HallyuCutStudio
        initialSound={initialSound}
        dramaTitle={drama?.title}
        onOpenNariAssist={(applyTemplate, openMusic) => {
          setNariApplier(() => applyTemplate);
          setNariMusicOpener(() => openMusic ?? null);
          setNariOpen(true);
        }}
        onFinishToComposer={({ uri, duration, ostTrack, targetType }) => {
          setPendingCutExport({
            uri,
            duration,
            ostTrack,
            captionHint: drama ? `Cut edit for ${drama.title}` : undefined,
          });
          router.replace({
            pathname: '/create/[type]',
            params: {
              type: targetType,
              fromCut: '1',
              ...(drama ? { dramaId: drama.id } : {}),
              ...(ostTrack ? { ost: serializeOstParam(ostTrack) } : {}),
            },
          });
        }}
      />
      <NariEditAssistSheet
        visible={nariOpen}
        dramaTitle={drama?.title}
        onClose={() => setNariOpen(false)}
        onRecommendSong={(query) => {
          setNariOpen(false);
          if (nariMusicOpener) nariMusicOpener(query);
        }}
        onApplyBeatCut={(template) => {
          if (nariApplier) {
            const generatedClips = buildBeatCutTimeline(
              template.cards.map((card) => ({
                kind: 'card',
                title: card.title,
                accentColor: card.color,
              })),
              { beatSec: template.beatSec, filter: template.lut, transition: template.transition },
            );
            nariApplier(generatedClips, template.subtitles);
          }
          setNariOpen(false);
        }}
      />
    </Screen>
  );
}

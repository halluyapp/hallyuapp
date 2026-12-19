import { useRouter } from 'expo-router';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, space } from '../../constants/theme';
import { useLayout } from '../../lib/hooks';
import { useSeasonal } from '../../lib/seasonal';
import { useStore } from '../../lib/store';
import { Button } from '../ui/Button';
import { ScrollScreen, Screen } from '../ui/Screen';
import { Text } from '../ui/Text';
import { TopBar } from '../ui/TopBar';

interface FrameProps {
  step: 1 | 2 | 3 | 4 | 5;
  title: string;
  subtitle?: string;
  eyebrow?: string;
  children: React.ReactNode;
  onContinue: () => void;
  continueLabel?: string;
  continueDisabled?: boolean;
  skippable?: boolean;
  onSkip?: () => void;
  helper?: string; // text above the button, e.g. "Pick at least 3"
  scroll?: boolean;
}

const TOTAL = 5;

/**
 * Shared onboarding chassis: back, skip, progress dots, display title, sticky Continue. Each step
 * persists as you go. Five steps: fandoms → genres → dramas → people → notifications.
 */
export function OnboardingFrame({ step, title, subtitle, eyebrow, children, onContinue, continueLabel = 'Continue', continueDisabled, skippable = true, onSkip, helper, scroll = true }: FrameProps) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { dispatch } = useStore();
  const { margin } = useLayout();
  useSeasonal();
  const skipAll = () => {
    dispatch({ type: 'onboarding', patch: { done: true } });
    router.replace('/(tabs)');
  };
  const body = (
    <>
      {eyebrow ? (
        <Text variant="overline" style={{ marginBottom: space.x2, color: colors.accentText }}>
          {eyebrow}
        </Text>
      ) : null}
      <Text variant="display" accessibilityRole="header">
        {title}
      </Text>
      {subtitle ? (
        <Text variant="body" tone="secondary" style={{ marginTop: space.x2 }}>
          {subtitle}
        </Text>
      ) : null}
      <View style={{ marginTop: space.x6, flex: 1 }}>{children}</View>
    </>
  );
  return (
    <Screen
      offlineBanner={false}
      header={
        <TopBar
          mode={step === 1 ? 'root' : 'stack'}
          center={
            <View style={styles.progressWrap} accessibilityLabel={`Step ${step} of ${TOTAL}`}>
              <View style={styles.track}>
                <View style={[styles.fill, { width: `${(step / TOTAL) * 100}%`, backgroundColor: colors.accent }]} />
              </View>
              <Text variant="overline" tone="tertiary" numeric>
                {step}/{TOTAL}
              </Text>
            </View>
          }
          right={skippable ? <Button label="Skip" variant="ghost" size="sm" onPress={onSkip ?? skipAll} /> : null}
        />
      }
    >
      {scroll ? (
        <ScrollScreen contentContainerStyle={{ paddingHorizontal: margin, paddingBottom: space.x4 }} column>
          {body}
        </ScrollScreen>
      ) : (
        <View style={{ flex: 1, paddingHorizontal: margin, maxWidth: 640, width: '100%', alignSelf: 'center' }}>{body}</View>
      )}
      <View style={[styles.footer, { paddingBottom: insets.bottom + space.x4, paddingHorizontal: margin }]}>
        {helper ? (
          <Text variant="caption" tone="secondary" align="center" style={{ marginBottom: space.x2 }}>
            {helper}
          </Text>
        ) : null}
        <Button label={continueLabel} size="lg" block onPress={onContinue} disabled={continueDisabled} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  progressWrap: { flexDirection: 'row', alignItems: 'center', gap: space.x3, flex: 1, maxWidth: 180, alignSelf: 'center', justifyContent: 'center' },
  track: { flex: 1, height: 2, borderRadius: 1, backgroundColor: 'rgba(255,255,255,0.12)', overflow: 'hidden' },
  fill: { height: 2, borderRadius: 1 },
  footer: { paddingTop: space.x3, backgroundColor: 'rgba(0,0,0,0.92)', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.08)', maxWidth: 640, width: '100%', alignSelf: 'center' },
});

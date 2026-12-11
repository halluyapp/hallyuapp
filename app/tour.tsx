import { useRouter } from 'expo-router';
import React from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { HallyuMotionTour } from '../components/onboarding/HallyuMotionTour';
import { colors } from '../constants/theme';
import { useAuth } from '../lib/auth';

export default function TourScreen() {
  const router = useRouter();
  const auth = useAuth();

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.canvas }} edges={[]}>
      <HallyuMotionTour
        onClose={() => {
          if (router.canGoBack()) {
            router.back();
          } else {
            router.replace('/(tabs)');
          }
        }}
        onGetStarted={() => router.push('/(auth)/sign-up')}
        onSignIn={() => router.push('/(auth)/sign-in')}
        onOpenFeed={() => {
          if (auth.status !== 'signedIn') {
            auth.continueAsGuest();
          }
          router.replace('/(tabs)');
        }}
      />
    </SafeAreaView>
  );
}

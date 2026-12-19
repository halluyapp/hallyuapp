/**
 * Pure state machine for the onboarding notification gate.
 * Respects OS permission rules (never traps users on Android/iOS/web after denial)
 * while removing the casual one-tap bypass before an explicit OS prompt attempt.
 */

export type NotificationGatePhase = 'prompt' | 'denied' | 'settings_required' | 'unsupported';

export interface NotificationGateInput {
  platform: 'android' | 'ios' | 'web' | string;
  permissionStatus: 'granted' | 'denied' | 'undetermined' | 'unsupported';
  canAskAgain?: boolean;
}

export interface NotificationGateView {
  phase: NotificationGatePhase;
  shouldEnterApp: boolean;
  primaryLabel: string;
  primaryAction: 'request' | 'open_settings' | 'retry';
  showContinueOff: boolean;
  noticeTitle?: string;
  noticeBody?: string;
}

export function resolveNotificationGateView(input: NotificationGateInput): NotificationGateView {
  if (input.permissionStatus === 'granted') {
    return {
      phase: 'prompt',
      shouldEnterApp: true,
      primaryLabel: 'Enter Hallyu',
      primaryAction: 'request',
      showContinueOff: false,
    };
  }

  if (input.permissionStatus === 'unsupported') {
    return {
      phase: 'unsupported',
      shouldEnterApp: false,
      primaryLabel: 'Check again',
      primaryAction: 'retry',
      showContinueOff: true,
      noticeTitle: 'Push alerts aren’t available in this browser yet',
      noticeBody:
        input.platform === 'web'
          ? 'On iPhone, add Hallyu to your Home Screen to unlock lock-screen episode alerts. You can still enter now and enable alerts later.'
          : 'This device cannot enable push alerts right now. You can enter Hallyu and turn them on in Settings later.',
    };
  }

  if (input.permissionStatus === 'denied') {
    const blockedInOs = input.platform !== 'web' && input.canAskAgain === false;
    if (blockedInOs) {
      return {
        phase: 'settings_required',
        shouldEnterApp: false,
        primaryLabel: 'Open Device Settings',
        primaryAction: 'open_settings',
        showContinueOff: true,
        noticeTitle: 'Notifications are turned off in device settings',
        noticeBody:
          'To get live premiere rooms, replies, and DM pings, open Settings → Notifications and allow Hallyu. You can also enter now with alerts off.',
      };
    }

    return {
      phase: 'denied',
      shouldEnterApp: false,
      primaryLabel: 'Allow alerts now',
      primaryAction: 'retry',
      showContinueOff: true,
      noticeTitle: 'Alerts are currently paused',
      noticeBody:
        input.platform === 'web'
          ? 'Allow notifications in your browser permission bar to receive episode drops and DM replies, or continue with alerts off for now.'
          : 'Tap below to retry the system prompt so you don’t miss episode rooms, replies, and DMs. You can also continue with alerts off.',
    };
  }

  return {
    phase: 'prompt',
    shouldEnterApp: false,
    primaryLabel: 'Turn on alerts & enter Hallyu',
    primaryAction: 'request',
    showContinueOff: false,
  };
}

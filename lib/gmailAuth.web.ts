import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../firebase-applet-config.json';
import type { GmailAuthUser, GmailSendResult } from './gmailAuth.types';
import { PROMO_EMAIL_SCOPES } from './promoEmailTemplate';

export type { GmailAuthUser, GmailSendResult };

export const isGmailWebSupported = true;

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
for (const scope of PROMO_EMAIL_SCOPES) {
  provider.addScope(scope);
}
provider.setCustomParameters({ prompt: 'select_account' });

// Keep the OAuth access token strictly in memory — never persist to Web Storage or AsyncStorage.
let isSigningIn = false;
let cachedAccessToken: string | null = null;

function mapUser(user: User): GmailAuthUser {
  return {
    uid: user.uid,
    email: user.email,
    displayName: user.displayName,
  };
}

export function initGmailAuth(
  onAuthSuccess?: (user: GmailAuthUser, token: string) => void,
  onAuthFailure?: () => void,
): () => void {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(mapUser(user), cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.();
      }
    } else if (!isSigningIn) {
      cachedAccessToken = null;
      onAuthFailure?.();
    }
  });
}

export async function signInWithGmail(): Promise<{
  user: GmailAuthUser;
  accessToken: string;
} | null> {
  if (typeof window === 'undefined') {
    throw new Error('Google sign-in is only available in a web browser.');
  }
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error(
        'Google signed you in, but did not return a Gmail send token. Please accept the Gmail send permission box when prompted.',
      );
    }
    cachedAccessToken = credential.accessToken;
    return { user: mapUser(result.user), accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export async function getGmailAccessToken(): Promise<string | null> {
  return cachedAccessToken;
}

export async function signOutGmail(): Promise<void> {
  cachedAccessToken = null;
  await auth.signOut();
}

export async function sendGmailMessage(
  accessToken: string,
  rawBase64Url: string,
): Promise<GmailSendResult> {
  try {
    const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ raw: rawBase64Url }),
    });

    if (res.status === 401) {
      cachedAccessToken = null;
      return {
        ok: false,
        unauthorized: true,
        error: 'Your Google session expired. Sign in again to continue sending.',
      };
    }

    const body = (await res.json().catch(() => null)) as
      | { id?: string; error?: { message?: string } }
      | null;

    if (!res.ok) {
      return {
        ok: false,
        error: body?.error?.message ?? `Gmail returned status ${res.status}.`,
      };
    }

    return { ok: true, messageId: body?.id };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error while contacting Gmail.',
    };
  }
}

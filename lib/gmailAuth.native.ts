import type { GmailAuthUser, GmailSendResult } from './gmailAuth.types';

export type { GmailAuthUser, GmailSendResult };

export const isGmailWebSupported = false;

export function initGmailAuth(
  _onAuthSuccess?: (user: GmailAuthUser, token: string) => void,
  onAuthFailure?: () => void,
): () => void {
  onAuthFailure?.();
  return () => {};
}

export async function signInWithGmail(): Promise<{
  user: GmailAuthUser;
  accessToken: string;
} | null> {
  throw new Error('Gmail campaign sending is only available in Hallyu Admin on the web.');
}

export async function getGmailAccessToken(): Promise<string | null> {
  return null;
}

export async function signOutGmail(): Promise<void> {}

export async function sendGmailMessage(
  _accessToken: string,
  _rawBase64Url: string,
): Promise<GmailSendResult> {
  return {
    ok: false,
    error: 'Gmail campaign sending is only available in Hallyu Admin on the web.',
  };
}

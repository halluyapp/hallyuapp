export {
  isGmailWebSupported,
  initGmailAuth,
  signInWithGmail,
  getGmailAccessToken,
  signOutGmail,
  sendGmailMessage,
} from './gmailAuth.native';
export type { GmailAuthUser, GmailSendResult } from './gmailAuth.types';

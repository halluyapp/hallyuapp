export interface GmailAuthUser {
  uid: string;
  email: string | null;
  displayName: string | null;
}

export interface GmailSendResult {
  ok: boolean;
  messageId?: string;
  unauthorized?: boolean;
  error?: string;
}

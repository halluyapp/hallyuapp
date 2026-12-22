import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { colors, radius, space } from '../../constants/theme';
import { adminSearchUsers } from '../../lib/api/recognition';
import {
  getGmailAccessToken,
  initGmailAuth,
  isGmailWebSupported,
  sendGmailMessage,
  signInWithGmail,
  signOutGmail,
  type GmailAuthUser,
} from '../../lib/gmailAuth';
import {
  buildMimeRawEmail,
  buildPromoEmailHtml,
  chunkRecipients,
  isRealMemberEmail,
  parseRecipientEmails,
  PROMO_APP_URL,
  PROMO_BATCH_SIZE,
  PROMO_EMAIL_DEFAULT_SUBJECT,
  PROMO_EMAIL_HTML,
  PROMO_EMAIL_TEST_RECIPIENT,
} from '../../lib/promoEmailTemplate';
import { Button } from '../ui/Button';
import { Sheet } from '../ui/Sheet';
import { InlineNotice } from '../ui/States';
import { Text } from '../ui/Text';
import { TextField } from '../ui/TextField';
import { useToast } from '../ui/Toast';

interface BatchResult {
  batchIndex: number;
  count: number;
  ok: boolean;
  messageId?: string;
  error?: string;
}

interface PendingSend {
  label: string;
  recipients: string[];
  subject: string;
}

const MAX_DIRECTORY_PAGES = 20;
const DIRECTORY_PAGE_SIZE = 100;

function GoogleLogoSvg() {
  return (
    <Svg width={18} height={18} viewBox="0 0 48 48">
      <Path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <Path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <Path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <Path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
      <Path fill="none" d="M0 0h48v48H0z" />
    </Svg>
  );
}

/**
 * Render the actual full HTML email inside an isolated sandboxed iframe on Web
 * so the admin sees the exact layout, screenshots, buttons, and Awards poster.
 */
function EmailHtmlIframePreview({ html }: { html: string }) {
  if (Platform.OS !== 'web') return null;
  return React.createElement('iframe', {
    title: 'Welcome to Hallyu Email Preview',
    srcDoc: html,
    sandbox: '',
    style: {
      width: '100%',
      height: 820,
      border: '1px solid #262632',
      borderRadius: 14,
      backgroundColor: '#050507',
      display: 'block',
    },
  });
}

export function PromoEmailSection(): React.JSX.Element {
  const toast = useToast();
  const [isCheckingAuth, setIsCheckingAuth] = useState(isGmailWebSupported);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<GmailAuthUser | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [subject, setSubject] = useState(PROMO_EMAIL_DEFAULT_SUBJECT);
  const [recipientsRaw, setRecipientsRaw] = useState('');
  const [showPreview, setShowPreview] = useState(true);

  const [loadingMembers, setLoadingMembers] = useState(false);
  const [membersLoadMeta, setMembersLoadMeta] = useState<{
    loaded: number;
    skippedTest: number;
    missingEmail: number;
    error?: string;
  } | null>(null);
  const didAutoLoadRef = useRef(false);

  const [pendingSend, setPendingSend] = useState<PendingSend | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [sendProgress, setSendProgress] = useState<{ done: number; total: number } | null>(null);
  const [results, setResults] = useState<BatchResult[]>([]);

  // Use the live dev/current origin in preview so newly added screenshots under
  // `public/promo/` render right away; actual sent emails always use canonical URLs.
  const previewHtml = useMemo(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.origin) {
      return buildPromoEmailHtml(window.location.origin);
    }
    return PROMO_EMAIL_HTML;
  }, []);

  const loadAllMemberEmails = useCallback(async (fillField = true) => {
    setLoadingMembers(true);
    try {
      const seen = new Set<string>();
      const collected: string[] = [];
      let skippedTest = 0;
      let missingEmail = 0;

      for (let page = 0; page < MAX_DIRECTORY_PAGES; page += 1) {
        const rows = await adminSearchUsers(
          '',
          'all',
          DIRECTORY_PAGE_SIZE,
          page * DIRECTORY_PAGE_SIZE,
        );
        for (const row of rows) {
          const email = row.email?.trim().toLowerCase() ?? '';
          if (!email) {
            missingEmail += 1;
            continue;
          }
          if (!isRealMemberEmail(email)) {
            skippedTest += 1;
            continue;
          }
          if (seen.has(email)) continue;
          seen.add(email);
          collected.push(email);
        }
        if (rows.length < DIRECTORY_PAGE_SIZE) break;
      }

      if (fillField && collected.length > 0) {
        setRecipientsRaw(collected.join('\n'));
      }
      setMembersLoadMeta({
        loaded: collected.length,
        skippedTest,
        missingEmail,
      });
    } catch (err) {
      setMembersLoadMeta({
        loaded: 0,
        skippedTest: 0,
        missingEmail: 0,
        error: err instanceof Error ? err.message : 'Could not load member directory.',
      });
    } finally {
      setLoadingMembers(false);
    }
  }, []);

  useEffect(() => {
    if (!isGmailWebSupported) return;
    const unsubscribe = initGmailAuth(
      (signedInUser, accessToken) => {
        setUser(signedInUser);
        setToken(accessToken);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
      },
      () => {
        setUser(null);
        setToken(null);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      },
    );
    return unsubscribe;
  }, []);

  // Automatically fetch every real member email from Hallyu's directory on load
  // so the draft is completely ready before the admin even presses Send.
  useEffect(() => {
    if (didAutoLoadRef.current) return;
    didAutoLoadRef.current = true;
    void loadAllMemberEmails(true);
  }, [loadAllMemberEmails]);

  const parsed = useMemo(() => parseRecipientEmails(recipientsRaw), [recipientsRaw]);
  const batches = useMemo(() => chunkRecipients(parsed.valid, PROMO_BATCH_SIZE), [parsed.valid]);

  const handleLogin = async () => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    try {
      const res = await signInWithGmail();
      if (res) {
        setUser(res.user);
        setToken(res.accessToken);
        setNeedsAuth(false);
        toast.show({
          message: `Connected ${res.user.email ?? 'Google account'}`,
          tone: 'success',
        });
      }
    } catch {
      setAuthNotice(
        'Sign-in was cancelled or blocked. Please allow pop-ups and try again.',
      );
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await signOutGmail();
    setUser(null);
    setToken(null);
    setNeedsAuth(true);
    setResults([]);
    setPendingSend(null);
  };

  const openConfirmForList = () => {
    const cleanSubject = subject.trim();
    if (!cleanSubject) {
      toast.show({ message: 'Enter an email subject first', tone: 'danger' });
      return;
    }
    if (parsed.valid.length === 0) {
      toast.show({ message: 'Add at least one valid recipient email', tone: 'danger' });
      return;
    }
    setPendingSend({
      label:
        parsed.valid.length === 1
          ? 'Send welcome email'
          : `Send welcome email to ${parsed.valid.length} members`,
      recipients: parsed.valid,
      subject: cleanSubject,
    });
  };

  const openConfirmForTest = () => {
    const cleanSubject = subject.trim() || PROMO_EMAIL_DEFAULT_SUBJECT;
    const testTarget = user?.email ?? PROMO_EMAIL_TEST_RECIPIENT;
    setPendingSend({
      label: 'Send test email to yourself',
      recipients: [testTarget],
      subject: `[Test] ${cleanSubject}`,
    });
  };

  const executeConfirmedSend = async () => {
    if (!pendingSend) return;
    const activeToken = token ?? (await getGmailAccessToken());
    if (!activeToken || !user?.email) {
      setPendingSend(null);
      setNeedsAuth(true);
      setToken(null);
      setAuthNotice('Your Google session expired. Sign in again to send.');
      return;
    }

    const sendBatches = chunkRecipients(pendingSend.recipients, PROMO_BATCH_SIZE);
    const senderEmail = user.email;
    const isSingle = pendingSend.recipients.length === 1;

    setIsSending(true);
    setResults([]);
    setSendProgress({ done: 0, total: sendBatches.length });

    const nextResults: BatchResult[] = [];
    let sessionExpired = false;

    for (let i = 0; i < sendBatches.length; i += 1) {
      const group = sendBatches[i];
      const raw = buildMimeRawEmail({
        from: senderEmail,
        to: isSingle ? group[0] : senderEmail,
        bcc: isSingle ? undefined : group,
        subject: pendingSend.subject,
        html: PROMO_EMAIL_HTML,
      });

      const outcome = await sendGmailMessage(activeToken, raw);
      nextResults.push({
        batchIndex: i + 1,
        count: group.length,
        ok: outcome.ok,
        messageId: outcome.messageId,
        error: outcome.error,
      });
      setResults([...nextResults]);
      setSendProgress({ done: i + 1, total: sendBatches.length });

      if (outcome.unauthorized) {
        sessionExpired = true;
        break;
      }
    }

    setIsSending(false);
    setPendingSend(null);

    if (sessionExpired) {
      setUser(null);
      setToken(null);
      setNeedsAuth(true);
      setAuthNotice('Your Google session expired. Sign in again to continue sending.');
      return;
    }

    const sentCount = nextResults
      .filter((r) => r.ok)
      .reduce((sum, r) => sum + r.count, 0);
    const failedCount = nextResults
      .filter((r) => !r.ok)
      .reduce((sum, r) => sum + r.count, 0);

    if (failedCount === 0) {
      toast.show({
        message: `Sent to ${sentCount} recipient${sentCount === 1 ? '' : 's'}`,
        tone: 'success',
      });
    } else {
      toast.show({
        message: `Sent ${sentCount}, failed ${failedCount}. Check batch results below.`,
        tone: 'danger',
      });
    }
  };

  const pendingBatches = pendingSend
    ? chunkRecipients(pendingSend.recipients, PROMO_BATCH_SIZE)
    : [];

  return (
    <View style={styles.root}>
      {/* Header */}
      <View style={styles.headerRow}>
        <View style={styles.headerIcon}>
          <Ionicons name="mail-outline" size={20} color={colors.accent} />
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="title">Promo Email</Text>
          <Text variant="caption" tone="secondary">
            Full Welcome to Hallyu promotional email — auto-loaded with all member emails
          </Text>
        </View>
      </View>

      {/* Non-web fallback */}
      {!isGmailWebSupported ? (
        <View style={styles.card}>
          <Text variant="titleSmall">Open Hallyu Admin on the Web</Text>
          <Text variant="bodySmall" tone="secondary">
            Connecting Gmail and sending promotional emails runs inside your browser to keep
            the Android app light and your Google token strictly in memory.
          </Text>
          <Button
            label="Open Web Admin"
            variant="primary"
            icon="open-outline"
            onPress={() => {
              void Linking.openURL(`${PROMO_APP_URL}/admin?section=email`);
            }}
          />
        </View>
      ) : isCheckingAuth ? (
        <View style={[styles.card, styles.centerBox]}>
          <ActivityIndicator color={colors.accent} size="small" />
          <Text variant="bodySmall" tone="secondary">
            Checking Gmail connection…
          </Text>
        </View>
      ) : needsAuth ? (
        /* Signed-out Connect Screen + Live Full Email Preview */
        <>
          <View style={styles.card}>
            <View style={{ gap: 6 }}>
              <Text variant="titleSmall">Connect Gmail to send the drafted campaign</Text>
              <Text variant="bodySmall" tone="secondary">
                Your full Welcome to Hallyu promotional email and member list are ready below.
                Connect your Google account so you can review and press Send from your Gmail.
              </Text>
            </View>

            {authNotice ? <InlineNotice text={authNotice} tone="warning" /> : null}

            <View style={styles.scopeList}>
              <View style={styles.scopeItem}>
                <Ionicons name="checkmark-circle-outline" size={16} color={colors.success} />
                <Text variant="caption" tone="secondary">
                  Send-only Gmail access (never reads or deletes your emails)
                </Text>
              </View>
              <View style={styles.scopeItem}>
                <Ionicons name="checkmark-circle-outline" size={16} color={colors.success} />
                <Text variant="caption" tone="secondary">
                  Always shows a confirmation dialog before anything sends
                </Text>
              </View>
            </View>

            <Pressable
              onPress={handleLogin}
              disabled={isLoggingIn}
              accessibilityRole="button"
              accessibilityLabel="Sign in with Google"
              style={({ pressed }) => [
                styles.googleButton,
                pressed ? styles.googleButtonPressed : null,
                isLoggingIn ? { opacity: 0.7 } : null,
              ]}
            >
              {isLoggingIn ? (
                <ActivityIndicator size="small" color="#1F1F1F" />
              ) : (
                <GoogleLogoSvg />
              )}
              <Text variant="button" style={styles.googleButtonText}>
                {isLoggingIn ? 'Connecting…' : 'Sign in with Google'}
              </Text>
            </Pressable>
          </View>

          {/* Show the full actual email preview even before connecting Gmail */}
          <View style={styles.card}>
            <View style={styles.rowBetween}>
              <Text variant="titleSmall">Drafted Email Preview</Text>
              <Button
                label={showPreview ? 'Hide Preview' : 'Show Preview'}
                variant="ghost"
                size="sm"
                onPress={() => setShowPreview((v) => !v)}
              />
            </View>
            {showPreview ? <EmailHtmlIframePreview html={previewHtml} /> : null}
          </View>
        </>
      ) : (
        /* Authenticated Composer */
        <>
          <View style={styles.connectedBar}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
              <Ionicons name="checkmark-circle" size={18} color={colors.success} />
              <View style={{ flex: 1 }}>
                <Text variant="label" numberOfLines={1}>
                  {user?.email ?? 'Connected Google Account'}
                </Text>
                <Text variant="caption" tone="secondary">
                  Gmail send-only session (token kept in memory only)
                </Text>
              </View>
            </View>
            <Button
              label="Sign out"
              variant="ghost"
              size="sm"
              onPress={handleLogout}
              disabled={isSending}
            />
          </View>

          {authNotice ? <InlineNotice text={authNotice} tone="warning" /> : null}

          <InlineNotice
            tone="info"
            text="Deploy the latest web build to hallyuapp.vercel.app before sending to all members so the 3 real screenshots in public/promo/ load inside every Gmail inbox."
          />

          {/* Campaign Form */}
          <View style={styles.card}>
            <TextField
              label="Email Subject"
              value={subject}
              onChangeText={setSubject}
              placeholder={PROMO_EMAIL_DEFAULT_SUBJECT}
              editable={!isSending}
            />

            <View style={{ gap: 8 }}>
              <View style={styles.rowBetween}>
                <Text variant="label" tone="secondary">
                  All Member Emails (BCC batches of {PROMO_BATCH_SIZE})
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  <Button
                    label={loadingMembers ? 'Loading…' : 'Reload all users'}
                    variant="secondary"
                    size="sm"
                    icon="refresh-outline"
                    loading={loadingMembers}
                    disabled={isSending || loadingMembers}
                    onPress={() => {
                      void loadAllMemberEmails(true);
                    }}
                  />
                  <Button
                    label="Test only"
                    variant="ghost"
                    size="sm"
                    disabled={isSending}
                    onPress={() => setRecipientsRaw(user?.email ?? PROMO_EMAIL_TEST_RECIPIENT)}
                  />
                  {recipientsRaw ? (
                    <Button
                      label="Clear"
                      variant="ghost"
                      size="sm"
                      disabled={isSending}
                      onPress={() => {
                        setRecipientsRaw('');
                        setResults([]);
                      }}
                    />
                  ) : null}
                </View>
              </View>

              {membersLoadMeta?.error ? (
                <InlineNotice text={membersLoadMeta.error} tone="warning" />
              ) : membersLoadMeta && membersLoadMeta.loaded > 0 ? (
                <InlineNotice
                  tone="success"
                  text={`Loaded ${membersLoadMeta.loaded} real member email${membersLoadMeta.loaded === 1 ? '' : 's'} automatically from Hallyu${
                    membersLoadMeta.skippedTest > 0
                      ? ` (${membersLoadMeta.skippedTest} test account${membersLoadMeta.skippedTest === 1 ? '' : 's'} excluded)`
                      : ''
                  }. Just press Review & Send.`}
                />
              ) : null}

              <TextField
                value={recipientsRaw}
                onChangeText={setRecipientsRaw}
                multiline
                multilineHeight={130}
                editable={!isSending}
                placeholder={'Loading member emails automatically…\nOr paste emails separated by commas or new lines.'}
                autoCapitalize="none"
                autoCorrect={false}
              />

              <View style={styles.statsRow}>
                <View style={styles.statChip}>
                  <Text variant="caption" style={{ color: colors.textPrimary }}>
                    {parsed.valid.length} valid
                  </Text>
                </View>
                <View style={styles.statChip}>
                  <Text variant="caption" tone="secondary">
                    {batches.length} batch{batches.length === 1 ? '' : 'es'}
                  </Text>
                </View>
                {parsed.duplicateCount > 0 ? (
                  <View style={styles.statChip}>
                    <Text variant="caption" tone="secondary">
                      {parsed.duplicateCount} duplicate{parsed.duplicateCount === 1 ? '' : 's'} skipped
                    </Text>
                  </View>
                ) : null}
                {parsed.invalid.length > 0 ? (
                  <View style={[styles.statChip, { borderColor: colors.danger }]}>
                    <Text variant="caption" tone="danger">
                      {parsed.invalid.length} invalid
                    </Text>
                  </View>
                ) : null}
              </View>

              {parsed.invalid.length > 0 ? (
                <Text variant="caption" tone="danger">
                  Ignored invalid entries: {parsed.invalid.slice(0, 5).join(', ')}
                  {parsed.invalid.length > 5 ? ` (+${parsed.invalid.length - 5} more)` : ''}
                </Text>
              ) : null}
            </View>

            <View style={styles.actionRow}>
              <Button
                label={
                  parsed.valid.length > 0
                    ? `Review & Send (${parsed.valid.length})`
                    : 'Review & Send'
                }
                variant="primary"
                icon="send-outline"
                loading={isSending}
                disabled={isSending || parsed.valid.length === 0}
                onPress={openConfirmForList}
              />
              <Button
                label="Send Test to Myself"
                variant="secondary"
                icon="paper-plane-outline"
                disabled={isSending}
                onPress={openConfirmForTest}
              />
              <Button
                label={showPreview ? 'Hide Full Preview' : 'Show Full Preview'}
                variant="ghost"
                icon={showPreview ? 'eye-off-outline' : 'eye-outline'}
                onPress={() => setShowPreview((v) => !v)}
              />
            </View>

            {sendProgress && isSending ? (
              <View style={styles.progressRow}>
                <ActivityIndicator size="small" color={colors.accent} />
                <Text variant="caption" tone="secondary">
                  Sending batch {Math.min(sendProgress.done + 1, sendProgress.total)} of{' '}
                  {sendProgress.total}…
                </Text>
              </View>
            ) : null}
          </View>

          {/* Send Results (real current-session results only) */}
          {results.length > 0 ? (
            <View style={styles.card}>
              <Text variant="titleSmall">Send Results</Text>
              {results.map((r) => (
                <View key={r.batchIndex} style={styles.resultRow}>
                  <Ionicons
                    name={r.ok ? 'checkmark-circle' : 'alert-circle'}
                    size={16}
                    color={r.ok ? colors.success : colors.danger}
                  />
                  <Text variant="bodySmall" style={{ flex: 1 }}>
                    Batch {r.batchIndex} ({r.count} recipient{r.count === 1 ? '' : 's'})
                    {r.ok ? ' — sent via Gmail' : ` — ${r.error ?? 'failed'}`}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}

          {/* Exact full HTML Email Preview inside isolated iframe */}
          {showPreview ? (
            <View style={styles.card}>
              <View style={styles.rowBetween}>
                <Text variant="titleSmall">Full Email Preview (exact Gmail layout)</Text>
                <Text variant="caption" tone="secondary">
                  Scroll inside to inspect every section
                </Text>
              </View>
              <EmailHtmlIframePreview html={previewHtml} />
            </View>
          ) : null}
        </>
      )}

      {/* Mandatory Confirmation Dialog before ANY email is sent */}
      <Sheet
        visible={!!pendingSend}
        onClose={() => {
          if (!isSending) setPendingSend(null);
        }}
        title={pendingSend?.label ?? 'Confirm email send'}
        subtitle="Review details before sending from your Gmail"
        blocking={isSending}
        footer={
          <View style={styles.sheetFooter}>
            <Button
              label="Cancel"
              variant="secondary"
              disabled={isSending}
              onPress={() => setPendingSend(null)}
              style={{ flex: 1 }}
            />
            <Button
              label="Confirm & Send"
              variant="primary"
              icon="send-outline"
              loading={isSending}
              onPress={executeConfirmedSend}
              style={{ flex: 1 }}
            />
          </View>
        }
      >
        {pendingSend ? (
          <View style={{ gap: space.x3 }}>
            <View style={styles.confirmRow}>
              <Text variant="caption" tone="secondary">
                From
              </Text>
              <Text variant="bodySmall">{user?.email ?? 'Connected Gmail'}</Text>
            </View>
            <View style={styles.confirmRow}>
              <Text variant="caption" tone="secondary">
                Subject
              </Text>
              <Text variant="bodySmall">{pendingSend.subject}</Text>
            </View>
            <View style={styles.confirmRow}>
              <Text variant="caption" tone="secondary">
                Recipients
              </Text>
              <Text variant="bodySmall">
                {pendingSend.recipients.length === 1
                  ? pendingSend.recipients[0]
                  : `${pendingSend.recipients.length} members across ${pendingBatches.length} BCC batch${pendingBatches.length === 1 ? '' : 'es'}`}
              </Text>
            </View>
            {pendingSend.recipients.length > 1 ? (
              <Text variant="caption" tone="secondary">
                Preview: {pendingSend.recipients.slice(0, 5).join(', ')}
                {pendingSend.recipients.length > 5
                  ? ` +${pendingSend.recipients.length - 5} more`
                  : ''}
                . All recipients are placed in BCC so everyone&rsquo;s address stays private.
              </Text>
            ) : (
              <Text variant="caption" tone="secondary">
                Sends the complete Welcome to Hallyu promotional HTML email directly to this address.
              </Text>
            )}
          </View>
        ) : null}
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: space.x3,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x3,
  },
  headerIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    backgroundColor: colors.surface1,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    padding: space.x4,
    gap: space.x3,
  },
  centerBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: space.x6,
  },
  scopeList: {
    gap: 8,
    paddingVertical: space.x1,
  },
  scopeItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  googleButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    height: 44,
    paddingHorizontal: 18,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DADCE0',
    alignSelf: 'flex-start',
  },
  googleButtonPressed: {
    backgroundColor: '#F1F3F4',
  },
  googleButtonText: {
    color: '#1F1F1F',
    fontWeight: '600',
  },
  connectedBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.x2,
    paddingHorizontal: space.x3,
    paddingVertical: space.x2,
    backgroundColor: colors.surface1,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.glassBorder,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  statsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  statChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.glassBorder,
  },
  actionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 10,
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: colors.glassBorder,
  },
  sheetFooter: {
    flexDirection: 'row',
    gap: 10,
  },
  confirmRow: {
    gap: 2,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.glassBorder,
  },
});

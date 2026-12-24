import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Platform,
  StyleSheet,
  View,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { colors, radius, space } from '../../constants/theme';
import { adminListMemberEmails } from '../../lib/api/recognition';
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
  formatGmailAuthError,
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

const ADMIN_EMAIL_SQL_SNIPPET = `create or replace function public.admin_list_member_emails()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_admin() then
    raise exception 'admin privilege required' using errcode = 'insufficient_privilege';
  end if;
  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'id', u.id,
        'email', lower(btrim(u.email)),
        'handle', p.handle,
        'display_name', p.display_name,
        'created_at', u.created_at
      )
      order by u.created_at desc
    )
    from auth.users u
    left join public.profiles p on p.id = u.id
    where u.email is not null
      and btrim(u.email) <> ''
      and coalesce(p.account_status, 'active') <> 'deleted'
      and lower(coalesce(p.handle::text, '')) not like 'pw_adm_%'
      and lower(coalesce(p.handle::text, '')) not like 'verify_%'
      and lower(btrim(u.email)) not like '%@example.invalid'
      and lower(btrim(u.email)) not like '%@test.invalid'
      and lower(btrim(u.email)) not like '%@example.com'
      and lower(btrim(u.email)) not like 'pw.%'
      and lower(btrim(u.email)) not like 'hallyu.verify.%'
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.admin_list_member_emails() from public, anon;
grant execute on function public.admin_list_member_emails() to authenticated, service_role;`;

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
 * Native HTML `<button>` on Web guarantees a genuine synchronous user gesture
 * for Firebase's `signInWithPopup` (React Native Web's `Pressable` responder
 * can lose gesture activation on Chrome/Safari/mobile browsers).
 */
function NativeGoogleSignInButton({
  onClick,
  loading,
}: {
  onClick: () => void;
  loading: boolean;
}) {
  if (Platform.OS !== 'web') return null;
  return React.createElement(
    'button',
    {
      type: 'button',
      disabled: loading,
      onClick,
      style: {
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 10,
        height: 44,
        padding: '0 18px',
        borderRadius: 10,
        backgroundColor: '#FFFFFF',
        border: '1px solid #DADCE0',
        color: '#1F1F1F',
        fontSize: 14,
        fontWeight: 600,
        cursor: loading ? 'wait' : 'pointer',
        opacity: loading ? 0.72 : 1,
        fontFamily: 'inherit',
      },
    },
    loading
      ? React.createElement(ActivityIndicator, { size: 'small', color: '#1F1F1F' })
      : React.createElement(GoogleLogoSvg),
    loading ? 'Connecting…' : 'Sign in with Google',
  );
}

function OpenGmailComposeAnchor({ subject }: { subject: string }) {
  const url = `https://mail.google.com/mail/?view=cm&fs=1&su=${encodeURIComponent(
    subject || PROMO_EMAIL_DEFAULT_SUBJECT,
  )}`;
  if (Platform.OS !== 'web') {
    return (
      <Button
        label="Open Gmail"
        variant="secondary"
        icon="open-outline"
        onPress={() => {
          void Linking.openURL(url);
        }}
      />
    );
  }
  return React.createElement(
    'a',
    {
      href: url,
      target: '_blank',
      rel: 'noopener noreferrer',
      style: {
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        height: 44,
        padding: '0 16px',
        borderRadius: 12,
        backgroundColor: '#1DB954',
        color: '#04150B',
        fontSize: 14,
        fontWeight: 700,
        textDecoration: 'none',
        cursor: 'pointer',
      },
    },
    '3. Open Gmail Compose ↗',
  );
}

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

async function copyRichHtmlForGmail(html: string): Promise<'rich' | 'plain'> {
  if (
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    typeof ClipboardItem !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.write === 'function'
  ) {
    try {
      const plainText =
        'Welcome to Hallyu — Your dramas. Your people. Your world. Open: https://hallyuapp.vercel.app';
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/html': new Blob([html], { type: 'text/html' }),
          'text/plain': new Blob([plainText], { type: 'text/plain' }),
        }),
      ]);
      return 'rich';
    } catch {
      // Fall through to plain copy below.
    }
  }
  await Clipboard.setStringAsync(html);
  return 'plain';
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
    needsMigration?: boolean;
    error?: string;
  } | null>(null);
  const didAutoLoadRef = useRef(false);

  const [pendingSend, setPendingSend] = useState<PendingSend | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [sendProgress, setSendProgress] = useState<{ done: number; total: number } | null>(null);
  const [results, setResults] = useState<BatchResult[]>([]);

  const previewHtml = useMemo(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.origin) {
      return buildPromoEmailHtml(window.location.origin);
    }
    return PROMO_EMAIL_HTML;
  }, []);

  const loadAllMemberEmails = useCallback(async (fillField = true) => {
    setLoadingMembers(true);
    try {
      const rows = await adminListMemberEmails();
      const seen = new Set<string>();
      const collected: string[] = [];
      let skippedTest = 0;

      for (const row of rows) {
        const email = row.email.trim().toLowerCase();
        if (!isRealMemberEmail(email)) {
          skippedTest += 1;
          continue;
        }
        if (seen.has(email)) continue;
        seen.add(email);
        collected.push(email);
      }

      if (fillField && collected.length > 0) {
        setRecipientsRaw(collected.join('\n'));
      }
      setMembersLoadMeta({
        loaded: collected.length,
        skippedTest,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not load member emails.';
      if (message === 'MIGRATION_REQUIRED:admin_list_member_emails') {
        setMembersLoadMeta({
          loaded: 0,
          skippedTest: 0,
          needsMigration: true,
          error:
            'Your live Supabase database needs migration 134 (admin_list_member_emails) before the app can read member emails directly (the old user search RPC intentionally returns email: null).',
        });
      } else {
        setMembersLoadMeta({
          loaded: 0,
          skippedTest: 0,
          error: message,
        });
      }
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

  useEffect(() => {
    if (didAutoLoadRef.current) return;
    didAutoLoadRef.current = true;
    void loadAllMemberEmails(true);
  }, [loadAllMemberEmails]);

  const parsed = useMemo(() => parseRecipientEmails(recipientsRaw), [recipientsRaw]);
  const batches = useMemo(() => chunkRecipients(parsed.valid, PROMO_BATCH_SIZE), [parsed.valid]);

  const handleCopyEmails = async (emails: string[], label: string) => {
    if (emails.length === 0) {
      toast.show({ message: 'No valid emails to copy yet', tone: 'danger' });
      return;
    }
    await Clipboard.setStringAsync(emails.join(', '));
    toast.show({ message: `Copied ${label} for Gmail BCC`, tone: 'success' });
  };

  const handleCopyRichEmail = async () => {
    const mode = await copyRichHtmlForGmail(PROMO_EMAIL_HTML);
    toast.show({
      message:
        mode === 'rich'
          ? 'Full designed email copied! Paste (Ctrl+V / Cmd+V) directly into Gmail.'
          : 'HTML source copied to clipboard.',
      tone: 'success',
    });
  };

  const handleCopySubject = async () => {
    await Clipboard.setStringAsync(subject.trim() || PROMO_EMAIL_DEFAULT_SUBJECT);
    toast.show({ message: 'Subject copied', tone: 'success' });
  };

  const handleDownloadHtml = () => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const blob = new Blob([PROMO_EMAIL_HTML], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'welcome-to-hallyu.html';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.show({ message: 'Downloaded welcome-to-hallyu.html', tone: 'success' });
  };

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
    } catch (err) {
      const host =
        Platform.OS === 'web' && typeof window !== 'undefined'
          ? window.location.hostname
          : 'this site';
      setAuthNotice(formatGmailAuthError(err, host));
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
            Welcome to Hallyu campaign — send in normal Gmail (zero pop-ups) or via Google API
          </Text>
        </View>
      </View>

      {/* OPTION 1 — Zero Sign-In (Works instantly in normal Gmail!) */}
      <View style={[styles.card, styles.recommendedCard]}>
        <View style={{ gap: 4 }}>
          <Text variant="caption" style={{ color: colors.success, letterSpacing: 1.2 }}>
            FASTEST · NO SIGN-IN OR POP-UPS NEEDED
          </Text>
          <Text variant="titleSmall">Send in Normal Gmail (already signed in on your phone/PC)</Text>
          <Text variant="bodySmall" tone="secondary">
            Click 1 → paste into Gmail&rsquo;s BCC box. Click 2 → paste directly into the Gmail
            message body (keeps colors, real screenshots, buttons &amp; Awards poster!). Click 3 →
            hit Send.
          </Text>
        </View>

        <View style={styles.actionRow}>
          <Button
            label={
              parsed.valid.length > 0
                ? `1. Copy ${parsed.valid.length} Emails (BCC)`
                : '1. Copy Emails (BCC)'
            }
            variant="secondary"
            icon="people-outline"
            disabled={parsed.valid.length === 0}
            onPress={() => {
              void handleCopyEmails(parsed.valid, `${parsed.valid.length} member emails`);
            }}
          />
          <Button
            label="2. Copy Full Email Design"
            variant="secondary"
            icon="copy-outline"
            onPress={() => {
              void handleCopyRichEmail();
            }}
          />
          <OpenGmailComposeAnchor subject={subject} />
          <Button
            label="Copy Subject"
            variant="ghost"
            size="sm"
            onPress={() => {
              void handleCopySubject();
            }}
          />
          {Platform.OS === 'web' ? (
            <Button
              label="Download HTML"
              variant="ghost"
              size="sm"
              icon="download-outline"
              onPress={handleDownloadHtml}
            />
          ) : null}
        </View>

        {batches.length > 1 ? (
          <View style={styles.batchRow}>
            <Text variant="caption" tone="secondary">
              Copy by batch ({PROMO_BATCH_SIZE}/email):
            </Text>
            {batches.map((b, i) => (
              <Button
                key={i}
                label={`Batch ${i + 1} (${b.length})`}
                variant="ghost"
                size="sm"
                onPress={() => {
                  void handleCopyEmails(b, `batch ${i + 1} (${b.length} emails)`);
                }}
              />
            ))}
          </View>
        ) : null}
      </View>

      {/* Auto-loaded Member Emails & Subject */}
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
              All Member Emails (admin-only loader from auth.users)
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
            <View style={{ gap: 8 }}>
              <InlineNotice text={membersLoadMeta.error} tone="warning" />
              {membersLoadMeta.needsMigration ? (
                <View style={styles.actionRow}>
                  <Button
                    label="Copy 1-Time Supabase SQL"
                    variant="secondary"
                    size="sm"
                    icon="copy-outline"
                    onPress={() => {
                      void Clipboard.setStringAsync(ADMIN_EMAIL_SQL_SNIPPET).then(() => {
                        toast.show({
                          message:
                            'SQL copied! Paste into Supabase SQL Editor → Run, then tap Reload all users.',
                          tone: 'success',
                        });
                      });
                    }}
                  />
                </View>
              ) : null}
            </View>
          ) : membersLoadMeta && membersLoadMeta.loaded > 0 ? (
            <InlineNotice
              tone="success"
              text={`Loaded ${membersLoadMeta.loaded} real member email${
                membersLoadMeta.loaded === 1 ? '' : 's'
              } automatically${
                membersLoadMeta.skippedTest > 0
                  ? ` (${membersLoadMeta.skippedTest} test account${
                      membersLoadMeta.skippedTest === 1 ? '' : 's'
                    } excluded)`
                  : ''
              }.`}
            />
          ) : null}

          <TextField
            value={recipientsRaw}
            onChangeText={setRecipientsRaw}
            multiline
            multilineHeight={125}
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
        </View>
      </View>

      {/* OPTION 2 — Optional Direct In-App Send via Google */}
      <View style={styles.card}>
        <View style={{ gap: 4 }}>
          <Text variant="titleSmall">Optional: Send Directly Inside Admin (Google API)</Text>
          <Text variant="caption" tone="secondary">
            Google keeps browser send-tokens in memory only (they clear when you refresh the tab),
            so this asks once per open tab. If your browser blocks pop-ups or your domain is not
            authorized yet, use the Zero Sign-In Gmail buttons above.
          </Text>
        </View>

        {!isGmailWebSupported ? (
          <Button
            label="Open Web Admin"
            variant="secondary"
            icon="open-outline"
            onPress={() => {
              void Linking.openURL(`${PROMO_APP_URL}/admin?section=email`);
            }}
          />
        ) : isCheckingAuth ? (
          <View style={styles.progressRow}>
            <ActivityIndicator color={colors.accent} size="small" />
            <Text variant="bodySmall" tone="secondary">
              Checking Google session…
            </Text>
          </View>
        ) : needsAuth ? (
          <View style={{ gap: space.x3 }}>
            {authNotice ? <InlineNotice text={authNotice} tone="warning" /> : null}
            <NativeGoogleSignInButton onClick={() => void handleLogin()} loading={isLoggingIn} />
          </View>
        ) : (
          <View style={{ gap: space.x3 }}>
            <View style={styles.connectedBar}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                <Ionicons name="checkmark-circle" size={18} color={colors.success} />
                <View style={{ flex: 1 }}>
                  <Text variant="label" numberOfLines={1}>
                    {user?.email ?? 'Connected Google Account'}
                  </Text>
                  <Text variant="caption" tone="secondary">
                    Connected for this tab session (send-only)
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

            <View style={styles.actionRow}>
              <Button
                label={
                  parsed.valid.length > 0
                    ? `Send via Google (${parsed.valid.length})`
                    : 'Send via Google'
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

            {results.length > 0 ? (
              <View style={{ gap: 6 }}>
                <Text variant="label">Send Results</Text>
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
          </View>
        )}
      </View>

      <InlineNotice
        tone="info"
        text="Before sending to everyone, deploy this web build to hallyuapp.vercel.app so the 3 real screenshots in public/promo/ load inside every Gmail inbox."
      />

      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text variant="titleSmall">Full Email Preview (exact Gmail layout)</Text>
          <Button
            label={showPreview ? 'Hide Preview' : 'Show Preview'}
            variant="ghost"
            size="sm"
            onPress={() => setShowPreview((v) => !v)}
          />
        </View>
        {showPreview ? <EmailHtmlIframePreview html={previewHtml} /> : null}
      </View>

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
                  : `${pendingSend.recipients.length} members across ${pendingBatches.length} BCC batch${
                      pendingBatches.length === 1 ? '' : 'es'
                    }`}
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
  recommendedCard: {
    backgroundColor: '#101A14',
    borderColor: '#1E5438',
  },
  connectedBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.x2,
    paddingHorizontal: space.x3,
    paddingVertical: space.x2,
    backgroundColor: colors.surface2,
    borderRadius: radius.md,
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
  batchRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: '#1E3E2C',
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

import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { colors, fonts, radius, space } from '../../constants/theme';
import { Text } from './Text';

/**
 * Dependency-free Markdown renderer for AI replies.
 *
 * The operator streams real Markdown (headings, bold, italics, inline code, fenced code,
 * bullet/numbered lists and links). Rendering it as a single raw Text node makes replies
 * unreadable, so this walks the source line-by-line and emits native text spans. It is
 * intentionally a small subset: anything it does not understand is shown verbatim rather than
 * dropped, so a malformed reply is still legible.
 */

type Inline = { text: string; bold?: boolean; italic?: boolean; code?: boolean; strike?: boolean; href?: string };

const INLINE_PATTERN = /(\*\*[^*]+\*\*|__[^_]+__|~~[^~]+~~|\*[^*\n]+\*|_[^_\n]+_|`[^`\n]+`|\[[^\]]+\]\([^)]+\))/g;

function parseInline(source: string): Inline[] {
  const out: Inline[] = [];
  let last = 0;
  let match: RegExpExecArray | null;
  INLINE_PATTERN.lastIndex = 0;
  while ((match = INLINE_PATTERN.exec(source)) !== null) {
    if (match.index > last) out.push({ text: source.slice(last, match.index) });
    const token = match[0];
    if (token.startsWith('**') || token.startsWith('__')) {
      out.push({ text: token.slice(2, -2), bold: true });
    } else if (token.startsWith('~~')) {
      out.push({ text: token.slice(2, -2), strike: true });
    } else if (token.startsWith('`')) {
      out.push({ text: token.slice(1, -1), code: true });
    } else if (token.startsWith('[')) {
      const linkMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
      if (linkMatch) out.push({ text: linkMatch[1], href: linkMatch[2] });
      else out.push({ text: token });
    } else {
      out.push({ text: token.slice(1, -1), italic: true });
    }
    last = match.index + token.length;
  }
  if (last < source.length) out.push({ text: source.slice(last) });
  return out;
}

function InlineText({ source, tone, bold }: { source: string; tone?: 'primary' | 'onAccent'; bold?: boolean }) {
  const parts = useMemo(() => parseInline(source), [source]);
  return (
    <Text variant="body" style={{ color: tone === 'onAccent' ? colors.onAccent : colors.textPrimary, fontFamily: bold ? fonts.bold : undefined }}>
      {parts.map((part, index) => {
        if (part.code) {
          return (
            <Text
              key={index}
              variant="body"
              style={{ fontFamily: fonts.medium, backgroundColor: colors.surface2, color: colors.textPrimary }}
            >
              {` ${part.text} `}
            </Text>
          );
        }
        if (part.href) {
          return (
            <Text
              key={index}
              variant="body"
              style={{ color: colors.accent, textDecorationLine: 'underline' }}
              onPress={() => {
                void Linking.openURL(part.href as string).catch(() => undefined);
              }}
            >
              {part.text}
            </Text>
          );
        }
        return (
          <Text
            key={index}
            variant="body"
            style={{
              fontFamily: part.bold ? fonts.bold : part.italic ? fonts.medium : undefined,
              fontStyle: part.italic ? 'italic' : undefined,
              textDecorationLine: part.strike ? 'line-through' : undefined,
              color: tone === 'onAccent' ? colors.onAccent : colors.textPrimary,
            }}
          >
            {part.text}
          </Text>
        );
      })}
    </Text>
  );
}

/** Fenced code block: language label, horizontal scroll for long lines, and a Copy button. */
function CodeBlock({ code, lang }: { code: string; lang: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const copy = () => {
    void Clipboard.setStringAsync(code).then(() => {
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1600);
    });
  };
  return (
    <View style={styles.codeBlock}>
      <View style={styles.codeHeader}>
        <Text variant="caption" tone="secondary" style={{ fontSize: 12 }}>
          {lang || 'code'}
        </Text>
        <Pressable onPress={copy} hitSlop={8} accessibilityRole="button" accessibilityLabel={copied ? 'Copied' : 'Copy code'} style={styles.codeCopy}>
          <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={13} color={colors.textSecondary} />
          <Text variant="caption" tone="secondary" style={{ fontSize: 12 }}>
            {copied ? 'Copied' : 'Copy'}
          </Text>
        </Pressable>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ padding: space.x3 }}>
        <Text variant="caption" style={styles.codeText} selectable>
          {code}
        </Text>
      </ScrollView>
    </View>
  );
}

function splitRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
}

/** Pipe table: header row in bold, cells in a horizontally scrollable grid. */
function Table({ rows, tone }: { rows: string[][]; tone?: 'primary' | 'onAccent' }) {
  const [head, ...rest] = rows;
  const cols = Math.max(...rows.map((r) => r.length));
  // One width per column (from its longest cell) so every row lines up.
  const widths = Array.from({ length: cols }, (_, ci) => {
    const longest = Math.max(...rows.map((r) => (r[ci] ?? '').replace(/[*_`~]/g, '').length));
    return Math.max(80, Math.min(240, longest * 8.5 + space.x3 * 2));
  });
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tableScroll}>
      <View style={styles.table}>
        {[head ?? [], ...rest].map((row, ri) => (
          <View key={ri} style={[styles.tableRow, ri === 0 ? styles.tableHead : null, ri === rows.length - 1 ? { borderBottomWidth: 0 } : null]}>
            {Array.from({ length: cols }, (_, ci) => (
              <View key={ci} style={[styles.tableCell, { width: widths[ci] }]}>
                <InlineText source={row[ci] ?? ''} tone={tone} bold={ri === 0} />
              </View>
            ))}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

/**
 * Renders Markdown. Streaming-safe: an unterminated code fence or a half-written table renders as
 * what it is so far rather than flashing raw syntax.
 */
export function Markdown({ source, tone }: { source: string; tone?: 'primary' | 'onAccent' }) {
  const blocks = useMemo(() => {
    const lines = source.replace(/\r\n/g, '\n').split('\n');
    const rendered: React.ReactNode[] = [];
    const textColor = tone === 'onAccent' ? colors.onAccent : colors.textPrimary;
    let code: string[] | null = null;
    let codeLang = '';
    let bullets: string[] = [];
    let table: string[][] = [];
    let quote: string[] = [];

    const flushBullets = () => {
      if (bullets.length === 0) return;
      rendered.push(
        <View key={`ul-${rendered.length}`} style={styles.list}>
          {bullets.map((item, index) => (
            <View key={index} style={styles.listRow}>
              <Text variant="body" style={{ color: textColor, width: 14 }}>
                {'\u2022'}
              </Text>
              <View style={{ flex: 1 }}>
                <InlineText source={item} tone={tone} />
              </View>
            </View>
          ))}
        </View>,
      );
      bullets = [];
    };
    const flushTable = () => {
      if (table.length === 0) return;
      rendered.push(<Table key={`t-${rendered.length}`} rows={table} tone={tone} />);
      table = [];
    };
    const flushQuote = () => {
      if (quote.length === 0) return;
      rendered.push(
        <View key={`q-${rendered.length}`} style={styles.quote}>
          {quote.map((q, i) => (
            <InlineText key={i} source={q} tone={tone} />
          ))}
        </View>,
      );
      quote = [];
    };
    const flushAll = () => {
      flushBullets();
      flushTable();
      flushQuote();
    };

    for (const raw of lines) {
      const line = raw.trimEnd();
      const fence = /^\s*```\s*([\w+#.-]*)/.exec(line);
      if (fence) {
        if (code) {
          rendered.push(<CodeBlock key={`code-${rendered.length}`} code={code.join('\n')} lang={codeLang} />);
          code = null;
        } else {
          flushAll();
          code = [];
          codeLang = fence[1] ?? '';
        }
        continue;
      }
      if (code) {
        code.push(raw);
        continue;
      }
      // tables: a row of pipes; the |---|---| separator row is skipped
      if (/^\s*\|.*\|\s*$/.test(line)) {
        flushBullets();
        flushQuote();
        if (/^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line)) continue;
        table.push(splitRow(line));
        continue;
      }
      flushTable();
      const q = /^\s*>\s?(.*)$/.exec(line);
      if (q) {
        flushBullets();
        quote.push(q[1] ?? '');
        continue;
      }
      flushQuote();
      const bullet = /^\s*[-*+]\s+(.*)$/.exec(line);
      if (bullet) {
        bullets.push(bullet[1] ?? '');
        continue;
      }
      flushBullets();
      if (line.trim().length === 0) continue;
      if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
        rendered.push(<View key={`hr-${rendered.length}`} style={styles.hr} />);
        continue;
      }
      const heading = /^(#{1,6})\s+(.*)$/.exec(line);
      if (heading) {
        const level = heading[1]!.length;
        rendered.push(
          <Text
            key={`h-${rendered.length}`}
            variant={level === 1 ? 'titleLarge' : level === 2 ? 'title' : 'label'}
            style={{ marginTop: space.x2, color: textColor, fontSize: level >= 3 ? 16 : undefined }}
          >
            {heading[2]}
          </Text>,
        );
        continue;
      }
      const numbered = /^\s*(\d+)\.\s+(.*)$/.exec(line);
      if (numbered) {
        rendered.push(
          <View key={`ol-${rendered.length}`} style={styles.listRow}>
            <Text variant="body" style={{ color: textColor, minWidth: 20 }}>
              {numbered[1]}.
            </Text>
            <View style={{ flex: 1 }}>
              <InlineText source={numbered[2] ?? ''} tone={tone} />
            </View>
          </View>,
        );
        continue;
      }
      rendered.push(<InlineText key={`p-${rendered.length}`} source={line} tone={tone} />);
    }
    flushAll();
    if (code) {
      rendered.push(<CodeBlock key={`code-${rendered.length}`} code={code.join('\n')} lang={codeLang} />);
    }
    return rendered;
  }, [source, tone]);

  return <View style={{ gap: space.x2 }}>{blocks}</View>;
}

const MONO = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'ui-monospace, SFMono-Regular, Menlo, monospace' });

const styles = StyleSheet.create({
  list: { gap: 4 },
  listRow: { flexDirection: 'row', gap: 6, alignItems: 'flex-start' },
  codeBlock: {
    backgroundColor: '#0B0B0D',
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    overflow: 'hidden',
  },
  codeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.x3,
    paddingVertical: 6,
    backgroundColor: colors.surface2,
  },
  codeCopy: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  codeText: { fontFamily: MONO, fontSize: 13, lineHeight: 19, color: colors.textPrimary },
  tableScroll: { marginVertical: 2 },
  table: { borderWidth: StyleSheet.hairlineWidth, borderColor: colors.borderStrong, borderRadius: radius.sm, overflow: 'hidden' },
  tableRow: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.borderSubtle },
  tableHead: { backgroundColor: colors.surface2 },
  tableCell: { paddingHorizontal: space.x3, paddingVertical: space.x2 },
  quote: { borderLeftWidth: 3, borderLeftColor: colors.borderStrong, paddingLeft: space.x3, gap: 2 },
  hr: { height: StyleSheet.hairlineWidth, backgroundColor: colors.borderStrong, marginVertical: space.x2 },
});

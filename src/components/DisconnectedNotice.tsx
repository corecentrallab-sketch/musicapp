/**
 * DisconnectedNotice — the ONE full-page error surface in NoteSnap (owner decision
 * 2026-12-01, recommendation R14; generalised for R15).
 *
 * WHAT IT IS. Every full-page error or dead end renders THIS component: the
 * NoteSnap mark, a headline, one sentence, a real way forward, and a small
 * "Error details" reveal at the bottom that shows the technical line. No surface
 * writes its own error headline any more — R15 moved the wording into props so
 * one message shape (and one place to fix it) covers offline, a score that will
 * not load, a microphone that will not start, a failed sync and a failed
 * recognition.
 *
 * THE OFFLINE COPY IS LOCKED (owner, 2026-12-01) and stays BYTE-IDENTICAL — a
 * guard (`scripts/r15ErrorSurfaces.test.ts`) pins both sentences character for
 * character. It is also the DEFAULT: a surface with nothing to add renders the
 * notice with no props at all and gets exactly the R14 surface:
 *   [the existing NoteSnap mark, static, small]
 *   "NoteSnap is disconnected from the internet"
 *   "To get the best from NoteSnap, connect to the internet."
 *   a small "Error details" reveal at the bottom that shows the technical line.
 *
 * THE RULE THAT MAKES THE GENERALISATION HONEST (R15). A headline may only claim
 * the internet is down when it really is: the locked copy belongs to the OFFLINE
 * case alone (the retailer shell's failed load, the app's own offline start). A
 * microphone that would not start, a score that would not draw and a sync that
 * failed each pass their own sentence — never "disconnected from the internet" —
 * and the guard refuses any other surface's copy that mentions the internet,
 * being offline, or a connection.
 *
 * Deliberately NOT a gif (owner 12-01): motion does not help a dead end, and the
 * same surface has to work on every error page at every density.
 *
 * Props:
 *   • `title` / `body` — this surface's own honest line. Omitted = the locked
 *                        offline copy.
 *   • `detail`  — the technical line behind the reveal (a WebView's description,
 *                 a recorder's message, a sync error). No detail, no reveal: an
 *                 "Error details" button that opens nothing would be a second
 *                 dead end.
 *   • `onRetry` — a real retry. Omitted when there is nothing to retry (no page
 *                 was ever supplied), so the notice never shows a dead button.
 *   • `secondaryLabel` / `onSecondary` — the other honest way out (Cancel, Back
 *                 to library, Continue offline). Both or neither.
 *
 * Design system v1: light surface #F7F5F0, ink #1A1E29 / #4E576B, divider
 * #D9D4C7, anchor #3A4E85 as the one primary pill (white label, 8.05:1), the
 * quiet reveal in #6F7A92, radii 16/24/9999, 44 pt tap targets.
 */
import React from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

/** The existing NoteSnap mark — static, small. No new asset. */
const NOTESNAP_MARK = require('../../assets/icon.png');

/** LOCKED (owner 12-01) — the offline headline. Byte-identical, pinned by the gate. */
export const DISCONNECTED_TITLE = 'NoteSnap is disconnected from the internet';
/** LOCKED (owner 12-01) — the offline body. Byte-identical, pinned by the gate. */
export const DISCONNECTED_BODY =
  'To get the best from NoteSnap, connect to the internet.';
export const DISCONNECTED_DETAILS_LABEL = 'Error details';
export const DISCONNECTED_DETAILS_OPEN_LABEL = 'Hide error details';
export const DISCONNECTED_RETRY_LABEL = 'Try again';

export interface DisconnectedNoticeProps {
  /** This surface's headline. Omitted = the locked offline headline. */
  title?: string;
  /** This surface's one sentence. Omitted = the locked offline sentence. */
  body?: string;
  /** The technical line behind "Error details". Nothing to show = no reveal. */
  detail?: string | null;
  /** A real retry. Omitted when there is nothing to retry. */
  onRetry?: () => void;
  /** The retry pill's label (defaults to "Try again"). */
  retryLabel?: string;
  /** The other honest way out — paired with `onSecondary`. */
  secondaryLabel?: string;
  onSecondary?: () => void;
}

export const DisconnectedNotice: React.FC<DisconnectedNoticeProps> = ({
  title,
  body,
  detail,
  onRetry,
  retryLabel,
  secondaryLabel,
  onSecondary,
}) => {
  const [open, setOpen] = React.useState(false);
  const technical = typeof detail === 'string' ? detail.trim() : '';
  const headline =
    typeof title === 'string' && title.trim().length > 0 ? title : DISCONNECTED_TITLE;
  const sentence =
    typeof body === 'string' && body.trim().length > 0 ? body : DISCONNECTED_BODY;
  const secondary =
    typeof secondaryLabel === 'string' && secondaryLabel.trim().length > 0 && onSecondary
      ? secondaryLabel
      : null;
  return (
    <View style={styles.panel} testID="disconnected-notice">
      <Image
        source={NOTESNAP_MARK}
        style={styles.mark}
        accessibilityIgnoresInvertColors
      />
      <Text style={styles.title} testID="disconnected-notice-title">
        {headline}
      </Text>
      <Text style={styles.body} testID="disconnected-notice-body">
        {sentence}
      </Text>
      {onRetry ? (
        <TouchableOpacity
          style={styles.retry}
          onPress={onRetry}
          accessibilityRole="button"
          accessibilityLabel={retryLabel ?? DISCONNECTED_RETRY_LABEL}
          testID="disconnected-notice-retry"
        >
          <Text style={styles.retryText}>{retryLabel ?? DISCONNECTED_RETRY_LABEL}</Text>
        </TouchableOpacity>
      ) : null}
      {secondary && onSecondary ? (
        <TouchableOpacity
          style={styles.secondary}
          onPress={onSecondary}
          accessibilityRole="button"
          accessibilityLabel={secondary}
          testID="disconnected-notice-secondary"
        >
          <Text style={styles.secondaryText}>{secondary}</Text>
        </TouchableOpacity>
      ) : null}
      {technical ? (
        <TouchableOpacity
          style={styles.reveal}
          onPress={() => setOpen((v) => !v)}
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityLabel={
            open ? DISCONNECTED_DETAILS_OPEN_LABEL : DISCONNECTED_DETAILS_LABEL
          }
          testID="disconnected-notice-details"
        >
          <Text style={styles.revealText}>
            {open ? DISCONNECTED_DETAILS_OPEN_LABEL : DISCONNECTED_DETAILS_LABEL}
          </Text>
        </TouchableOpacity>
      ) : null}
      {technical && open ? (
        <View style={styles.detailBox}>
          <Text style={styles.detailText} selectable testID="disconnected-notice-detail">
            {technical}
          </Text>
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  panel: {
    backgroundColor: '#F7F5F0',
    borderRadius: 24,
    paddingHorizontal: 24,
    paddingVertical: 24,
    alignItems: 'center',
  },
  mark: { width: 56, height: 56, borderRadius: 16, marginBottom: 16 },
  title: {
    color: '#1A1E29',
    fontSize: 17,
    fontWeight: '700',
    lineHeight: 24,
    textAlign: 'center',
    marginBottom: 8,
  },
  body: {
    color: '#4E576B',
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 16,
  },
  retry: {
    minHeight: 44,
    justifyContent: 'center',
    backgroundColor: '#3A4E85',
    borderRadius: 9999,
    paddingHorizontal: 24,
    marginTop: 8,
  },
  retryText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  secondary: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 16,
    marginTop: 4,
  },
  secondaryText: { color: '#4E576B', fontSize: 14, fontWeight: '600' },
  reveal: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 16,
    marginTop: 8,
  },
  revealText: {
    color: '#6F7A92',
    fontSize: 13,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  detailBox: {
    alignSelf: 'stretch',
    backgroundColor: '#EFECE4',
    borderWidth: 1,
    borderColor: '#D9D4C7',
    borderRadius: 16,
    padding: 12,
  },
  detailText: { color: '#4E576B', fontSize: 12, lineHeight: 18 },
});

export default DisconnectedNotice;

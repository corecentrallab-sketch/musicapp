/**
 * DisconnectedNotice — the ONE error surface in NoteSnap (owner decision
 * 2026-12-01, recommendation R14; the same component is what R15 and R23 reuse).
 *
 * Why it exists: the retailer shell showed its header over an empty dark body
 * whenever a load never reported an error — the owner's dead tap (vc66 C7). A
 * failed load is not a blank page: it needs to say what happened, what to do
 * next, and offer a real way forward.
 *
 * The copy is LOCKED (owner, 2026-12-01) — do not paraphrase it:
 *   [the existing NoteSnap mark, static, small]
 *   "NoteSnap is disconnected from the internet"
 *   "To get the best from NoteSnap, connect to the internet."
 *   a small "Error details" reveal at the bottom that shows the technical line.
 *
 * Deliberately NOT a gif (owner 12-01): motion does not help a dead end, and the
 * same surface has to work on every error page at every density.
 *
 * Props:
 *   • `detail`  — the technical line behind the reveal (the WebView's
 *                 description / code / URL). No detail, no reveal: an "Error
 *                 details" button that opens nothing would be a second dead end.
 *   • `onRetry` — a real retry. Omitted when there is nothing to retry (no page
 *                 was ever supplied), so the notice never shows a dead button.
 *
 * Design system v1: light surface #F7F5F0, ink #1A1E29 / #4E576B, divider
 * #D9D4C7, anchor #3A4E85 as the one primary pill (white label, 8.05:1), the
 * quiet reveal in #6F7A92, radii 16/24/9999, 44 pt tap targets.
 */
import React from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

/** The existing NoteSnap mark — static, small. No new asset. */
const NOTESNAP_MARK = require('../../assets/icon.png');

export const DISCONNECTED_TITLE = 'NoteSnap is disconnected from the internet';
export const DISCONNECTED_BODY =
  'To get the best from NoteSnap, connect to the internet.';
export const DISCONNECTED_DETAILS_LABEL = 'Error details';
export const DISCONNECTED_DETAILS_OPEN_LABEL = 'Hide error details';
export const DISCONNECTED_RETRY_LABEL = 'Try again';

export interface DisconnectedNoticeProps {
  /** The technical line behind "Error details". Nothing to show = no reveal. */
  detail?: string | null;
  /** A real retry. Omitted when there is nothing to retry. */
  onRetry?: () => void;
}

export const DisconnectedNotice: React.FC<DisconnectedNoticeProps> = ({
  detail,
  onRetry,
}) => {
  const [open, setOpen] = React.useState(false);
  const technical = typeof detail === 'string' ? detail.trim() : '';
  return (
    <View style={styles.panel} testID="disconnected-notice">
      <Image
        source={NOTESNAP_MARK}
        style={styles.mark}
        accessibilityIgnoresInvertColors
      />
      <Text style={styles.title}>{DISCONNECTED_TITLE}</Text>
      <Text style={styles.body}>{DISCONNECTED_BODY}</Text>
      {onRetry ? (
        <TouchableOpacity
          style={styles.retry}
          onPress={onRetry}
          accessibilityRole="button"
          accessibilityLabel="Try loading the page again"
          testID="disconnected-notice-retry"
        >
          <Text style={styles.retryText}>{DISCONNECTED_RETRY_LABEL}</Text>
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

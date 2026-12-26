/**
 * MelodyExcerptRow — ONE row for a bundled ABC melody excerpt (vc74 P1 #4).
 *
 * Used by My Library (the "Melody excerpts" section) and by Find a Piece (the
 * excerpts a search matches, and the browse list). Both places therefore draw
 * the SAME words from the SAME source: the row's `label` is
 * `excerptLine(countAbcBars(abc))` — "Bundled melody excerpt — 16 bars. Not the
 * whole piece." — derived from the score itself in services/melodyExcerpts.ts.
 *
 * THE RULE: an excerpt is never presented as a full score. There is no copy
 * prop and no full-score badge here; the badge is MELODY_EXCERPT_BADGE and the
 * catalogue's "Sheet music" badge is deliberately not imported. Guarded by
 * `melodyExcerptRowIsLabelledAsExcerpt` in services/melodyExcerpts.ts and
 * `scripts/vc74P4MelodyExcerpts.test.ts`.
 */
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useThemedStyles } from '../services/themeStore';
import { colors, radius, spacing } from '../theme/tokens';
import {
  MELODY_EXCERPT_BADGE,
  type MelodyExcerpt,
} from '../services/melodyExcerpts';

export interface MelodyExcerptRowProps {
  /** THE EXCERPT: its words come from the score-derived row, never a string prop. */
  excerpt: MelodyExcerpt;
  /** The row's one tap — the screen opens the notation editor with `excerpt.id`. */
  onPress: (excerpt: MelodyExcerpt) => void;
}

export const MelodyExcerptRow: React.FC<MelodyExcerptRowProps> = ({
  excerpt,
  onPress,
}) => {
  const { styles, theme } = useThemedStyles(baseStyles);
  return (
    <Pressable
      style={({ pressed }) => [styles.excerptRow, pressed && styles.excerptRowPressed]}
      onPress={() => onPress(excerpt)}
      accessibilityRole="button"
      accessibilityLabel={`${excerpt.title} by ${excerpt.composer} — ${excerpt.label}`}
      testID="melody-excerpt-row"
    >
      <View style={styles.excerptIcon}>
        <Ionicons name="musical-note" size={22} color={theme.accent} />
      </View>
      <View style={styles.excerptBody}>
        <Text style={styles.excerptTitle} numberOfLines={1}>
          {excerpt.title}
        </Text>
        {excerpt.composer.length > 0 ? (
          <Text style={styles.excerptComposer} numberOfLines={1}>
            {excerpt.composer}
          </Text>
        ) : null}
        <Text style={styles.excerptLabel} numberOfLines={2}>
          {excerpt.label}
        </Text>
      </View>
      <Text style={styles.excerptBadge} numberOfLines={1}>
        {MELODY_EXCERPT_BADGE}
      </Text>
    </Pressable>
  );
};

const baseStyles = StyleSheet.create({
  excerptRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s12,
    paddingHorizontal: spacing.s16,
    paddingVertical: spacing.s12,
    backgroundColor: colors.bg.surface,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    marginBottom: spacing.s8,
    minHeight: 44,
  },
  excerptRowPressed: {
    backgroundColor: colors.bg.surfaceTinted,
  },
  excerptIcon: {
    width: 44,
    height: 44,
    borderRadius: radius.card,
    backgroundColor: colors.bg.canvas,
    alignItems: 'center',
    justifyContent: 'center',
  },
  excerptBody: {
    flex: 1,
  },
  excerptTitle: {
    color: colors.text.primary,
    fontSize: 16,
    fontWeight: '600',
  },
  excerptComposer: {
    color: colors.text.secondary,
    fontSize: 13,
    marginTop: 2,
  },
  excerptLabel: {
    color: colors.text.secondary,
    fontSize: 12,
    fontWeight: '600',
    marginTop: spacing.s4,
  },
  excerptBadge: {
    color: colors.text.secondary,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    paddingHorizontal: spacing.s8,
    paddingVertical: spacing.s4,
    overflow: 'hidden',
  },
});

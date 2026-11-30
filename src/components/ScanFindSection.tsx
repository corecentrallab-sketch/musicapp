/**
 * ScanFindSection — THE PANEL UNDER THE CAMERA, FOR A PAGE THAT IS ALREADY YOURS.
 *
 * REWRITTEN BY THE OWNER'S 11-28 / 11-30 DECISIONS (OCR is not a money path; the
 * scanner imports). It used to read the printed words off the photo on device,
 * judge the read against the catalog and offer the read's words as a search. All
 * of that is gone:
 *
 *   • NOTHING IS READ. No recogniser call, no title taken off a photo, no catalog
 *     corroboration, no classifier, no suggestion list built from a read. The
 *     photo is imported and nothing else.
 *   • ONE FIELD, THE USER'S OWN. The only thing that can be searched is a title
 *     the user types — the words they can already read on their own page.
 *   • ONE HAND-OFF. That title goes to the app's ONE search (`FindPieceScreen`,
 *     through the host's `onSearch`), which searches the free public-domain
 *     catalog and then offers the official sheet music from licensed retailers.
 *     A title we do not hold is not a dead end: the search screen's zero-match
 *     state carries the retailers.
 *   • NO CLAIM. No line here says the scan identified the piece, and no retailer
 *     URL is built on this surface — the money path is the search, one tap on.
 *
 * WHY IT IS A COMPONENT: both surviving doors to a scanned page (the scan screen
 * right after a capture, and the viewer for a saved scan) render the same panel,
 * and there is one implementation of it.
 */
import { useThemedStyles } from '../services/themeStore';
import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  SCAN_FIND_NO_TITLE_LINE,
  SCAN_FIND_RETAKE_CTA,
  SCAN_FIND_SALE_POINT_LINE,
  SCAN_FIND_TYPED_HINT,
  SCAN_FIND_TYPED_LABEL,
  SCAN_FIND_TYPED_SEARCH_CTA,
  SCAN_IMPORT_NOTE,
  scanFindActions,
  scanFindQuery,
  scanFindView,
} from '../services/scanFind';

interface ScanFindSectionProps {
  /** The page the user just took, or the one on screen. */
  pageUri: string | null;
  /** Hands the USER'S OWN typed title to the host's ONE search surface. */
  onSearch: (query: string) => void;
  /** Take the photo again. Optional: a saved scan has no camera to return to. */
  onRetake?: () => void;
  /**
   * @deprecated RETIRED WITH THE READ (owner 11-28). Hosts may still pass the
   * photo's kind; nothing on this surface is decided by it any more.
   */
  photoKind?: 'cover' | 'page';
  /**
   * @deprecated RETIRED WITH THE READ (owner 11-28). A read produced suggestions;
   * there is no read, so there are none to open.
   */
  onOpenPiece?: (candidate: any) => void;
  /**
   * @deprecated RETIRED WITH THE READ (owner 11-28). The corpus was the read's
   * yardstick; with no read there is nothing to measure.
   */
  corpus?: readonly unknown[] | null;
  /**
   * @deprecated RETIRED WITH THE READ (owner 11-28). The photo is never read, so
   * there is no automatic step to request.
   */
  autoRead?: boolean;
  /**
   * @deprecated RETIRED WITH THE READ (owner 11-28). Nothing classifies the photo
   * any more, so nothing is reported back.
   */
  onClassified?: (classification: any) => void;
}

export const ScanFindSection: React.FC<ScanFindSectionProps> = ({
  pageUri,
  onSearch,
  onRetake,
}) => {
  const { styles, theme } = useThemedStyles(baseStyles);
  // THE ONE FIELD, and the user's alone. It starts empty on purpose: there is
  // nothing the app could honestly put in it.
  const [text, setText] = useState('');
  const view = scanFindView({ uri: pageUri }, text);
  const actions = scanFindActions(view);
  const typedTitle = text.trim();
  const canSearch = view.canSearch && typedTitle.length > 0;

  /**
   * The single control: search exactly what the field holds, nothing else. The
   * decision is the PURE model's (`scanFindQuery`), so no screen can search a
   * photo's contents by forgetting a check — the field is the only input.
   */
  const submitSearch = useCallback(() => {
    const query = scanFindQuery({ uri: pageUri }, text);
    if (query === null) return;
    onSearch(query);
  }, [pageUri, text, onSearch]);

  return (
    <View style={styles.section}>
      <Text style={styles.rawNote}>{SCAN_IMPORT_NOTE}</Text>

      {view.line ? <Text style={styles.line}>{view.line}</Text> : null}

      {actions.offerTypedSearch ? (
        <>
          <Text style={styles.fieldLabel}>{view.fieldLabel}</Text>
          <TextInput
            style={styles.field}
            value={text}
            onChangeText={setText}
            placeholder={SCAN_FIND_TYPED_LABEL}
            placeholderTextColor={theme.subtext}
            autoCorrect={false}
            autoCapitalize="words"
            returnKeyType="search"
            onSubmitEditing={submitSearch}
            accessibilityLabel={view.fieldLabel}
          />
          <Text style={styles.hint}>{SCAN_FIND_TYPED_HINT}</Text>
          {!canSearch ? <Text style={styles.hint}>{SCAN_FIND_NO_TITLE_LINE}</Text> : null}
          <Pressable
            style={({ pressed }) => [
              styles.findBtn,
              !canSearch && styles.disabled,
              pressed && styles.pressed,
            ]}
            onPress={submitSearch}
            disabled={!canSearch}
            accessibilityRole="button"
            accessibilityLabel={SCAN_FIND_TYPED_SEARCH_CTA}
          >
            <Text style={styles.findBtnText}>{SCAN_FIND_TYPED_SEARCH_CTA}</Text>
            {/* The words it will actually search — never a control that searches
                something the user cannot see. */}
            {canSearch ? (
              <Text style={styles.searchWordsBold} numberOfLines={2}>
                {typedTitle}
              </Text>
            ) : null}
          </Pressable>
          <Text style={styles.hint}>{SCAN_FIND_SALE_POINT_LINE}</Text>
        </>
      ) : null}

      {actions.offerRetake && onRetake ? (
        <Pressable
          style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressed]}
          onPress={onRetake}
          accessibilityRole="button"
          accessibilityLabel={SCAN_FIND_RETAKE_CTA}
        >
          <Text style={styles.secondaryBtnText}>{SCAN_FIND_RETAKE_CTA}</Text>
        </Pressable>
      ) : null}
    </View>
  );
};

const baseStyles = StyleSheet.create({
  section: { marginTop: 14, gap: 6 },
  rawNote: { color: '#8a8ab0', fontSize: 12, lineHeight: 17 },
  hint: { color: '#a0a0b8', fontSize: 12, lineHeight: 17 },
  /* v40 fix B — THE FIELD'S CONTRAST. Every colour on this card is a PALETTE
     literal now, on purpose: the field used to sit on `#0f1630`, which the light
     palette does not know, so in light mode the field kept its dark fill while its
     own text colour was re-mapped to the dark ink token — the owner's
     "dark-on-dark" reading. `#16213e` is the palette's `surface` (dark navy in
     dark mode, paper-white in light) and `#eaeaff` its `text`, so the field is
     legible in BOTH modes by construction rather than by luck. */
  line: { color: '#eaeaff', fontSize: 13, lineHeight: 19 },
  fieldLabel: { color: '#eaeaff', fontSize: 13, fontWeight: '700', marginTop: 6 },
  field: {
    backgroundColor: '#16213e',
    borderColor: '#0f3460',
    borderWidth: 1,
    borderRadius: 8,
    color: '#eaeaff',
    fontSize: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  findBtn: {
    backgroundColor: '#16213e',
    borderColor: '#0f3460',
    borderWidth: 1,
    borderRadius: 10,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
    paddingHorizontal: 16,
  },
  findBtnText: { color: '#eaeaff', fontSize: 14, fontWeight: '700' },
  /* The secondary control (retake): outlined, so the ONE filled control on the
     page is the search the user asked for. */
  secondaryBtn: {
    backgroundColor: 'transparent',
    borderColor: '#4ecdc4',
    borderWidth: 1,
    borderRadius: 10,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
    paddingHorizontal: 16,
  },
  secondaryBtnText: { color: '#4ecdc4', fontSize: 14, fontWeight: '700' },
  /* THE WORDS THE CONTROL WILL SEARCH, IN BOLD. The owner's report (v44 #59): the
     search box "showed nothing in bold" — the words sat in the field above and the
     control said only its own label, so the one thing that mattered was invisible
     at the point of tap. It is printed here, in the palette's own `text` token so
     it stays legible in BOTH modes (v40 fix B's rule). */
  searchWordsBold: {
    color: '#eaeaff',
    fontSize: 14,
    fontWeight: '800',
    marginTop: 4,
  },
  disabled: { opacity: 0.4 },
  pressed: { opacity: 0.7 },
});

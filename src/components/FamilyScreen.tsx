/**
 * FamilyScreen — the pushed family screen for one of the five style families
 * (v45 slice 3b, owner-ratified all-genres scope 2026-10-26).
 *
 * ONE screen, five honest states. Everything it renders comes from
 * `familyScreenModel()` in services/genreFamilies.ts (pure, tier1-tested):
 *
 *   • a family with free scores (Classical) leads with the free library and
 *     keeps the official editions one row below it;
 *   • a family with NO free scores leads with the SALE: one headline, the live
 *     official-editions search for this style as the page's ONE full-width
 *     button, and the free library demoted to a quiet line under it (F4, vc66 —
 *     the money row was already first, but it was buried inside three
 *     free-library statements and styled as a peer card). The official-editions
 *     URL is built by the app's own affiliate URL builder (Sheet Music Direct,
 *     id 67650) and opened in the shared in-app shell on an explicit tap only.
 *     Never an auto-redirect (owner rule 08-24).
 *
 * ZERO DEAD ENDS: every family lands here, the first row of an empty family's
 * screen is a live retailer search, and the free library is always the row
 * underneath it — DEMOTED, never removed, so a learner is never turned away and
 * an empty family is a revenue surface rather than a gap. The retailer is never
 * named before the tap; the rows say "official sheet music" (design sheet 7
 * §"No retailer naming").
 */
import { useThemedStyles } from '../services/themeStore';
import React, { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { AFFILIATE_DISCLOSURE } from '../services/v471bMoneyCta';
import { PurchaseWebView } from './PurchaseWebView';
import { useHardwareBack } from '../hooks/useHardwareBack';
import {
  DISCOVER_LAYOUT,
  FAMILY_FOOTER_TEST_ID,
  eraChipLabel,
  eraChipsRenderInTile,
  familyById,
  familyScreenModel,
  type EraCounts,
  type FamilyId,
} from '../services/genreFamilies';

export interface FamilyScreenProps {
  /** Which family was tapped. */
  family: FamilyId;
  /** The catalog's real total, or null until it is known. Never a constant. */
  freeCount: number | null;
  /** Per-era counts derived from real rows, or null (then no numbers render). */
  eraCounts: EraCounts | null;
  /** Back to whoever opened this screen (its header chevron and Android BACK). */
  onClose: () => void;
  /**
   * "Browse what is free now" → the FREE SCORES browse on the Discover surface
   * (the catalog list), NOT the personal Library tab.
   *
   * v46 defect (owner 10-28): this row was handed HomeScreen's
   * `navigate('Library')`, so a user asking for the free public-domain scores was
   * dropped into their own saved library — a different screen holding none of
   * what the row promises. The handler the Discover surface passes now clears the
   * family and the query and lands on the catalog list in place; this screen only
   * renders the row and calls it, so the destination is decided in ONE place.
   */
  onBrowseFreeScores: () => void;
}

export const FamilyScreen: React.FC<FamilyScreenProps> = ({
  family,
  freeCount,
  eraCounts,
  onClose,
  onBrowseFreeScores,
}) => {
  const { styles } = useThemedStyles(baseStyles);
  // The retailer URL the user tapped. Tap-driven only: this is the ONLY writer,
  // so no code path can redirect the user to a store on its own (owner 08-24).
  const [retailerUrl, setRetailerUrl] = useState<string | null>(null);
  const handleOpenRetailer = useCallback((url: string) => {
    setRetailerUrl(url);
  }, []);
  const handleCloseRetailer = useCallback(() => {
    setRetailerUrl(null);
  }, []);

  // Android hardware BACK (in-place flow — owner bug class 09-23): unwind the
  // purchase shell first, then this screen. Guarded by backExitContract.
  useHardwareBack(() => {
    if (retailerUrl) {
      handleCloseRetailer();
      return true;
    }
    onClose();
    return true;
  });

  const entry = familyById(family);
  // An unknown id is neither a crash nor a blank body: the screen renders its
  // header (with the BACK affordance) and nothing else, so BACK always works.
  if (!entry) {
    return (
      <View style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Back"
            hitSlop={8}
          >
            <Text style={styles.backText}>‹ Back</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }
  const model = familyScreenModel(entry, { freeCount, eraCounts });
  // In the 'equal' layout the era fold lives one tap deeper — here — so the chips
  // are not lost when the Classical tile has no room for them.
  const showEraChips = model.eraChips.length > 0 && !eraChipsRenderInTile(DISCOVER_LAYOUT);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={8}
        >
          <Text style={styles.backText}>‹ Back</Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>{model.title}</Text>
        <Text style={styles.subtitle}>{model.subtitle}</Text>

        {model.hasFreeScores ? (
          /* A family WITH free scores: the honest state card, unchanged. */
          <View style={styles.stateCard}>
            <Text style={styles.stateEyebrow}>{model.stateEyebrow}</Text>
            <Text style={styles.stateTitle}>{model.stateTitle}</Text>
            <Text style={styles.stateBody}>{model.stateBody}</Text>
            {showEraChips ? (
              <View style={styles.eraRow}>
                {model.eraChips.map((era) => (
                  <View key={era.id} style={styles.eraChip}>
                    <Text style={styles.eraChipText}>{eraChipLabel(era.id, eraCounts)}</Text>
                  </View>
                ))}
              </View>
            ) : null}
          </View>
        ) : (
          /* F4 (vc66): a family with NO free scores leads with the SALE. One
             headline — the sale's eyebrow and a buy-facing line — and no body
             paragraph: the honest limit is the footnote under the money row.
             The three free-library statements that used to sit here are what
             buried the live money row the owner could not find. */
          <View style={styles.saleHead}>
            <Text style={styles.saleEyebrow}>{model.stateEyebrow}</Text>
            <Text style={styles.saleHeadline}>{model.stateTitle}</Text>
          </View>
        )}

        {/* THE ROWS, in the model's order: for a family with no free scores the
            MONEY row is first (and is the page's one full-width button, with the
            free library demoted to a quiet line under it); for Classical the
            free library leads and the money row keeps its card. */}
        {model.rows.map((row) => {
          const isMoney = row.kind === 'money';
          const url = row.url;
          // The page's ONE primary action. Only the money row can be a button:
          // a free browse is not a purchase, so the library row keeps its card
          // in Classical and drops to a text row in an empty family.
          const isButton = isMoney && row.emphasis === 'primary';
          const isQuiet = !isMoney && row.emphasis === 'quiet';
          return (
            <React.Fragment key={row.kind}>
              <TouchableOpacity
                style={[
                  styles.row,
                  isButton ? styles.moneyButton : isMoney ? styles.moneyRow : isQuiet ? styles.quietRow : styles.freeRow,
                ]}
                activeOpacity={0.7}
                onPress={() => (isMoney && url ? handleOpenRetailer(url) : onBrowseFreeScores())}
                accessibilityRole="button"
                accessibilityLabel={`${row.label} — ${row.hint}`}
                testID={isMoney ? 'family-money-row' : 'family-free-row'}
              >
                {isButton ? null : <Text style={styles.rowGlyph}>{isMoney ? '🛍' : '📚'}</Text>}
                <View style={styles.rowText}>
                  <Text
                    style={[
                      styles.rowLabel,
                      isMoney && !isButton && styles.moneyRowLabel,
                      isButton && styles.moneyButtonLabel,
                      isQuiet && styles.quietRowLabel,
                    ]}
                  >
                    {row.label}
                  </Text>
                  <Text
                    style={[
                      styles.rowHint,
                      isButton && styles.moneyButtonHint,
                      isQuiet && styles.quietRowHint,
                    ]}
                    numberOfLines={2}
                  >
                    {row.hint}
                  </Text>
                </View>
                <Text style={[styles.rowChevron, isButton && styles.moneyButtonChevron]}>›</Text>
              </TouchableOpacity>
              {/* v47.1 Part B item 3: the family money row IS an affiliate action,
                  so the disclosure travels with it — a sibling OUTSIDE the
                  pressable, never a child (machine-checked). */}
              {isMoney ? (
                <Text style={styles.moneyDisclosure}>{AFFILIATE_DISCLOSURE}</Text>
              ) : null}
            </React.Fragment>
          );
        })}

        {/* An empty family's ONE footnote: the honest limit, now below the money
            row where it reads as a limit. A populated family keeps the derived
            footer line ("Free scores today: 1 of 5 style families"). */}
        <Text style={styles.footer} testID={FAMILY_FOOTER_TEST_ID}>
          {model.footnote ?? model.footer}
        </Text>
      </ScrollView>

      {/* The retailer's own search page, in the shared in-app shell (Modal root,
          BACK / "← Back to NoteSnap" return HERE). Tap-only, never on mount. */}
      <PurchaseWebView
        url={retailerUrl}
        title={`Official sheet music · ${model.title}`}
        searchQuery={entry.q}
        onClose={handleCloseRetailer}
      />
    </View>
  );
};

const baseStyles = StyleSheet.create({
  moneyDisclosure: { fontSize: 11, color: '#8a8aa3', lineHeight: 15, marginTop: 12 },
  container: {
    flex: 1,
    backgroundColor: '#1a1a2e',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 60,
    paddingBottom: 4,
  },
  backBtn: {
    marginRight: 12,
  },
  backText: {
    color: '#e94560',
    fontSize: 16,
    fontWeight: '600',
  },
  content: {
    paddingHorizontal: 20,
    paddingBottom: 40,
  },
  title: {
    color: '#ffffff',
    fontSize: 20,
    fontWeight: '700',
    marginTop: 8,
  },
  subtitle: {
    color: '#a0a0b8',
    fontSize: 12,
    lineHeight: 17,
    marginTop: 8,
  },
  stateCard: {
    backgroundColor: '#16213e',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#0f3460',
    padding: 16,
    marginTop: 16,
  },
  stateEyebrow: {
    color: '#a0a0b8',
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 1.2,
    marginBottom: 8,
  },
  stateTitle: {
    color: '#ffffff',
    fontSize: 14.5,
    fontWeight: '700',
  },
  stateBody: {
    color: '#a0a0b8',
    fontSize: 11.5,
    lineHeight: 17,
    marginTop: 6,
  },
  // ── the empty family's ONE headline (F4, vc66) ────────────────────────────
  // No card, no body paragraph: the sale's eyebrow and a buy-facing line, so the
  // page opens on the offer instead of on three statements about the free
  // library it does not have.
  saleHead: {
    marginTop: 20,
  },
  saleEyebrow: {
    color: '#a0a0b8',
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 1.2,
    marginBottom: 8,
  },
  saleHeadline: {
    color: '#ffffff',
    fontSize: 19,
    fontWeight: '700',
    lineHeight: 25,
  },
  eraRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 12,
  },
  eraChip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#0f3460',
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  eraChipText: {
    color: '#cfe9ff',
    fontSize: 9.5,
    fontWeight: '600',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 14,
    marginTop: 12,
  },
  // Money row: the brand rose edge carries the one sale (design sheet 7). The
  // FILL stays the ordinary card token so the two themes remap it correctly
  // (`#2a1c2c` would not be remapped, and white-on-plum would invert to
  // dark-on-dark in the light theme).
  moneyRow: {
    backgroundColor: '#16213e',
    borderColor: '#e94560',
  },
  // ── THE ONE BUTTON (F4, vc66) ─────────────────────────────────────────────
  // For a family with no free scores the money row is the page's primary
  // action: a full-width button on the design system's anchor `#3A4E85`
  // (white-on-anchor is 8.05:1), 16 radius, a 48 pt-tall target — not a peer
  // card with a crimson edge. The free library keeps its way out underneath it
  // as a quiet line (`quietRow`), never as a second button.
  moneyButton: {
    backgroundColor: '#3A4E85',
    borderWidth: 0,
    borderRadius: 16,
    paddingHorizontal: 18,
    paddingVertical: 16,
    marginTop: 16,
    minHeight: 48,
  },
  moneyButtonLabel: {
    color: '#ffffff',
    fontSize: 15.5,
    fontWeight: '700',
  },
  moneyButtonHint: {
    color: 'rgba(255,255,255,0.82)',
    fontSize: 11.5,
    lineHeight: 16,
    marginTop: 3,
  },
  moneyButtonChevron: {
    color: 'rgba(255,255,255,0.9)',
  },
  // Free row: the ordinary card fill + hairline — an action, not a badge.
  freeRow: {
    backgroundColor: '#16213e',
    borderColor: '#0f3460',
  },
  // The DEMOTED free row of an empty family: no card, no fill, no border — one
  // line of text under the button, still a 44 pt target and still a live route
  // into the free library (never removed: the guard requires both rows).
  quietRow: {
    backgroundColor: 'transparent',
    borderWidth: 0,
    paddingHorizontal: 2,
    paddingVertical: 10,
    marginTop: 8,
    minHeight: 44,
  },
  quietRowLabel: {
    color: '#a0a0b8',
    fontSize: 12.5,
    fontWeight: '600',
  },
  quietRowHint: {
    color: '#6c6c8a',
    fontSize: 11,
    lineHeight: 15,
    marginTop: 2,
  },
  rowGlyph: {
    fontSize: 16,
    marginRight: 12,
  },
  rowText: {
    flex: 1,
    marginRight: 8,
  },
  rowLabel: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
  },
  moneyRowLabel: {
    color: '#ff8fa3',
  },
  rowHint: {
    color: '#a0a0b8',
    fontSize: 11.5,
    lineHeight: 16,
    marginTop: 3,
  },
  rowChevron: {
    color: '#6c6c8a',
    fontSize: 20,
    fontWeight: '700',
  },
  footer: {
    color: '#6c6c8a',
    fontSize: 11,
    marginTop: 18,
    textAlign: 'center',
  },
});

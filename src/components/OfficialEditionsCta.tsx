/**
 * OfficialEditionsCta — THE money CTA on a page that has NO hosted score
 * (v47.1 Part B, items 1 + 2 + 3).
 *
 * One full-width primary action, alone in its own block, directly under the
 * page's action row — the position a thumb reaches without scrolling past the
 * page furniture. Every decision (which label, which URL, whether it renders at
 * all) comes from `services/v471bMoneyCta.ts`, which is unit-tested; this file
 * owns only the pixels and the tap.
 *
 * WHY IT IS A SEPARATE BLOCK AND NOT A ROW CHILD (the #199 / v46 red-bar class):
 * `styles.actions` on the piece page is a `flexDirection: 'row'`. A primary
 * money CTA sharing that row with the Share button is squeezed to its padding
 * minimum the moment a third, intrinsically-sized child lands beside it — the
 * accent pill collapses to a 32dp sliver with its label clipped to nothing.
 * This block is `alignSelf: 'stretch'`, a COLUMN, and holds exactly TWO
 * pressables — the two retailer doors (VC74 P1 #20: the Sheet Music Direct pill
 * and the quieter Virtual Sheet Music row, grouped in ONE sale block, never a
 * third control). `moneyCtaBlockIsFullWidth()` + `moneyCtaBlockHasNoRowSibling()`
 * fail the gate if either property is lost.
 *
 * HONEST COPY: the disclosure at the foot of the block is the shared
 * `AFFILIATE_DISCLOSURE` constant — commission, no extra cost, opens in the
 * in-app browser. No urgency, no "recommended by", no claim the retailer's page
 * is ours.
 */
import { useThemedStyles } from '../services/themeStore';
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { colors } from '../theme/tokens';
import {
  AFFILIATE_DISCLOSURE,
  resolveUnscoredMoneyCta,
} from '../services/v471bMoneyCta';
import { VSM_FALLBACK_LABEL, vsmFallbackUrl } from '../services/vsmFallbackDoor';
import {
  PARTNER_STORE_CTA,
  PARTNER_STORE_FORMATS,
} from '../services/partnerStore';

interface OfficialEditionsCtaProps {
  /** The piece's own title — used verbatim in the retailer search pre-fill. */
  title: string;
  /** The piece's own composer — the disambiguating half of the pre-fill. */
  composer?: string | null;
  /** The row's own licensed retailer page, when the catalog carries one. */
  purchaseUrl?: string | null;
  /**
   * THE SECOND RETAILER DOOR (audit F2): the row's own backend-built Virtual
   * Sheet Music search (`affiliate_fallback_url`), shown as a quieter line under
   * the primary CTA because Sheet Music Direct does not stock ~37% of the
   * catalogue. Validated by `vsmFallbackUrl()` — a URL that has lost
   * `af=notesnap` renders NO line at all.
   */
  fallbackUrl?: string | null;
  /** Opens the retailer in the page's shared in-app browser shell. Tap only. */
  onOpen: (url: string) => void;
}

export const OfficialEditionsCta: React.FC<OfficialEditionsCtaProps> = ({
  title,
  composer,
  purchaseUrl,
  fallbackUrl,
  onOpen,
}) => {
  const { styles } = useThemedStyles(baseStyles);
  const cta = resolveUnscoredMoneyCta({ title, composer, purchaseUrl });
  // The second door resolves to null unless it is https, on the VSM host, and
  // still carries our signed parameter — never a link that pays nobody.
  const fallback = vsmFallbackUrl(fallbackUrl);
  // No destination → no block. Never a disabled button, never a placeholder.
  if (cta.kind === 'none' || !cta.url) return null;
  const url = cta.url;
  return (
    <View style={styles.moneyCtaBlock}>
      <TouchableOpacity
        style={styles.moneyCtaBtn}
        onPress={() => onOpen(url)}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel={PARTNER_STORE_CTA}
        accessibilityHint="Opens the licensed retailer inside NoteSnap"
      >
        {/* VC73 P2 — THE OWNER'S CTA, verbatim: "Get sheet music". The label is
            the partner-store constant, not a local string, so the page's card,
            its CTA and the guard that checks them cannot drift apart. */}
        <Text style={styles.moneyCtaBtnText}>{PARTNER_STORE_CTA}</Text>
        {cta.query ? (
          <Text style={styles.moneyCtaQuery} numberOfLines={1}>
            “{cta.query}”
          </Text>
        ) : null}
      </TouchableOpacity>
      {/*
        THE SECOND RETAILER DOOR — a quiet text line, not a second accent pill.
        VC74 P1 #20: it is GROUPED with the pill in the SAME sale block, so a
        page with no hosted score offers both retailers in one place instead of
        a small print paragraph wedged between them. It is the second door, not
        a second primary CTA: no fill, no border, a quieter word. Same `onOpen`
        as the button above, so it lands in the page's one in-app shell and
        inherits its offline/error notices. No URL → no line at all.
      */}
      {fallback ? (
        <TouchableOpacity
          style={styles.vsmFallbackBtn}
          onPress={() => onOpen(fallback)}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel={VSM_FALLBACK_LABEL}
          accessibilityHint="Searches Virtual Sheet Music inside NoteSnap"
        >
          <Text style={styles.vsmFallbackText}>{VSM_FALLBACK_LABEL}</Text>
        </TouchableOpacity>
      ) : null}
      {/* THE SMALL PRINT COMES AFTER BOTH DOORS (VC74 P1 #20): it no longer
          interrupts the sale flow, and it is still OUTSIDE every tap target.
          Its previous JSX element sibling is still the primary pressable, which
          the placement gate pins. The format cue follows it. */}
      <Text style={styles.moneyCtaDisclosure}>{AFFILIATE_DISCLOSURE}</Text>
      {/* The format/edition cues the brief asks for (digital/printable, sold by
          our partner stores) — OUTSIDE the tap target, like the disclosure. */}
      <Text style={styles.moneyCtaFormats}>{PARTNER_STORE_FORMATS}</Text>
    </View>
  );
};

const baseStyles = StyleSheet.create({
  // FULL-WIDTH BLOCK: stretched to the page column, a COLUMN layout, no flex.
  moneyCtaBlock: {
    alignSelf: 'stretch',
    marginHorizontal: 20,
    marginTop: 14,
  },
  // THE ONE primary control in this block, and it fills it.
  // VC73: the pill fills with `brand.anchor` (#C2233C, white label 5.83:1). It was
  // crimson #e94560, i.e. the RECORD CUE's colour carrying a 16 pt white label at
  // 3.83:1 — the exact combination design-system-v1.md §1 bans.
  moneyCtaBtn: {
    alignSelf: 'stretch',
    backgroundColor: colors.brand.anchor,
    borderRadius: 12,
    paddingVertical: 15,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  moneyCtaBtnText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
  moneyCtaQuery: {
    color: '#ffe3e8',
    fontSize: 12,
    marginTop: 3,
    textAlign: 'center',
  },
  moneyCtaDisclosure: {
    color: '#8a8aa3',
    fontSize: 11,
    lineHeight: 15,
    marginTop: 8,
  },
  /* The format/edition cue (VC73 P2): what the tap buys and from whom. Outside
     the button, above the disclosure, so neither line is part of the tap target. */
  moneyCtaFormats: {
    color: '#8a8aa3',
    fontSize: 11,
    lineHeight: 15,
    marginTop: 8,
  },
  // THE SECOND RETAILER DOOR — quieter than the pill above it: no fill, no
  // border, the anchor colour on the page surface, a full 44 pt tap target.
  // It now lives INSIDE `moneyCtaBlock`, which already carries the page gutter,
  // so it adds no horizontal margin of its own.
  vsmFallbackBtn: {
    alignSelf: 'stretch',
    marginTop: 6,
    minHeight: 44,
    paddingVertical: 10,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  vsmFallbackText: {
    color: colors.brand.anchor,
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
});

export default OfficialEditionsCta;

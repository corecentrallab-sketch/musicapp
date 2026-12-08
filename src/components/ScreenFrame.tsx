/**
 * ScreenFrame — THE ONE SCREEN FRAME WITH THE FOOTER BAND BUILT IN (vc69, D).
 *
 * WHY THIS EXISTS. The owner reported the same defect three times: live text
 * sitting under the media/footer bar. vc68 step 5 (S5) named three surfaces —
 * the take screen's "e.g. bars 12–16, the run at the end" placeholder, the
 * reader's "Reading, transposing, saving and sharing are free through launch",
 * and the last staff of the hum score. Each earlier round patched one screen
 * with a bigger `paddingBottom` on its scroller, which is why it came back: on
 * an edge-to-edge Android window the system navigation bar is painted OVER the
 * app, so CONTENT padding only helps at the very end of a scroll, and never
 * helps at all for a view docked to the bottom of the screen.
 *
 * THE INVARIANT, IN ONE PLACE. A screen's root is this frame. The frame insets
 * the VIEWPORT by the device's bottom inset (`screenFrameBottomInset`), so:
 *
 *   • no scrollable content can be drawn inside the footer band — the viewport
 *     itself stops above it, at every scroll position;
 *   • anything docked at the bottom of the frame (the reader's sticky footer)
 *     is laid out above the band, not under it;
 *   • a screen cannot forget, because there is nothing to remember: it renders
 *     its whole body inside the frame and gets the reservation for free.
 *
 * Patch the primitive, not the three screens — that is the whole point.
 *
 * The arithmetic lives in `services/tabBarLayout.ts` (pure, no React Native
 * imports) so the tier1 gate compiles and asserts it. `scripts/vc69FooterBand
 * .test.ts` source-scans this file and the three surfaces; removing the
 * `paddingBottom` here turns it red.
 */
import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { screenFrameBottomInset } from '../services/tabBarLayout';

export interface ScreenFrameProps {
  children?: React.ReactNode;
  /** The screen's own root style. Never carries the bottom inset — this frame owns it. */
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export const ScreenFrame: React.FC<ScreenFrameProps> = ({ children, style, testID }) => {
  const insets = useSafeAreaInsets();
  return (
    <View
      testID={testID}
      style={[styles.frame, { paddingBottom: screenFrameBottomInset(insets.bottom) }, style]}
    >
      {children}
    </View>
  );
};

const styles = StyleSheet.create({
  frame: {
    flex: 1,
  },
});

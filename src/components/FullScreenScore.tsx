/**
 * FullScreenScore — THE ONE FULL-SCREEN SCORE WINDOW (v43 fix batch, slice 3,
 * item E). Every notation surface in the app draws its score inside a card; this
 * is the card, full bleed.
 *
 * PRESENTATION ONLY, AND THAT IS A RULE, NOT A STYLE CHOICE. The children are the
 * SAME element the surface already renders — same notation, same ink, same paper,
 * same page index — so opening and closing this window cannot change what the
 * user is looking at. It owns no score state at all (there is deliberately no
 * state in this file): a second copy of the score would be a second thing to keep
 * transposed, paged and cleaned in step with the first, and the first divergence
 * would be invisible until a user saw the wrong key in full screen.
 *
 * ANDROID BACK. The modal carries `onRequestClose`, which is what makes BACK close
 * the expander ALONE and leave the screen underneath exactly as it was
 * (services/modalBackContract.ts source-scans every `<Modal>` in src/ and fails
 * the gate without it).
 *
 * LANDSCAPE. A phone held sideways is a genuinely wide staff, which is the whole
 * point of a full-screen reading view, so the window LOCKS to a both-ways lock
 * while it is open and puts back the lock it found when it closes
 * (`services/scoreWindow.scoreWindowOrientationPlan`). It does not UNLOCK: an
 * unlock hands the decision back to the device's auto-rotate setting, which is off
 * on a phone that has been locked upright — and App.tsx locks phones to portrait
 * itself at startup — so "unlock" was a no-op on the owner's handset (v65 F2). A
 * failure to talk to the orientation service is swallowed: reading a score must
 * never fail because a rotation could not be arranged.
 *
 * AND IT TELLS THE RENDERER WHERE IT IS (v66 F1/F3). The element handed in was
 * built for a card and carries a fixed-width reader drawing, so the window provides
 * `ScoreWindowContext` and `AbcScoreView` lays the score out for this box instead.
 */
import React, { useEffect, useRef } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ScreenOrientation from 'expo-screen-orientation';
import { useThemedStyles } from '../services/themeStore';
import { SCORE_EXPAND_CLOSE_LABEL, fullScreenScoreBox } from '../services/scoreExpand';
import { SCORE_WINDOW_RESTORE_LOCK, scoreWindowOrientationPlan } from '../services/scoreWindow';
import type { OrientationLockName } from '../services/orientationLockNames';
import { orientationLockName } from '../services/orientationLockNames';
import { screenChrome } from '../services/landscapeLayout';
import { ScoreWindowContext } from './scoreWindowContext';
// ── R15: THE ONE ERROR SURFACE ────────────────────────────────────────────────
// The window is handed the surface's own renderer, so a score that fails to draw
// reports inside `AbcScoreView` and lands here already converted. What the window
// owns is its own dead end: opened with no score at all it was a full-screen dark
// rectangle with a title and a ✕ — a page that says nothing.
import { DisconnectedNotice } from './DisconnectedNotice';
import { SCORE_WINDOW_EMPTY } from '../services/errorSurfaces';

/**
 * THE BOX THIS WINDOW GIVES THE RENDERER, on this device. Every surface computes
 * the same number through the same call, so the modal can never be a different
 * size in two places — and the math stays in the pure module
 * (services/scoreExpand.fullScreenScoreBox), where the gate can assert it.
 */
export function useFullScreenScoreBox(): number {
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  return fullScreenScoreBox({
    windowHeight: window.height,
    topInset: insets.top,
    bottomInset: insets.bottom,
  });
}

export interface FullScreenScoreProps {
  /** Whether the window is open. The surface owns this (it also owns the renderer it shows). */
  visible: boolean;
  /** Close it. Called by the ✕ and by Android BACK. */
  onClose: () => void;
  /** The work's name, for the header. */
  title?: string | null;
  /** The derived second line ("Transposed · Am → Bm"), or null for no chip. */
  subtitle?: string | null;
  /**
   * ── FULL BLEED (vc74, owner device pass) ──────────────────────────────────
   * For a surface whose content IS the page — a scanned score photo — the
   * window hands the WHOLE screen to it: no header bar above the music, no
   * safe-area bands. The close control does not go away with the header: it
   * floats over the content at the top-right, still 44×44 dp, still the same
   * `SCORE_EXPAND_CLOSE_LABEL`, still the same testID, so it stays reachable
   * over a white page and a dark one alike.
   *
   * The notation surfaces leave this false: their header carries the work's
   * name and the transposition chip, which are part of reading them.
   */
  immersive?: boolean;
  /** THE SURFACE'S OWN RENDERER ELEMENT — handed in, never rebuilt here. */
  children?: React.ReactNode;
}

export const FullScreenScore: React.FC<FullScreenScoreProps> = ({
  visible,
  onClose,
  title,
  subtitle,
  immersive = false,
  children,
}) => {
  const { styles, theme } = useThemedStyles(baseStyles);
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  /**
   * ── R24: THE WINDOW SURVIVES A SHORT BOX (owner 12-01) ─────────────────────
   * Sideways, the header is the first thing that must give way: a 56dp header on
   * a ~360dp-tall window is a sixth of the screen spent on a title, and the
   * music is what the user opened. `screenChrome` returns the compact header and
   * the body box that is left, in one rule shared with every other surface
   * (services/landscapeLayout.ts) — the body itself stays `flex: 1`, so the
   * score keeps everything the header does not take (Score-First).
   */
  const chrome = screenChrome({
    width: window.width,
    height: window.height,
    topInset: insets.top,
    bottomInset: insets.bottom,
  });
  /** The orientation lock that was in force before this window opened. */
  // The NAME of a member of the installed enum, never a string handed to
  // `lockAsync` (vc70): `plan.close` is always a real lock, and the fallback is the
  // app's own startup lock.
  const priorLock = useRef<OrientationLockName>(SCORE_WINDOW_RESTORE_LOCK);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    /**
     * ── v65 F2: LOCK BOTH WAYS, DO NOT UNLOCK ─────────────────────────────────
     * The old code read the previous lock and then called `unlockAsync()` inside
     * ONE `try`. Both halves were wrong. The unlock hands the orientation decision
     * to the device's auto-rotate setting, which is OFF on a phone that has been
     * locked upright (and this app locks phones to portrait at startup, App.tsx),
     * so turning the phone still changed nothing; and because the read and the
     * unlock shared a `try`, an unreadable previous lock silently cancelled the
     * unlock as well. The READ now has its own `try` — a failed read is just
     * "nothing to restore" — and the window takes a real both-ways lock
     * (`scoreWindowOrientationPlan`).
     */
    const takeWindowLock = async (): Promise<void> => {
      // `getOrientationLockAsync()` answers an `OrientationLock` — a NUMBER — so the
      // previous lock is read as `unknown` and validated by the plan (vc70). The old
      // read tested for a string, which no answer can satisfy, so the previous lock
      // was never actually put back.
      let prior: OrientationLockName | null = null;
      try {
        // The service answers the enum's NUMBER; the installed enum turns it back
        // into one of this app's names. The old code tested for a STRING, which no
        // answer can satisfy, so the previous lock was never restored (vc70).
        prior = orientationLockName(
          await ScreenOrientation.getOrientationLockAsync(),
          (name) => ScreenOrientation.OrientationLock[name],
        );
      } catch {
        // Nothing readable to restore — the honest answer is "nothing claimed".
        prior = null;
      }
      const plan = scoreWindowOrientationPlan(prior);
      if (!cancelled) priorLock.current = plan.close;
      try {
        await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock[plan.open]);
      } catch (error) {
        // The surface still works without a lock — but a failure must be VISIBLE:
        // a swallowed throw is how a lock that never reached Android looked like a
        // lock that worked (vc70).
        console.warn('[orientation] score window lock failed', error);
      }
    };
    void takeWindowLock();
    return () => {
      cancelled = true;
      const restore = async (): Promise<void> => {
        try {
          // vc69 E / vc70: an EXPLICIT lock, never an unlock, and `priorLock.current`
          // is always a real enum member (`plan.close`), so this path cannot hand the
          // decision back to the device's auto-rotate switch — off on the owner's handset.
          await ScreenOrientation.lockAsync(
            ScreenOrientation.OrientationLock[priorLock.current],
          );
        } catch (error) {
          // Closing is never blocked by this — but it is reported, not swallowed (vc70).
          console.warn('[orientation] score window restore failed', error);
        }
      };
      void restore();
    };
  }, [visible]);

  return (
    <Modal
      visible={visible}
      presentationStyle="fullScreen"
      statusBarTranslucent
      animationType="fade"
      onRequestClose={onClose}
      /* ── D37: LANDSCAPE ────────────────────────────────────────────────────
         A reading window is the one surface in the app that WANTS the phone
         sideways (the whole point of a wide staff). A React Native modal does
         not follow the device unless it is told which orientations it may be
         presented in, so it stayed in the orientation it was opened in and a
         rotated phone got a window drawn for the old one. */
      supportedOrientations={['portrait', 'landscape']}
    >
      <View
        style={[
          styles.root,
          immersive
            ? styles.rootImmersive
            : { paddingTop: insets.top, paddingBottom: insets.bottom },
        ]}
      >
        {/* vc74: a full-bleed window spends NO height on a header bar — the page
            is the screen. The close control moves over the content (below)
            instead of being deleted with the bar. */}
        {immersive ? null : (
          <View
            style={[
              styles.header,
              { minHeight: chrome.headerHeight },
              chrome.landscape && styles.headerLandscape,
            ]}
          >
            <View style={styles.headerText}>
              {/* ── D37: NO CLIPPED HEADER TEXT ─────────────────────────────────
                  Both of these were pinned to ONE line. A work's name plus the
                  "Transposed · Am → Bm" chip is more than one line on a phone in
                  landscape, so the title was ellipsised and the chip cut off —
                  text the user cannot read is text the window lost. They wrap
                  now, and the header grows to fit them. */}
              <Text style={styles.title} numberOfLines={2}>
                {title ?? 'Score'}
              </Text>
              {subtitle ? (
                <View style={styles.chip}>
                  <Text style={styles.chipText}>{subtitle}</Text>
                </View>
              ) : null}
            </View>
            <Pressable
              style={({ pressed }) => [styles.closeButton, pressed && styles.closeButtonPressed]}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel={SCORE_EXPAND_CLOSE_LABEL}
              testID="full-screen-score-close"
              hitSlop={8}
            >
              <Ionicons name="close" size={22} color={theme.text} />
            </Pressable>
          </View>
        )}
        {/* THE BODY IS THE SCORE'S OWN BOX: flex 1, so the renderer the surface
            handed in lays out in the whole remaining rectangle. It is also where
            the window says WHO it is: the element handed in was built for a card
            and carries a fixed-width reader drawing, so `AbcScoreView` lays the
            score out for this box instead (vc66 F1/F3). */}
        <ScoreWindowContext.Provider value={visible}>
          <View style={styles.body}>
            {children ? (
              children
            ) : (
              /* R15: no score handed in — say so, and point back at the piece. */
              <View style={styles.emptyBody}>
                <DisconnectedNotice
                  title={SCORE_WINDOW_EMPTY.title}
                  body={SCORE_WINDOW_EMPTY.body}
                />
              </View>
            )}
          </View>
        </ScoreWindowContext.Provider>
        {/* vc74: THE CLOSE CONTROL, FULL BLEED. 44×44 dp over the page, under the
            status bar's inset, on its own dark disc so a white scanned page
            cannot hide it. Same label, same testID, same 44dp floor. */}
        {immersive ? (
          <Pressable
            style={({ pressed }) => [
              styles.closeButton,
              styles.floatingClose,
              { top: insets.top + 8 },
              pressed && styles.closeButtonPressed,
            ]}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={SCORE_EXPAND_CLOSE_LABEL}
            testID="full-screen-score-close"
            hitSlop={8}
          >
            <Ionicons name="close" size={22} color="#ffffff" />
          </Pressable>
        ) : null}
      </View>
    </Modal>
  );
};

const baseStyles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#12122b' },
  /** vc74: full bleed — no safe-area padding, the page runs under the bars. */
  rootImmersive: { paddingTop: 0, paddingBottom: 0 },
  /**
   * vc74: the close control over a full-bleed page. Absolute, top-right, under
   * the status-bar inset (set inline from `insets.top`), 44×44 dp with its own
   * dark disc and hairline so it reads on a white page and a dark one.
   */
  floatingClose: {
    position: 'absolute',
    right: 12,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(18, 18, 43, 0.78)',
    borderWidth: 1,
    borderColor: '#0f3460',
    zIndex: 2,
    elevation: 4,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    minHeight: 56,
    borderBottomWidth: 1,
    borderBottomColor: '#0f3460',
  },
  headerText: { flex: 1, paddingRight: 12 },
  /** R24: a sideways window spends less on its chrome and more on the music. */
  headerLandscape: { paddingHorizontal: 12 },
  title: { color: '#ffffff', fontSize: 16, fontWeight: '800' },
  chip: {
    alignSelf: 'flex-start',
    marginTop: 4,
    backgroundColor: '#0f3460',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 2,
  },
  chipText: { color: '#cfe9ff', fontSize: 11, fontWeight: '700' },
  closeButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
  },
  closeButtonPressed: { backgroundColor: '#16213e' },
  body: { flex: 1 },
  /** R15: the empty window's own box — the notice centred where the score was. */
  emptyBody: { flex: 1, justifyContent: 'center', padding: 16 },
});

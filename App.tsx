import React, { useState, useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import * as ScreenOrientation from 'expo-screen-orientation';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  NavigationContainer,
  DefaultTheme as NavigationDefaultTheme,
  DarkTheme as NavigationDarkTheme,
  type Theme as NavigationTheme,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { View, Text, ActivityIndicator } from 'react-native';
import { TabNavigator } from './src/navigation/TabNavigator';
import { OnboardingScreen } from './src/screens/OnboardingScreen';
import { PdfViewerScreen } from './src/screens/PdfViewerScreen';
import { ScannedViewerScreen } from './src/screens/ScannedViewerScreen';
import { ScanScoreScreen } from './src/screens/ScanScoreScreen';
import { CloudSyncScreen } from './src/screens/CloudSyncScreen';
import { MetronomeScreen } from './src/screens/MetronomeScreen';
import { NotationEditorScreen } from './src/screens/NotationEditorScreen';
// THE PRACTICE-VIDEO SURFACE (owner GO 10-10, backlog a49fbe2d): the record mode
// (camera + the existing audio recorder, one Stop) and the playback/overlay
// surface. History mounts it in place for its own rows; this route is the
// Practice Tools door.
import { PracticeVideoScreen } from './src/screens/PracticeVideoScreen';
// THE TUNER (owner APPROVED 10-10, backlog 2bbbbc8f): the Practice Tools door to
// a free, offline guitar/piano/keyboard tuner built on the app's existing pitch
// engine. No params — it opens on the microphone loop.
import { TunerScreen } from './src/screens/TunerScreen';
import { TransposedScoreReaderScreen } from './src/screens/TransposedScoreReaderScreen';
import { AudioUnavailableChip } from './src/components/AudioUnavailableChip';
// The app's light/dark choice (v33 §F2, made APP-WIDE in v34b: owner FAIL item 6
// — "Light button only works on one page, the settings page"). The provider is
// mounted HERE, at the repo root and OUTSIDE NavigationContainer, so the container
// itself, every screen, every modal and the status bar all read the ONE mode. The
// palette + resolver live in src/services/theme.ts, the React binding in
// src/services/themeStore.ts, the per-screen repaint in src/services/themeApply.ts.
import { ThemeModeProvider, useThemeMode } from './src/services/themeStore';
import { APP_ORIENTATION_LOCK } from './src/services/landscapeLayout';
import { READER_WINDOW_TITLE } from './src/services/v39ReaderContract';
import {
  hasCompletedOnboarding,
  saveOnboardingAnswers,
} from './src/services/storage';
import type { OnboardingAnswers, RootStackParamList } from './src/types';
// THE EVENT LOGGING (v47.2, owner ruling 10-30: instrumentation ships BEFORE
// launch). `initAnalytics` is the device half (AsyncStorage + the API host +
// the build identity); `track` is the ONE call-site API, and `app_open` is
// emitted here — once per launch, from the app root, because this is the only
// place that runs exactly once when the app starts.
import { initAnalytics } from './src/services/analyticsDevice';
import { track } from './src/services/analytics';
// ── R15: THE APP'S OFFLINE START ──────────────────────────────────────────────
// R15 makes the app's own start one of the full-page error surfaces. Launching
// with no internet used to open straight onto Home and fail piece by piece; now
// one bounded reachability check answers the question at launch
// (services/startupConnectivity: ANY response counts as online, a thrown request
// is the only "offline", and anything unexpected fails OPEN) and the app shows the
// LOCKED offline copy — the R14 wording, unchanged — with the technical line
// behind "Error details". "Continue offline" is always there, because reading your
// own Library offline is a promised, free feature and this page must never be a
// wall.
import { DisconnectedNotice } from './src/components/DisconnectedNotice';
import { probeStartupReachability } from './src/services/startupConnectivity';
import { getApiBaseUrl } from './src/services/api';

const Stack = createNativeStackNavigator<RootStackParamList>();

/**
 * THE PRACTICE-VIDEO ROUTE (owner GO 10-10, backlog a49fbe2d). A tiny wrapper so
 * the screen keeps its plain props (`rowId` / `onClose`): the route hands it the
 * optional row the caller named — a History row plays back, no row films a new
 * take — and closes it with the stack's own back.
 */
function PracticeVideoRoute({
  navigation,
  route,
}: NativeStackScreenProps<RootStackParamList, 'PracticeVideo'>) {
  const params = route.params as { rowId?: string } | undefined;
  return (
    <PracticeVideoScreen rowId={params?.rowId ?? null} onClose={() => navigation.goBack()} />
  );
}

/**
 * The navigation container's own theme (react-navigation). It paints the gaps
 * between screens and the default background of a screen without one, so leaving
 * it light is what produced a white flash on a dark app — and leaving it dark is
 * what kept a light app dark. Built from the SAME tokens as every screen.
 */
function navigationTheme(mode: string, theme: {
  background: string;
  surface: string;
  text: string;
  border: string;
  accent: string;
  subtext: string;
}): NavigationTheme {
  const base = mode === 'light' ? NavigationDefaultTheme : NavigationDarkTheme;
  return {
    ...base,
    dark: mode !== 'light',
    colors: {
      ...base.colors,
      primary: theme.accent,
      background: theme.background,
      card: theme.surface,
      text: theme.text,
      border: theme.border,
      notification: theme.accent,
    },
  };
}

/**
 * The app shell — everything that depends on the chosen theme. It is a separate
 * component because it READS the theme, and only a component under the provider
 * can do that (the root App is the provider itself).
 */
function AppShell() {
  const [loading, setLoading] = useState(true);
  const [showOnboarding, setShowOnboarding] = useState(false);
  /** R15: set only when the launch check got no answer at all (see the effect below). */
  const [offline, setOffline] = useState<{ detail: string | null } | null>(null);
  const [checkingConnection, setCheckingConnection] = useState(false);
  // The chosen palette (v33 §F2 → v34b app-wide). `theme` repaints the loading
  // view, the stack headers/footers, the status bar and the container; the
  // screens do the same with their own useThemedStyles binding.
  const { mode, tokens: theme } = useThemeMode();
  const statusBarStyle = mode === 'light' ? 'dark' : 'light';
  // THE LAUNCH EVENT (v47.2). Wired first, before the onboarding read, so a
  // first-launch user is counted too. `track` is fire-and-forget: it returns
  // void, it never throws, and it is not awaited — nothing about startup waits
  // on the network. The event carries the build's own version + versionCode and
  // a random install id (minted once, kept in AsyncStorage) and nothing else.
  useEffect(() => {
    initAnalytics();
    track('app_open');
  }, []);
  /**
   * THE LAUNCH CHECK + THE ONBOARDING READ, TOGETHER. They run in parallel so the
   * offline page costs the user nothing on a working connection; the probe is
   * bounded (services/startupConnectivity.STARTUP_PROBE_TIMEOUT_MS), so a dead
   * network cannot hold the splash open either. Onboarding wins the screen — it
   * needs no network at all — and the offline page follows it.
   */
  const runConnectionCheck = async (): Promise<void> => {
    setCheckingConnection(true);
    const probe = await probeStartupReachability(getApiBaseUrl(), (url, init) =>
      fetch(url, init),
    );
    setCheckingConnection(false);
    setOffline(probe.online ? null : { detail: probe.detail });
  };
  useEffect(() => {
    (async () => {
      const [completed, probe] = await Promise.all([
        hasCompletedOnboarding(),
        probeStartupReachability(getApiBaseUrl(), (url, init) => fetch(url, init)),
      ]);
      setShowOnboarding(!completed);
      setOffline(probe.online ? null : { detail: probe.detail });
      setLoading(false);
    })();
  }, []);
  /**
   * ── R24: BOTH ORIENTATIONS, ON EVERY DEVICE (owner 12-01) ──────────────────
   *
   * The owner: *"users need to be able to use landscape — especially on tablets"*
   * and *"it should do both portrait and landscape easily"*. There is no
   * tablet/phone split any more: this used to measure the window once, treat a
   * short side of ≥600dp as a tablet, and give that device `unlockAsync()` while
   * every phone was pinned to `PORTRAIT_UP`.
   *
   * WHY THE UNLOCK NEVER ROTATED A TABLET. `unlockAsync()` does not "allow
   * rotation" — it hands the decision back to the DEVICE's auto-rotate switch, so
   * on a tablet with auto-rotate off the app stayed upright and the owner's
   * landscape ask was answered by nothing at all (the same trap
   * `services/scoreWindow.ts` documents for the score window). A real lock that
   * permits both orientations is honoured whatever that switch says.
   *
   * SO: ONE LOCK FOR EVERYONE. Both landscape ways and both upright ones, never
   * upside down. The screens make themselves survive the short box through
   * `services/landscapeLayout.ts` — a lock on its own would only trade one
   * problem for another.
   */
  useEffect(() => {
    (async () => {
      try {
        // A real MEMBER of the installed enum — `OrientationLock.ALL`, resolved by
        // a typed index, never a string and never a cast. A cast is how
        // `'ALL_BUT_UPSIDE_DOWN'` survived five builds: it type-checked, and the
        // package refused it in JavaScript before Android ever saw it (vc70).
        await ScreenOrientation.lockAsync(
          ScreenOrientation.OrientationLock[APP_ORIENTATION_LOCK]
        );
      } catch (error) {
        // Startup must never block on the lock. But a lock that failed SILENTLY is
        // exactly how a lock that never reached Android looked like a lock that
        // worked, so it is reported rather than swallowed (vc70).
        console.warn('[orientation] startup lock failed', error);
      }
    })();
  }, []);
  const handleOnboardingComplete = async (answers: OnboardingAnswers) => {
    await saveOnboardingAnswers(answers);
    setShowOnboarding(false);
  };
  const handleOnboardingSkip = () => {
    setShowOnboarding(false);
  };
  if (loading) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: theme.surfaceAlt,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={{ fontSize: 48, marginBottom: 16 }}>🎵</Text>
        <ActivityIndicator size="large" color={theme.accent} />
        <Text
          style={{
            color: theme.subtext,
            marginTop: 16,
            fontSize: 16,
          }}
        >
          Loading NoteSnap...
        </Text>
      </View>
    );
  }
  if (showOnboarding) {
    return (
      <SafeAreaProvider>
        <StatusBar style={statusBarStyle} />
        <OnboardingScreen
          onComplete={handleOnboardingComplete}
          onSkip={handleOnboardingSkip}
        />
      </SafeAreaProvider>
    );
  }
  /**
   * R15: NO INTERNET AT LAUNCH. The app's ONE error surface, with the LOCKED
   * offline copy (no props for title/body — that is the R14 wording, byte for
   * byte), the launch check's own failure behind "Error details", a retry that
   * re-runs the check, and "Continue offline" as the other honest way out.
   */
  if (offline) {
    return (
      <SafeAreaProvider>
        <StatusBar style={statusBarStyle} />
        <View
          style={{
            flex: 1,
            backgroundColor: theme.surfaceAlt,
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
          }}
        >
          <DisconnectedNotice
            detail={offline.detail}
            onRetry={() => void runConnectionCheck()}
            retryLabel={checkingConnection ? 'Checking…' : undefined}
            secondaryLabel="Continue offline"
            onSecondary={() => setOffline(null)}
          />
        </View>
      </SafeAreaProvider>
    );
  }

  // The stack's own chrome, from the same tokens as the screens: header fill =
  // surface, title/back tint = accent, an empty screen's body = surfaceAlt.
  const stackScreenOptions = {
    headerStyle: { backgroundColor: theme.surface },
    headerTintColor: theme.accent,
    headerTitleStyle: { fontWeight: '700' as const, color: theme.text },
    headerBackButtonDisplayMode: 'minimal' as const,
    contentStyle: { backgroundColor: theme.surfaceAlt },
  };
  return (
    <SafeAreaProvider>
      <NavigationContainer theme={navigationTheme(mode, theme)}>
        <StatusBar style={statusBarStyle} />
        <Stack.Navigator screenOptions={stackScreenOptions}>
          <Stack.Screen
            name="Tabs"
            component={TabNavigator}
            options={{ headerShown: false }}
          />
          <Stack.Screen
            name="PdfViewer"
            component={PdfViewerScreen}
            options={{ title: 'PDF' }}
          />
          <Stack.Screen
            name="ScannedViewer"
            component={ScannedViewerScreen}
            options={{ title: 'Scanned score' }}
          />
          <Stack.Screen
            name="ScanScore"
            component={ScanScoreScreen}
            options={{ title: 'Scan score' }}
          />
          <Stack.Screen
            name="CloudSync"
            component={CloudSyncScreen}
            options={{ title: 'Cloud sync' }}
          />
          <Stack.Screen
            name="Metronome"
            component={MetronomeScreen}
            options={{ title: 'Metronome' }}
          />
          <Stack.Screen
            name="NotationEditor"
            component={NotationEditorScreen}
            options={{ title: 'Notation editor' }}
          />
          <Stack.Screen
            name="PracticeVideo"
            component={PracticeVideoRoute}
            options={{ title: 'Record your practice' }}
          />
          {/* THE TUNER (owner APPROVED 10-10): registered here like every other
              full-screen tool, opened from the Practice Tools hub card. */}
          <Stack.Screen
            name="Tuner"
            component={TunerScreen}
            options={{ title: 'Tuner' }}
          />
          {/* THE SCORE READER (v39 Part 2, owner direction 10-11, backlog
              5e3dffd3): registered like every other full-screen tool, opened from
              the notation editor's transposed view. React Navigation pops it
              itself, so it needs no hardware-back handler (backExitContract's
              first class of surface). Its default header is NEUTRAL and comes
              from READER_WINDOW_TITLE: it shows before a score has loaded, and
              no edition is verified complete (owner rule 2026-12-11). */}
          <Stack.Screen
            name="TransposedScoreReader"
            component={TransposedScoreReaderScreen}
            options={{ title: READER_WINDOW_TITLE }}
          />
        </Stack.Navigator>
      </NavigationContainer>
      {/*
        THE VISIBLE AUDIO FAILURE (v34 fix 1c). Every audio path (the History take
        player, the tone preview, the session setup, the recorder) reports to
        services/audioDiagnostics, and this chip is the ONE place that renders it —
        "Audio unavailable: <reason>" with a ✕ that dismisses it. It renders
        nothing while the audio stack is healthy, is absolutely positioned with
        `pointerEvents="box-none"`, and never blocks a touch: the owner's v33 pass
        could not say WHY the app was quiet, and this is the answer on screen.
      */}
      <AudioUnavailableChip />
    </SafeAreaProvider>
  );
}

export default function App() {
  // ONE provider over the whole app (v34b). Every screen, the navigation
  // container, the status bar and the audio chip read the mode from here, so the
  // Settings toggle repaints the WHOLE app live — the owner's FAIL item 6.
  return (
    <ThemeModeProvider>
      <AppShell />
    </ThemeModeProvider>
  );
}

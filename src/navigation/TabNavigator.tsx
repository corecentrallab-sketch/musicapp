import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { HomeScreen } from '../screens/HomeScreen';
import { HistoryScreen } from '../screens/HistoryScreen';
import { LibraryScreen } from '../screens/LibraryScreen';
import { FindPieceScreen } from '../screens/FindPieceScreen';
import { EditorScreen } from '../screens/EditorScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import type { RootTabParamList } from '../types';
// The app-wide light/dark palette (v34b): the tab bar and the tab headers are the
// most visible chrome in the app, so they read the SAME shared mode as the
// screens (services/themeStore).
import { useThemeMode } from '../services/themeStore';
// ONE number for the bar's height, shared with every screen that scrolls under it
// (vc53, item 2 — see services/tabBarLayout.ts).
import { TAB_BAR_VERTICAL_PADDING, tabBarHeight } from '../services/tabBarLayout';

const Tab = createBottomTabNavigator<RootTabParamList>();

/**
 * NOTE (designer spec §2, v43): the Library tab used to wire its own `headerRight`
 * here (a single Cloud Sync glyph). That header is now owned by LibraryScreen
 * itself, because the spec's ONE "+ Add music" circle and the sheet it opens must
 * share a single owner — a header wired here AND in the screen would be a second
 * `+`. The Cloud Sync glyph moved into components/LibraryHeaderActions with it, so
 * the item menu's "tap the cloud icon at the top of the Library" still points at a
 * real control.
 */

export const TabNavigator: React.FC = () => {
  // Android 16 edge-to-edge (targetSdk 36) draws the tab bar under the system
  // gesture/navigation bar. Add the safe-area bottom inset so the tab icons and
  // labels sit above the gesture bar and stay tappable. (SafeAreaProvider is
  // already mounted in App.tsx.)
  const insets = useSafeAreaInsets();
  // The chosen palette (v34b): the tab bar, its labels and the per-tab headers
  // were hardcoded dark, which is exactly the "light only works on Settings"
  // complaint — the navigation chrome ignored the toggle.
  const { tokens: theme } = useThemeMode();
  return (
    <Tab.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: theme.surface },
        headerTintColor: theme.accent,
        headerTitleStyle: { fontWeight: '700' },
        tabBarStyle: {
          backgroundColor: theme.surface,
          borderTopColor: theme.border,
          borderTopWidth: 1,
          paddingBottom: TAB_BAR_VERTICAL_PADDING + insets.bottom,
          paddingTop: TAB_BAR_VERTICAL_PADDING,
          height: tabBarHeight(insets.bottom),
        },
        tabBarActiveTintColor: theme.accent,
        tabBarInactiveTintColor: theme.subtext,
        tabBarLabelStyle: {
          // Six tabs now (VC73 P1 added "Find a Piece"). 10 pt keeps every slot's
          // label on one line — and since vc75 Check 13 the two two-word screens
          // carry a short tabBarLabel ("Find", "Library"), because at 10 pt a
          // two-word label still ellipsized on a 393 dp phone ("Find …", "M…").
          fontSize: 10,
          fontWeight: '600',
        },
      }}
    >
      <Tab.Screen
        name="Home"
        component={HomeScreen}
        options={{
          title: 'Home',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="musical-notes" size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="History"
        component={HistoryScreen}
        options={{
          title: 'History',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="book" size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="FindPiece"
        component={FindPieceScreen}
        options={{
          title: 'Find a Piece',
          // vc75 Check 13: six tabs share a 393dp phone's bar (~65dp a slot), so
          // a two-word label ellipsized to "Find …" / "M…". The screen keeps its
          // full title; the TAB label is the short word that fits its slot.
          tabBarLabel: 'Find',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="search" size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="Library"
        component={LibraryScreen}
        options={{
          title: 'My Library',
          tabBarLabel: 'Library',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="library" size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="Editor"
        component={EditorScreen}
        options={{
          title: 'Editor',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="create" size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="Settings"
        component={SettingsScreen}
        options={{
          title: 'Settings',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="settings-sharp" size={size} color={color} />
          ),
        }}
      />
    </Tab.Navigator>
  );
};

import { useThemedStyles } from '../services/themeStore';
import { colors, radius, spacing } from '../theme/tokens';
import React, { useCallback, useLayoutEffect, useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as DocumentPicker from 'expo-document-picker';
import type { LibraryItem, SavedPiece } from '../types';
import type { RootStackParamList } from '../types';
import {
  getLibraryItems,
  importDocumentAsset,
  kindLabel,
  readAbcText,
  removeLibraryItem,
  renameLibraryItem,
} from '../services/libraryStore';
import { SampleBadge } from '../components/SampleBadge';
import { MelodyExcerptRow } from '../components/MelodyExcerptRow';
import { PracticeVideoScreen } from './PracticeVideoScreen';
import { getRecognitionHistory } from '../services/storage';
import { practiceVideoIsUsable } from '../services/practiceVideoRef';
import { PUBLIC_DOMAIN_ABC_SCORES } from '../data/abcScores';
import {
  MELODY_EXCERPT_SECTION_HINT,
  melodyExcerptRows,
  melodyExcerptSectionTitle,
  type MelodyExcerpt,
} from '../services/melodyExcerpts';
import { AddMusicSheet } from '../components/AddMusicSheet';
import { LibraryHeaderActions } from '../components/LibraryHeaderActions';
import { FindPieceScreen } from './FindPieceScreen';
import {
  friendlyCloudError,
  sendItemToCloud,
  shareLibraryItem,
} from '../services/cloudSync';
import {
  LIBRARY_ROW_MENU,
  LIBRARY_ROW_MENU_TITLE,
  runLibraryRowMenuAction,
} from '../services/libraryRowMenu';
import type {
  LibraryRowMenuAction,
  LibraryRowMenuHandlers,
} from '../services/libraryRowMenu';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const KIND_ICONS: Record<LibraryItem['kind'], keyof typeof Ionicons.glyphMap> = {
  pdf: 'document-text',
  musicxml: 'musical-note',
  midi: 'musical-notes',
  guitarpro: 'albums',
  scanned: 'images',
  abc: 'create',
};

/**
 * Kinds the app can actually OPEN today. PDF and scanned scores have viewers
 * (PdfViewer / ScannedViewer), and an ABC score opens in the notation editor
 * (NotationEditorScreen), which renders it and can transpose it. MusicXML, MIDI
 * and Guitar Pro import fine but their rendering/playback is still to come, so
 * their rows must not promise an open — they carry a "Soon" badge instead of the
 * chevron (the same honest treatment Find-a-Piece's badges use).
 */
function isOpenableKind(kind: LibraryItem['kind']): boolean {
  return kind === 'pdf' || kind === 'scanned' || kind === 'abc';
}

function formatBytes(bytes: number): string {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export const LibraryScreen: React.FC = () => {
  const { styles, theme } = useThemedStyles(baseStyles);
  const navigation = useNavigation<Nav>();
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [loading, setLoading] = useState(true);
  // Rename modal state
  const [renameTarget, setRenameTarget] = useState<LibraryItem | null>(null);
  const [renameValue, setRenameValue] = useState('');
  /**
   * THE ROW MENU'S TARGET (vc69 F). Which item the rendered menu is open on, or
   * null when it is closed. The menu used to be one `Alert.alert` with five
   * buttons; Android draws at most three and silently dropped Delete, so the
   * menu is now a Modal this screen draws itself — see services/libraryRowMenu.
   */
  const [menuTarget, setMenuTarget] = useState<LibraryItem | null>(null);
  /**
   * THE SCORE TEXT of every saved ABC item, by id (UX round 1 step 1, owner 10-18
   * item 5). A row can only say "Sample · 4-bar excerpt" if it has read the score
   * — the label is derived from the score itself, so there is nothing to show
   * before the file has been read. A file that cannot be read simply shows no
   * badge (never a wrong one), which is also the honest state for a scanned page:
   * an image has no bar count to state.
   */
  const [abcTexts, setAbcTexts] = useState<Record<string, string>>({});
  /**
   * THE PRACTICE-VIDEO ROW (vc78, owner vc77 step 5): a Library copy saved from a
   * practice take whose video still exists on this device opens the practice-video
   * surface (where the video and its own send-to sheet live), never the take's
   * notation editor — the video is what the user recorded. Null = not watching.
   */
  const [watchVideoRowId, setWatchVideoRowId] = useState<string | null>(null);
  /**
   * DESIGNER SPEC §2 — THE ONE "+ ADD MUSIC" SHEET. The state lives here (not in the
   * header) because the sheet's "Upload File" row must run THIS screen's existing
   * import and then refresh THIS list; the header button only opens it.
   */
  const [addMusicOpen, setAddMusicOpen] = useState(false);
  /**
   * Row 3's destination: the app's ONE search surface, `FindPieceScreen`, mounted in
   * place exactly as Home and ScanScore mount it (browse state = the free catalog).
   */
  const [showLibrarySearch, setShowLibrarySearch] = useState(false);

  const reload = useCallback(async () => {
    const list = await getLibraryItems();
    setItems(list);
    const texts: Record<string, string> = {};
    for (const item of list) {
      if (item.kind !== 'abc' || !item.fileUri) continue;
      try {
        texts[item.id] = await readAbcText(item);
      } catch {
        // Unreadable or empty: no badge for this row, and no claim about it.
      }
    }
    setAbcTexts(texts);
    setLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload])
  );

  const sorted = useMemo(
    () =>
      [...items].sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      ),
    [items]
  );

  // ─── Import (document picker) ──────────────────────────────

  const handleImport = useCallback(async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled || result.assets.length === 0) {
        return;
      }
      const asset = result.assets[0];
      const item = await importDocumentAsset(asset);
      await reload();
      Alert.alert(
        'Imported',
        `"${item.title}" was added to your library (${kindLabel(item.kind)}).`
      );
    } catch (e) {
      Alert.alert(
        'Import failed',
        e instanceof Error ? e.message : 'The file could not be imported.'
      );
    }
  }, [reload]);

  // ─── The "+ Add music" sheet (designer spec §2) ────────────
  //
  // ONE entry point in this header, and each of its three rows opens a flow the app
  // ALREADY has — nothing is re-implemented behind the sheet:
  //   1. Scan Live Score       → the ScanScore screen (camera → scan → save)
  //   2. Upload File           → handleImport above (DocumentPicker → libraryStore)
  //   3. Browse Online Library → FindPieceScreen, the app's one catalog search

  const openAddMusic = useCallback(() => setAddMusicOpen(true), []);
  const closeAddMusic = useCallback(() => setAddMusicOpen(false), []);

  /** Row 1 — the existing camera/scan flow. */
  const handleAddMusicScan = useCallback(() => {
    setAddMusicOpen(false);
    navigation.navigate('ScanScore');
  }, [navigation]);

  /** Row 2 — the existing file import (the button this sheet replaced). */
  const handleAddMusicUpload = useCallback(() => {
    setAddMusicOpen(false);
    handleImport();
  }, [handleImport]);

  /** Row 3 — the existing catalog search, in its browse state. */
  const handleAddMusicBrowse = useCallback(() => {
    setAddMusicOpen(false);
    setShowLibrarySearch(true);
  }, []);

  /**
   * THE HEADER IS OWNED HERE (not by the tab navigator) so the one `+` and the sheet
   * it opens share a single owner — and the Library can pass the open handler
   * straight through. The navigator no longer wires a Library `headerRight` at all,
   * so a second `+` cannot appear.
   */
  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => <LibraryHeaderActions onOpenAddMusic={openAddMusic} />,
    });
  }, [navigation, openAddMusic]);

  // ─── Item actions ──────────────────────────────────────────


  const openLibraryItem = useCallback(
    (item: LibraryItem) => {
      if (item.kind === 'pdf') {
        navigation.navigate('PdfViewer', { itemId: item.id });
      } else if (item.kind === 'scanned') {
        navigation.navigate('ScannedViewer', { itemId: item.id });
      } else if (item.kind === 'abc') {
        // ABC scores open in the notation editor: it renders the score and can
        // transpose it into a new key (saving a new copy).
        navigation.navigate('NotationEditor', { itemId: item.id });
      } else {
        // Rendering/playback of these formats arrives later; the file is
        // stored and will be openable via the share/export path.
        Alert.alert(
          kindLabel(item.kind),
          'This file is saved in your library. Rendering and playback for this format are coming soon.'
        );
      }
    },
    [navigation]
  );

  /**
   * OPEN A ROW (vc78): when the row is a copy of a saved take whose practice
   * video still exists, route to the practice-video surface; otherwise the row
   * opens exactly as before (`openLibraryItem`).
   */
  const openItem = useCallback(
    (item: LibraryItem) => {
      const takeId = typeof item.sourceTakeId === 'string' ? item.sourceTakeId.trim() : '';
      if (!takeId) {
        openLibraryItem(item);
        return;
      }
      void (async () => {
        let row: SavedPiece | null = null;
        try {
          const rows = await getRecognitionHistory();
          row = rows.find((candidate) => candidate.id === takeId) ?? null;
        } catch {
          row = null;
        }
        if (row && practiceVideoIsUsable(row.practiceVideo)) {
          setWatchVideoRowId(row.id);
          return;
        }
        openLibraryItem(item);
      })();
    },
    [openLibraryItem]
  );

  /**
   * OPEN / CLOSE the rendered row menu. Both the visible "…" trigger and the
   * row's long-press call `openItemMenu`, so the two ways in cannot drift apart.
   */
  const openItemMenu = useCallback(
    (item: LibraryItem) => setMenuTarget(item),
    []
  );
  const closeItemMenu = useCallback(() => setMenuTarget(null), []);

  /**
   * DELETE STILL ASKS FIRST (vc69 F). Two buttons, which every platform draws in
   * full — and a dismissed dialog resolves false, so a back-press cannot delete
   * anything either.
   */
  const confirmDeleteItem = useCallback(
    (item: LibraryItem) =>
      new Promise<boolean>((resolve) => {
        Alert.alert(
          'Delete item',
          `Remove "${item.title}" from your library?`,
          [
            { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
            {
              text: 'Delete',
              style: 'destructive',
              onPress: () => resolve(true),
            },
          ],
          { cancelable: true, onDismiss: () => resolve(false) }
        );
      }),
    []
  );

  /** What the four menu actions are allowed to touch. */
  const menuHandlers = useMemo<LibraryRowMenuHandlers>(
    () => ({
      beginRename: (item: LibraryItem) => {
        setRenameValue(item.title);
        setRenameTarget(item);
      },
      sendToCloud: async (item: LibraryItem) => {
        try {
          const queued = await sendItemToCloud(item.id);
          if (!queued) {
            Alert.alert(
              'No cloud service connected',
              'Connect Dropbox or Google Drive first — tap the cloud icon at the top of the Library to open Cloud Sync.'
            );
            return;
          }
          Alert.alert(
            'Queued for upload',
            `"${item.title}" will upload on the next Sync Now (open Cloud Sync from the cloud icon above).`
          );
        } catch (e) {
          Alert.alert('Could not queue item', friendlyCloudError(e));
        }
      },
      share: async (item: LibraryItem) => {
        try {
          await shareLibraryItem(item);
        } catch (e) {
          Alert.alert('Share failed', friendlyCloudError(e));
        }
      },
      confirmDelete: confirmDeleteItem,
      removeLibraryItem,
      reload,
    }),
    [confirmDeleteItem, reload]
  );

  /**
   * ONE DISPATCH POINT for every row of the menu. The sheet closes before the
   * action runs, so the confirm dialog is never drawn behind an open Modal.
   */
  const runMenuAction = useCallback(
    async (action: LibraryRowMenuAction) => {
      const item = menuTarget;
      setMenuTarget(null);
      if (!item) return;
      await runLibraryRowMenuAction(action, item, menuHandlers);
    },
    [menuTarget, menuHandlers]
  );

  const confirmRename = useCallback(async () => {
    if (!renameTarget) return;
    await renameLibraryItem(renameTarget.id, renameValue);
    setRenameTarget(null);
    await reload();
  }, [renameTarget, renameValue, reload]);

  // ─── Bundled melody excerpts (vc74 P1 #4) ───────────────────
  //
  // The eight ABC melodies built into the app (src/data/abcScores.ts) listed
  // here so they can be FOUND without first saving a transposed copy. Each row
  // is labelled from the score itself ("Bundled melody excerpt — 16 bars. Not
  // the whole piece.") by the shared MelodyExcerptRow, and a tap opens that
  // bundled score in the notation editor by its own id. None of them is ever
  // presented as a full score.
  const excerptRows = useMemo(
    () => melodyExcerptRows(PUBLIC_DOMAIN_ABC_SCORES),
    []
  );

  const openMelodyExcerpt = useCallback(
    (excerpt: MelodyExcerpt) => {
      navigation.navigate('NotationEditor', { sourcePieceId: excerpt.id });
    },
    [navigation]
  );

  const renderMelodyExcerpts = () => (
    <View style={styles.excerptSection} testID="library-melody-excerpts">
      <Text style={styles.excerptHeading}>
        {melodyExcerptSectionTitle(excerptRows.length)}
      </Text>
      <Text style={styles.excerptHint}>{MELODY_EXCERPT_SECTION_HINT}</Text>
      {excerptRows.map((excerpt) => (
        <MelodyExcerptRow
          key={excerpt.id}
          excerpt={excerpt}
          onPress={openMelodyExcerpt}
        />
      ))}
    </View>
  );

  // ─── Render ────────────────────────────────────────────────

  const renderItem = useCallback(
    ({ item }: { item: LibraryItem }) => (
      <Pressable
        style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
        onPress={() => openItem(item)}
        onLongPress={() => openItemMenu(item)}
        accessibilityRole="button"
        accessibilityLabel={
          isOpenableKind(item.kind)
            ? `${item.title}, ${kindLabel(item.kind)}`
            : `${item.title}, ${kindLabel(item.kind)} — preview coming soon`
        }
      >
        <View style={styles.rowIcon}>
          {item.kind === 'scanned' && item.thumbnailUri ? (
            <Image
              source={{ uri: item.thumbnailUri }}
              style={styles.thumbnail}
            />
          ) : (
            <Ionicons
              name={KIND_ICONS[item.kind]}
              size={24}
              color={theme.accent}
            />
          )}
        </View>
        <View style={styles.rowBody}>
          <Text style={styles.rowTitle} numberOfLines={1}>
            {item.title}
          </Text>
          <Text style={styles.rowMeta} numberOfLines={1}>
            {kindLabel(item.kind)}
            {item.pageCount > 0 ? ` · ${item.pageCount} pages` : ''}
            {formatBytes(item.sizeBytes)
              ? ` · ${formatBytes(item.sizeBytes)}`
              : ''}
          </Text>
          {/* A saved ABC score that is really a short excerpt says so on its row.
              The Library cannot check the catalog, so the badge passes no
              `libraryState` and makes no claim about what else we hold. */}
          <SampleBadge abc={abcTexts[item.id]} style={styles.rowBadge} />
        </View>
        <Text style={styles.rowDate}>{formatDate(item.createdAt)}</Text>
        {isOpenableKind(item.kind) ? (
          <Ionicons name="chevron-forward" size={16} color={theme.subtext} />
        ) : (
          <Text style={[styles.badge, styles.badgeSoon]}>Soon</Text>
        )}
        {/* THE VISIBLE ROW MENU. The same menu has always been on this row via
            onLongPress, which nothing on screen announced — the owner tested vc67
            and reported delete missing. This trailing trigger opens the very same
            row menu (Rename / Send to cloud / Share / Delete), so the menu is
            discoverable by tap; the long-press stays as the second way in. It is
            a 44 pt target, drawn in the spec's control token (#6F7A92). */}
        <Pressable
          style={({ pressed }) => [styles.rowMenu, pressed && styles.rowMenuPressed]}
          onPress={() => openItemMenu(item)}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={`Options for ${item.title}: rename, share or delete`}
        >
          <Ionicons
            name="ellipsis-horizontal"
            size={20}
            color={colors.border.control}
          />
        </Pressable>
      </Pressable>
    ),
    [abcTexts, openItem, openItemMenu]
  );

  // THE PRACTICE VIDEO'S OWN SURFACE (vc78): its body is the video + its send-to
  // sheet; closing it returns to the Library list.
  if (watchVideoRowId) {
    return (
      <PracticeVideoScreen rowId={watchVideoRowId} onClose={() => setWatchVideoRowId(null)} />
    );
  }

  // Row 3's destination: the EXISTING catalog search, in place (its browse state is
  // the free public-domain catalog), exactly as Home and ScanScore mount it.
  if (showLibrarySearch) {
    return <FindPieceScreen onClose={() => setShowLibrarySearch(false)} />;
  }

  if (loading) {
    return (
      <View style={styles.container}>
        <Text style={styles.emptySubtitle}>Loading your library…</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* WHAT THIS TAB HOLDS (VC73 P1). The tab is "My Library" now, and the
          catalog search is its own top-level door, so the two can no longer be
          confused. This line says what is IN here: the pieces the user kept —
          imported files and scanned scores — plus any practice take they chose
          to save into the library. */}
      <View style={styles.libraryHeader}>
        <Text style={styles.librarySubtitle}>
          Saved pieces and practice takes — everything you kept, on this device.
        </Text>
      </View>
      {sorted.length === 0 ? (
        <ScrollView contentContainerStyle={styles.emptyScroll}>
          <View style={styles.empty}>
            <Text style={styles.emptyIcon}>🎼</Text>
            <Text style={styles.emptyTitle}>Your library is empty</Text>
            <Text style={styles.emptySubtitle}>
              Import a PDF, MusicXML, MIDI or Guitar Pro file, or scan a paper
              score with your camera. Files are stored on your device and work
              offline. Transposed copies you save from the Notation editor land
              here too.
            </Text>
          </View>
          {renderMelodyExcerpts()}
        </ScrollView>
      ) : (
        <FlatList
          data={sorted}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          ListFooterComponent={renderMelodyExcerpts()}
          contentContainerStyle={styles.listContent}
        />
      )}

      {/* THE ROW MENU, DRAWN BY US (vc69 F). An Alert with five buttons is a
          menu Android quietly truncates to three — it is how Delete went missing
          on vc68. This Modal draws every entry in LIBRARY_ROW_MENU, so the number
          of options is our own source's fact, not the platform's limit. The
          backdrop tap and Cancel both close it; nothing else does. */}
      <Modal
        visible={menuTarget !== null}
        transparent
        animationType="fade"
        onRequestClose={closeItemMenu}
      >
        <Pressable
          style={styles.menuBackdrop}
          onPress={closeItemMenu}
          accessibilityRole="button"
          accessibilityLabel="Close the menu"
        >
          <View
            style={styles.menuSheet}
            onStartShouldSetResponder={() => true}
          >
            <Text style={styles.menuTitle} numberOfLines={2}>
              {menuTarget?.title ?? ''}
            </Text>
            <Text style={styles.menuSubtitle}>{LIBRARY_ROW_MENU_TITLE}</Text>
            {LIBRARY_ROW_MENU.map((entry) => (
              <Pressable
                key={entry.action}
                style={({ pressed }) => [
                  styles.menuRow,
                  pressed && styles.menuRowPressed,
                ]}
                onPress={() => runMenuAction(entry.action)}
                accessibilityRole="button"
                accessibilityLabel={entry.label}
              >
                <Ionicons
                  name={entry.icon as keyof typeof Ionicons.glyphMap}
                  size={20}
                  color={
                    entry.destructive ? colors.accent.primary : colors.border.control
                  }
                />
                <Text style={styles.menuRowLabel}>{entry.label}</Text>
              </Pressable>
            ))}
            <Pressable
              style={({ pressed }) => [
                styles.menuRow,
                pressed && styles.menuRowPressed,
              ]}
              onPress={closeItemMenu}
              accessibilityRole="button"
              accessibilityLabel="Cancel"
            >
              <Text style={styles.menuRowCancel}>Cancel</Text>
            </Pressable>
          </View>
        </Pressable>
      </Modal>

      {/* Rename modal (cross-platform, since Alert.prompt is iOS-only) */}
      <Modal
        visible={renameTarget !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setRenameTarget(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Rename item</Text>
            <TextInput
              style={styles.modalInput}
              value={renameValue}
              onChangeText={setRenameValue}
              autoFocus
              selectTextOnFocus
              placeholder="Title"
              placeholderTextColor={theme.subtext}
              onSubmitEditing={confirmRename}
              returnKeyType="done"
            />
            <View style={styles.modalButtons}>
              <Pressable
                style={styles.modalButton}
                onPress={() => setRenameTarget(null)}
              >
                <Text style={styles.modalButtonCancel}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[styles.modalButton, styles.modalButtonConfirm]}
                onPress={confirmRename}
                disabled={!renameValue.trim()}
              >
                <Text style={styles.modalButtonSave}>Save</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* THE ONE "+ ADD MUSIC" SHEET (designer spec §2) — the three rows that every
          add/import affordance in the app collapses into. */}
      <AddMusicSheet
        visible={addMusicOpen}
        onScanLiveScore={handleAddMusicScan}
        onUploadFile={handleAddMusicUpload}
        onBrowseOnlineLibrary={handleAddMusicBrowse}
        onClose={closeAddMusic}
      />
    </View>
  );
};

const baseStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg.canvas,
  },
  listContent: {
    paddingVertical: spacing.s8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.s16,
    paddingVertical: spacing.s12,
    gap: spacing.s12,
    backgroundColor: colors.bg.canvas,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border.subtle,
  },
  rowPressed: {
    backgroundColor: colors.bg.surface,
  },
  rowIcon: {
    width: 44,
    height: 44,
    borderRadius: radius.card,
    backgroundColor: colors.bg.surface,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  thumbnail: {
    width: 44,
    height: 44,
    borderRadius: radius.card,
  },
  rowBody: {
    flex: 1,
  },
  rowTitle: {
    color: colors.text.primary,
    fontSize: 16,
    fontWeight: '600',
  },
  rowMeta: {
    color: colors.text.secondary,
    fontSize: 13,
    marginTop: 2,
  },
  rowBadge: {
    marginTop: 6,
  },
  rowDate: {
    color: colors.text.secondary,
    fontSize: 12,
  },
  /* The visible row-menu trigger: a 44 pt target at the trailing edge, drawn in
     the design system's control token (#6F7A92, 4.31:1 — the colour the spec
     reserves for anything tappable). Press feedback is the spec's tint, not a
     new colour. */
  rowMenu: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowMenuPressed: {
    backgroundColor: colors.bg.surfaceTinted,
  },
  /* "Soon" badge for a row whose format has no viewer yet — the honest stand-in
     for a chevron that promised an open the tap cannot deliver (same badge
     treatment as Find-a-Piece). */
  badge: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    borderRadius: radius.pill,
    paddingHorizontal: spacing.s8,
    paddingVertical: spacing.s4,
    overflow: 'hidden',
  },
  badgeSoon: {
    color: colors.text.secondary,
    backgroundColor: colors.bg.canvas,
    borderWidth: 1,
    borderColor: colors.border.subtle,
  },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.s32,
  },
  emptyIcon: {
    fontSize: 56,
    marginBottom: spacing.s16,
  },
  emptyTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: colors.text.primary,
    marginBottom: spacing.s8,
  },
  emptySubtitle: {
    fontSize: 15,
    color: colors.text.secondary,
    textAlign: 'center',
    lineHeight: 22,
  },
  /* The one line under the tab header that says what "My Library" holds. */
  libraryHeader: {
    paddingHorizontal: spacing.s16,
    paddingTop: spacing.s12,
    paddingBottom: spacing.s4,
  },
  librarySubtitle: {
    fontSize: 13,
    color: colors.text.secondary,
    lineHeight: 18,
  },
  /* The empty-library state scrolls so the bundled melody excerpts below it
     stay reachable (vc74 P1 #4). */
  emptyScroll: {
    paddingBottom: spacing.s24,
  },
  /* The bundled melody excerpts section (vc74 P1 #4): heading, one honest line,
     then the shared MelodyExcerptRow rows. */
  excerptSection: {
    paddingHorizontal: spacing.s16,
    paddingTop: spacing.s16,
    paddingBottom: spacing.s24,
  },
  excerptHeading: {
    color: colors.text.primary,
    fontSize: 15,
    fontWeight: '700',
    marginBottom: spacing.s4,
  },
  excerptHint: {
    color: colors.text.secondary,
    fontSize: 12,
    lineHeight: 17,
    marginBottom: spacing.s12,
  },
  /* THE RENDERED ROW MENU (vc69 F). Same shape language as the rename modal —
     a dimmed backdrop and one surface card — but the rows are the menu itself,
     each a 44 pt target with its label on the left of a control-token glyph. */
  menuBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.s24,
  },
  menuSheet: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: colors.bg.surface,
    borderRadius: radius.modal,
    paddingVertical: spacing.s8,
  },
  menuTitle: {
    color: colors.text.primary,
    fontSize: 16,
    fontWeight: '700',
    paddingHorizontal: spacing.s16,
    paddingTop: spacing.s8,
  },
  menuSubtitle: {
    color: colors.text.secondary,
    fontSize: 13,
    paddingHorizontal: spacing.s16,
    paddingBottom: spacing.s8,
  },
  menuRow: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s12,
    paddingHorizontal: spacing.s16,
  },
  menuRowPressed: {
    backgroundColor: colors.bg.surfaceTinted,
  },
  menuRowLabel: {
    color: colors.text.primary,
    fontSize: 16,
    fontWeight: '600',
  },
  menuRowCancel: {
    color: colors.text.secondary,
    fontSize: 15,
    fontWeight: '600',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.s24,
  },
  modalCard: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: colors.bg.surface,
    borderRadius: radius.modal,
    padding: 20,
  },
  modalTitle: {
    color: colors.text.primary,
    fontSize: 17,
    fontWeight: '700',
    marginBottom: 14,
  },
  modalInput: {
    backgroundColor: colors.bg.canvas,
    borderWidth: 1,
    borderColor: colors.border.control,
    borderRadius: radius.card,
    color: colors.text.primary,
    paddingHorizontal: spacing.s12,
    paddingVertical: 10,
    fontSize: 16,
  },
  modalButtons: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.s8,
    marginTop: spacing.s16,
  },
  modalButton: {
    paddingVertical: spacing.s8,
    paddingHorizontal: spacing.s16,
    borderRadius: radius.pill,
  },
  modalButtonConfirm: {
    backgroundColor: colors.brand.anchor,
  },
  modalButtonCancel: {
    color: colors.text.secondary,
    fontSize: 15,
    fontWeight: '600',
  },
  modalButtonSave: {
    color: colors.bg.surface,
    fontSize: 15,
    fontWeight: '700',
  },
});

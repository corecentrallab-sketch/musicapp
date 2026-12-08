/**
 * src/services/libraryRowMenu.ts — THE LIBRARY ROW MENU, as data plus one
 * dispatcher.
 *
 * THE DEFECT THIS EXISTS FOR (vc68 step 9, owner 12-04). The row menu was one
 * `Alert.alert(title, 'Library item options', [Cancel, Rename, Send to cloud,
 * Share, Delete])` — five buttons. Android's alert dialog shows at most THREE,
 * and it drops the extras without saying so: on the owner's handset the sheet
 * read Cancel / Rename / Send to cloud, and DELETE WAS NEVER DRAWN. The feature
 * had shipped; the platform silently removed it. No string-matching gate could
 * see that, because the source said `Delete` and the phone said nothing.
 *
 * THE FIX IS TO STOP ASKING THE PLATFORM TO DRAW OUR MENU. The screen renders
 * the list itself, in a Modal, from `LIBRARY_ROW_MENU` — so how many options it
 * has is a fact about our own source, not about the device's dialog limits.
 * Every tap goes through `runLibraryRowMenuAction`, so the four actions have one
 * dispatch point instead of five inline closures.
 *
 * DELETE KEEPS ITS CONFIRM. `runLibraryRowMenuAction('delete', …)` asks
 * `confirmDelete` FIRST and removes nothing unless it resolves true; the order
 * (confirm → removeLibraryItem(id) → reload) is pinned by
 * `scripts/libraryRowMenuModal.test.ts`, because "delete works" and "delete
 * works without asking" are different products.
 *
 * Pure data + one async function: no React Native, no device, no store imports,
 * so the tier1 gate runs the real dispatch rather than reading the screen's text.
 */
import type { LibraryItem } from '../types';

/** The four things a Library row can do. Adding one here adds it to the menu. */
export type LibraryRowMenuAction = 'rename' | 'sendToCloud' | 'share' | 'delete';

export interface LibraryRowMenuEntry {
  action: LibraryRowMenuAction;
  /** The row's visible text. */
  label: string;
  /** An Ionicons glyph name — the screen draws the list without a second table. */
  icon: string;
  /**
   * Drawn in the crimson icon-fill token. Crimson is 3.83:1, so it stays on the
   * GLYPH (an icon fill, which the spec allows) and never on the small text
   * label next to it.
   */
  destructive?: boolean;
}

/** The menu, in the order it is drawn. Delete is last, and it is here. */
export const LIBRARY_ROW_MENU: readonly LibraryRowMenuEntry[] = [
  { action: 'rename', label: 'Rename', icon: 'pencil' },
  { action: 'sendToCloud', label: 'Send to cloud', icon: 'cloud-upload-outline' },
  { action: 'share', label: 'Share', icon: 'share-outline' },
  { action: 'delete', label: 'Delete', icon: 'trash-outline', destructive: true },
];

/**
 * The menu's own heading, kept as the copy the Alert used to carry so the
 * surface still says the same thing it always said.
 */
export const LIBRARY_ROW_MENU_TITLE = 'Library item options';

/** The labels the menu draws, in order — what a user can actually see. */
export function libraryRowMenuLabels(): string[] {
  return LIBRARY_ROW_MENU.map((entry) => entry.label);
}

/** Everything the dispatcher is allowed to touch. The screen supplies it. */
export interface LibraryRowMenuHandlers {
  /** Opens the rename dialog — no store write happens here. */
  beginRename: (item: LibraryItem) => void;
  sendToCloud: (item: LibraryItem) => Promise<void> | void;
  share: (item: LibraryItem) => Promise<void> | void;
  /** Asks the user. Resolves TRUE only when they confirmed the delete. */
  confirmDelete: (item: LibraryItem) => Promise<boolean>;
  removeLibraryItem: (id: string) => Promise<void> | void;
  /** Re-reads the library so the removed row leaves the list. */
  reload: () => Promise<void> | void;
}

/**
 * Run one menu action. The ONE dispatch point behind every row of the menu.
 *
 * Delete is ordered deliberately: confirm, then remove, then reload. A false
 * answer from the confirm stops the chain before anything is touched.
 */
export async function runLibraryRowMenuAction(
  action: LibraryRowMenuAction,
  item: LibraryItem,
  handlers: LibraryRowMenuHandlers
): Promise<void> {
  switch (action) {
    case 'rename':
      handlers.beginRename(item);
      return;
    case 'sendToCloud':
      await handlers.sendToCloud(item);
      return;
    case 'share':
      await handlers.share(item);
      return;
    case 'delete':
      if (!(await handlers.confirmDelete(item))) return;
      await handlers.removeLibraryItem(item.id);
      await handlers.reload();
      return;
  }
}

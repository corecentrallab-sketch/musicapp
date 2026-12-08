/**
 * libraryRowMenuModal — THE LIBRARY ROW MENU IS DRAWN BY US, AND DELETE IS IN IT.
 *
 * THE DEFECT (vc68 step 9, owner 12-04). The row menu was one `Alert.alert` with
 * five buttons: Cancel / Rename / Send to cloud / Share / Delete. Android's alert
 * dialog shows at most THREE and drops the rest without a word, so on the owner's
 * handset the menu ended at "Send to cloud" — Delete was never drawn. The source
 * said `Delete`, the phone said nothing, and a string-matching gate could not
 * tell the difference. That is why this suite runs the REAL dispatch and asserts
 * the ORDER of side effects, not the text of an Alert.
 *
 * WHAT IS PINNED:
 *   1. The menu the screen draws CONTAINS Delete (plus Rename / Send to cloud /
 *      Share) — it comes from `LIBRARY_ROW_MENU`, so its length is our fact.
 *   2. Choosing Delete asks first, then removes `removeLibraryItem(id)`, then
 *      `reload()` — in that order, and the id, never the object.
 *   3. A refused confirm removes nothing and reloads nothing.
 *   4. Rename / Send to cloud / Share each reach their own handler, and nothing
 *      else (no accidental delete on the way through).
 *   5. The screen renders that list from `menuTarget` in a Modal and dispatches
 *      through `runLibraryRowMenuAction`; the five-button Alert is gone.
 */
import {
  LIBRARY_ROW_MENU,
  LIBRARY_ROW_MENU_TITLE,
  libraryRowMenuLabels,
  runLibraryRowMenuAction,
} from '../src/services/libraryRowMenu';
import type { LibraryRowMenuHandlers } from '../src/services/libraryRowMenu';
import type { LibraryItem } from '../src/types';

// The tier1 tsconfig compiles with `types: []`, so there are no Node typings —
// same convention as the repo's other source-scan suites.
declare const require: (name: string) => any;
declare const process: { cwd(): string; exit(code: number): void };
declare const console: { log(...args: unknown[]): void };

const fs = require('fs');
const path = require('path');

let failures = 0;
function ok(name: string, condition: boolean, detail?: string): void {
  if (condition) {
    console.log(`  ok  ${name}`);
  } else {
    failures++;
    console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

const root = process.cwd();
function read(rel: string): string {
  return String(fs.readFileSync(path.join(root, rel), 'utf8'));
}
/** Code only: a guard that matches its own explanatory comment guards nothing. */
function code(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
}

const ITEM: LibraryItem = {
  id: 'item-42',
  kind: 'pdf',
  title: 'Für Elise',
  pageCount: 3,
  sizeBytes: 2048,
  createdAt: '2026-12-01T00:00:00.000Z',
};

/**
 * A recorder, not a mock: it remembers the ORDER every handler fired in, which
 * is the only way to see "confirm, then remove, then reload".
 */
function recorder(confirmAnswer: boolean): {
  calls: string[];
  handlers: LibraryRowMenuHandlers;
} {
  const calls: string[] = [];
  return {
    calls,
    handlers: {
      beginRename: (item: LibraryItem) => {
        calls.push('rename:' + item.id);
      },
      sendToCloud: (item: LibraryItem) => {
        calls.push('cloud:' + item.id);
      },
      share: (item: LibraryItem) => {
        calls.push('share:' + item.id);
      },
      confirmDelete: (item: LibraryItem) => {
        calls.push('confirm:' + item.id);
        return Promise.resolve(confirmAnswer);
      },
      removeLibraryItem: (id: string) => {
        calls.push('remove:' + id);
      },
      reload: () => {
        calls.push('reload');
      },
    },
  };
}

function same(actual: string[]): string {
  return `[${actual.join(' → ')}]`;
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('RowMenuModal (1/3) — the menu the screen draws CONTAINS Delete');
// ─────────────────────────────────────────────────────────────────────────────

const labels = libraryRowMenuLabels();
ok(
  'the menu has a Delete entry',
  labels.indexOf('Delete') >= 0,
  `menu is [${labels.join(', ')}]`,
);
// MUTATION: drop the delete entry from LIBRARY_ROW_MENU and both of these fail —
// that is exactly the vc68 state, where Delete existed only in an Alert.
ok(
  'Delete dispatches the delete action and is marked destructive',
  LIBRARY_ROW_MENU.some((e) => e.label === 'Delete' && e.action === 'delete' && e.destructive === true),
);
ok(
  'Rename, Send to cloud and Share are still there',
  labels.indexOf('Rename') >= 0 &&
    labels.indexOf('Send to cloud') >= 0 &&
    labels.indexOf('Share') >= 0,
  `menu is [${labels.join(', ')}]`,
);
// The menu is drawn by the screen itself, so nothing truncates it: every entry
// in this list gets a row. Five entries would be five rows.
ok('the menu is drawn from one list, not from an alert', LIBRARY_ROW_MENU.length >= 4);
ok('the menu still says what it always said', LIBRARY_ROW_MENU_TITLE === 'Library item options');

// ─────────────────────────────────────────────────────────────────────────────
console.log('RowMenuModal (2/3) — Delete: confirm, THEN removeLibraryItem(id), THEN reload');
// ─────────────────────────────────────────────────────────────────────────────

async function runBehaviour(): Promise<void> {
  {
    const { calls, handlers } = recorder(true);
    await runLibraryRowMenuAction('delete', ITEM, handlers);
    // MUTATION: swap the remove/reload order, drop the reload, or remove before
    // the confirm — each of these breaks the exact sequence.
    ok(
      'delete asks, removes the id, then reloads — in that order',
      calls.length === 3 &&
        calls[0] === 'confirm:' + ITEM.id &&
        calls[1] === 'remove:' + ITEM.id &&
        calls[2] === 'reload',
      same(calls),
    );
    ok(
      'nothing is removed before the user confirms',
      calls.indexOf('confirm:' + ITEM.id) === 0 && calls.indexOf('remove:' + ITEM.id) === 1,
      same(calls),
    );
    ok(
      'the store is called with the id, never the item object',
      calls[1] === 'remove:' + ITEM.id,
      same(calls),
    );
  }

  {
    // MUTATION: ignore the confirm's answer and this deletes a row the user kept.
    const { calls, handlers } = recorder(false);
    await runLibraryRowMenuAction('delete', ITEM, handlers);
    ok(
      'a refused confirm removes nothing and reloads nothing',
      calls.length === 1 && calls[0] === 'confirm:' + ITEM.id,
      same(calls),
    );
  }

  {
    const { calls, handlers } = recorder(true);
    await runLibraryRowMenuAction('rename', ITEM, handlers);
    ok(
      'rename opens the rename dialog and touches nothing else',
      calls.length === 1 && calls[0] === 'rename:' + ITEM.id,
      same(calls),
    );
  }

  {
    const { calls, handlers } = recorder(true);
    await runLibraryRowMenuAction('sendToCloud', ITEM, handlers);
    ok(
      'send to cloud reaches only the cloud handler',
      calls.length === 1 && calls[0] === 'cloud:' + ITEM.id,
      same(calls),
    );
  }

  {
    const { calls, handlers } = recorder(true);
    await runLibraryRowMenuAction('share', ITEM, handlers);
    ok(
      'share reaches only the share handler',
      calls.length === 1 && calls[0] === 'share:' + ITEM.id,
      same(calls),
    );
  }
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('RowMenuModal (3/3) — the screen RENDERS the menu from menuTarget');
// ─────────────────────────────────────────────────────────────────────────────

const screen = code(read('src/screens/LibraryScreen.tsx'));

/** The `runMenuAction` body — the one dispatch point behind every row. */
function dispatchBody(source: string): string {
  const start = source.indexOf('const runMenuAction = useCallback(');
  if (start < 0) return '';
  const end = source.indexOf('[menuTarget, menuHandlers]', start);
  return end < 0 ? source.slice(start) : source.slice(start, end);
}
const dispatch = dispatchBody(screen);

ok('the screen keeps a menuTarget for the open menu', /useState<LibraryItem \| null>\(null\)/.test(screen) && screen.indexOf('menuTarget') >= 0);
// MUTATION: render the menu with `visible={true}` (or drop the Modal) and this fails.
ok(
  'a Modal is driven by menuTarget, not by an Alert',
  /<Modal[\s\S]*?visible=\{menuTarget !== null\}/.test(screen),
);
ok(
  'every menu entry is drawn from LIBRARY_ROW_MENU',
  /LIBRARY_ROW_MENU\.map\(/.test(screen),
);
ok(
  'a tapped entry goes through runLibraryRowMenuAction',
  dispatch.indexOf('runLibraryRowMenuAction(action, item, menuHandlers)') >= 0,
  dispatch.replace(/\s+/g, ' ').slice(0, 160),
);
// MUTATION: put the five-button Alert back and this fails — it is the defect.
ok(
  'the five-button Alert menu is gone',
  !/Alert\.alert\(\s*item\.title/.test(screen) && !/Library item options',\s*\[/.test(screen),
);
// The confirm is kept, and it is two buttons — the count every platform draws.
const confirm = screen.slice(
  screen.indexOf('const confirmDeleteItem = useCallback('),
  screen.indexOf('const menuHandlers = useMemo'),
);
ok('delete still asks before it removes anything', confirm.indexOf("'Delete item'") >= 0);
ok(
  'the confirm offers exactly Cancel and Delete',
  (confirm.match(/text: '/g) || []).length === 2 &&
    confirm.indexOf("text: 'Cancel'") >= 0 &&
    confirm.indexOf("text: 'Delete'") >= 0,
);
ok(
  'a dismissed confirm resolves false, so a back-press deletes nothing',
  /onDismiss: \(\) => resolve\(false\)/.test(confirm),
);

runBehaviour().then(() => {
  if (failures > 0) {
    console.log(`\nRowMenuModal: ${failures} guard(s) failed`);
    process.exit(1);
  }
  console.log('\nRowMenuModal: all guards passed');
});

export {};

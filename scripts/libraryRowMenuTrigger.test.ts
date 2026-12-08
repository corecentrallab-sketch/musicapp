/**
 * THE LIBRARY ROW'S MENU MUST BE VISIBLE, NOT ONLY LONG-PRESSABLE.
 *
 * THE DEFECT THE OWNER REPORTED. Every Library row has carried the full item
 * menu — Rename / Send to cloud / Share / Delete — behind `onLongPress` since it
 * shipped, so on vc67 the owner long-pressed nothing, saw no delete, and reported
 * the feature missing. R20 recorded the finding: the feature is there, its
 * DISCOVERABILITY is not. A gesture nothing on screen announces is invisible, and
 * delete cannot be found through it.
 *
 * THE RULE THIS SUITE PINS:
 *   1. The row renders a VISIBLE trigger — a Pressable with a glyph in it — whose
 *      own onPress opens the SAME showItemMenu the long-press opens.
 *   2. That trigger is a 44 pt target and is drawn in the design system's control
 *      token (#6F7A92), with no new hex literal anywhere in the change.
 *   3. Nothing that already worked was removed to make room: onLongPress stays,
 *      and the delete path keeps its own confirm Alert.
 *
 * Source-scan style, like the repo's other UI contracts: the defect is which
 * affordance the row renders, which is exactly what the screen's source says.
 */
declare const require: (name: string) => any;
declare const process: { cwd(): string; exit(code: number): void };
declare const console: { log(...args: unknown[]): void };

// This suite is a MODULE (`export {}` at the end): the tier1 project compiles
// every script into one scope, and a global `declare const process` here would
// collide with the same declaration in the repo's other suites.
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

const screen = code(read('src/screens/LibraryScreen.tsx'));
const tokens = code(read('src/theme/tokens.ts'));

/** The `renderItem` callback body — the row the list actually draws. */
function renderItemBody(source: string): string {
  const start = source.indexOf('const renderItem = useCallback(');
  if (start < 0) return '';
  const end = source.indexOf('[abcTexts, openItem, openItemMenu]', start);
  return end < 0 ? source.slice(start) : source.slice(start, end);
}
const row = renderItemBody(screen);

// ─────────────────────────────────────────────────────────────────────────────
console.log('RowMenu (1/4) — the row renders a VISIBLE menu trigger');
// ─────────────────────────────────────────────────────────────────────────────

ok('the row renderer is found in the screen', row.length > 0);
// MUTATION: delete the trailing Pressable (back to long-press only, the vc67
// state the owner tested) and every guard in this block fails.
ok(
  'the row renders its own menu Pressable',
  row.includes('onPress={() => openItemMenu(item)}'),
);
ok(
  'that trigger carries a glyph a user can see (not an empty target)',
  /name="ellipsis-horizontal"/.test(row),
);
ok(
  'the trigger is announced to screen readers',
  row.includes('accessibilityRole="button"') && row.includes('accessibilityLabel={`Options for ${item.title}'),
);
ok(
  'the trigger is a sibling of the row content, not buried in the open handler',
  row.lastIndexOf('openItemMenu(item)') > row.indexOf('styles.rowBody'),
);

// ─────────────────────────────────────────────────────────────────────────────
console.log('RowMenu (2/4) — 44 pt target, drawn in the #6F7A92 control token');
// ─────────────────────────────────────────────────────────────────────────────

function styleBody(name: string): string {
  const start = screen.indexOf(`\n  ${name}: {`);
  if (start < 0) return '';
  const end = screen.indexOf('\n  },', start);
  return end < 0 ? '' : screen.slice(start, end);
}
const menuStyle = styleBody('rowMenu');
ok('the trigger has a style of its own', menuStyle.length > 0);
// MUTATION: shrink the target to e.g. width: 24 and this fails — a 20 pt glyph
// with a 24 pt box is below the spec's 44 pt minimum.
ok(
  'the trigger is a 44 pt target',
  /width:\s*44\b/.test(menuStyle) && /height:\s*44\b/.test(menuStyle),
  menuStyle.replace(/\s+/g, ' '),
);
// MUTATION: swap `colors.border.control` for any literal ('#8A909D') and this
// fails — the spec's tappable colour is the token, never a new hex.
ok(
  'the glyph is drawn in the control token, not a literal',
  row.includes('color={colors.border.control}'),
);
ok(
  'the control token is #6F7A92 in the one token source',
  /control:\s*'#6F7A92'/.test(tokens),
);
// The change adds no colour: the press tint is an existing surface token.
ok(
  'the press state reuses an existing surface token',
  /backgroundColor:\s*colors\.bg\.surfaceTinted/.test(styleBody('rowMenuPressed')),
);
const rowHex = (row.match(/#[0-9A-Fa-f]{3,8}\b/g) || []).length;
ok('the row renderer introduces no hex literal', rowHex === 0, `${rowHex} found`);

// ─────────────────────────────────────────────────────────────────────────────
console.log('RowMenu (3/4) — the long-press and the delete confirm are untouched');
// ─────────────────────────────────────────────────────────────────────────────

// MUTATION: move the menu to onPress-only (dropping onLongPress) and this fails.
ok('the long-press still opens the same menu', row.includes('onLongPress={() => openItemMenu(item)}'));
ok('the row tap still opens the item', row.includes('onPress={() => openItem(item)}'));
// vc69 F moved the menu's CONTENTS out of an Alert (Android dropped Delete from
// five buttons) and into `services/libraryRowMenu`, rendered by the screen. The
// menu's shape is pinned there; what must survive here is that every option the
// Alert used to carry is still on offer, and that Delete still asks first.
const menuService = code(read('src/services/libraryRowMenu.ts'));
// MUTATION: remove the Delete entry (or its confirm) and this fails.
ok(
  'the menu still offers Delete',
  /label: 'Delete'/.test(menuService) && /action: 'delete'/.test(menuService),
);
ok('the menu still offers Rename, Share and Send to cloud',
  /label: 'Rename'/.test(menuService) && /label: 'Share'/.test(menuService) &&
    /label: 'Send to cloud'/.test(menuService));
const confirmBlock = screen.slice(
  screen.indexOf('const confirmDeleteItem = useCallback('),
  screen.indexOf('const menuHandlers = useMemo'),
);
ok(
  'delete still asks before it removes anything',
  confirmBlock.includes("'Delete item'") && /Alert\.alert\(\s*'Delete item'/.test(confirmBlock),
);
ok('delete still removes through the library store', /^\s*removeLibraryItem,\s*$/m.test(screen));

// ─────────────────────────────────────────────────────────────────────────────
console.log('RowMenu (4/4) — one menu, two ways in (never two menus)');
// ─────────────────────────────────────────────────────────────────────────────

// Both affordances must call the SAME callback: a second inline Alert would let
// the two drift, and a new option added to one would be missing from the other.
const menuCalls = (row.match(/openItemMenu\(item\)/g) || []).length;
ok('both affordances open the one row menu', menuCalls === 2, `${menuCalls} call(s)`);
ok(
  'the row renderer declares no Alert of its own',
  !/Alert\.alert\(/.test(row),
);

if (failures > 0) {
  console.log(`\nRowMenu: ${failures} guard(s) failed`);
  process.exit(1);
}
console.log('\nRowMenu: all guards passed');

// Keeps this file a module (see the note at the top): without it every
// `declare const` above lands in the global scope and collides.
export {};

/**
 * vc69 D — NO SCROLLABLE CONTENT SITS IN THE FOOTER BAND (owner 12-04, vc68 step 5).
 *
 * THE OWNER'S FAILURE, three times over. Live text sat under the media/footer bar
 * on the take screen ("e.g. bars 12–16, the run at the end"), on the reader
 * ("Reading, transposing, saving and sharing are free through launch") and on the
 * hum screen (the last staff of the score). Each earlier round answered it by
 * raising ONE screen's `paddingBottom`, which is why it came back: on an
 * edge-to-edge Android window the system navigation bar is painted OVER the app,
 * so content padding only clears it at the very end of a scroll, and never clears
 * it at all for a view docked to the bottom of the screen.
 *
 * THE INVARIANT THIS SUITE PINS:
 *   1. There is ONE screen frame (`components/ScreenFrame`) and it reserves the
 *      device's bottom inset on its own root — the VIEWPORT is inset, not just the
 *      content, so nothing a screen scrolls or docks can be drawn inside the band.
 *   2. The three surfaces the owner named render their whole body INSIDE that
 *      frame. No `styles.container` root of theirs is left unwrapped, so a fourth
 *      padding tweak cannot re-introduce the defect screen by screen.
 *   3. The arithmetic is one pure function (`screenFrameBottomInset`), and it is
 *      honest about junk input.
 *
 * MUTATION-PROVEN BOTH WAYS: the negative fixtures below are the pre-fix shapes,
 * and they must FAIL the same scans the shipped files pass. Drop the
 * `paddingBottom` from `ScreenFrame` (or put one screen's root back to a plain
 * `<View>`) and this suite goes red with no recompile — the scans read the `.tsx`
 * at RUNTIME, comments masked.
 */
import { maskComments } from '../src/services/modalBackContract';
import {
  TAB_BAR_CONTENT_HEIGHT,
  screenFrameBottomInset,
  tabBarHeight,
} from '../src/services/tabBarLayout';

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
  return fs.readFileSync(path.join(root, rel), 'utf8');
}
function code(source: string): string {
  return maskComments(source);
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('FooterBand (1/4) — the band is one pure number, and it is honest about junk');
// ─────────────────────────────────────────────────────────────────────────────

// A three-button Android navigation bar is 48 dp; a gesture bar is ~24 dp. Both
// must reserve exactly what the device reports — never more (which would leave a
// dead strip) and never less (which is the defect).
ok('a 48 dp navigation bar reserves 48', screenFrameBottomInset(48) === 48);
ok('a 24 dp gesture bar reserves 24', screenFrameBottomInset(24) === 24);
// MUTATION: return a constant (e.g. `24`) instead of the inset and both of the
// two checks above fail — a frame that guesses cannot follow the device.
ok('no device inset reserves nothing, so a full-screen device loses no height',
  screenFrameBottomInset(0) === 0);
ok('junk input reserves nothing rather than NaN',
  screenFrameBottomInset(NaN) === 0 && screenFrameBottomInset(Infinity) === 0);
ok('a negative inset reserves nothing', screenFrameBottomInset(-12) === 0);
// The band is a real strip: it can never be smaller than the inset the OS paints.
ok('the reserve is never less than the inset the OS paints',
  [0, 12, 24, 34, 48, 96].every((n) => screenFrameBottomInset(n) >= (n > 0 ? n : 0)));

// ─────────────────────────────────────────────────────────────────────────────
console.log('FooterBand (2/4) — ONE frame, and it insets the viewport');
// ─────────────────────────────────────────────────────────────────────────────

const frameSrc = read('src/components/ScreenFrame.tsx');
const frame = code(frameSrc);

/** The shape the frame must have. Used positively on the file, negatively on the
 *  pre-fix shape — a scan that cannot fail is a blind gate. */
function frameReservesBand(source: string): boolean {
  const src = code(source);
  return (
    src.indexOf('useSafeAreaInsets') >= 0 &&
    src.indexOf('screenFrameBottomInset(insets.bottom)') >= 0 &&
    /paddingBottom:\s*screenFrameBottomInset\(insets\.bottom\)/.test(src) &&
    src.indexOf('flex: 1') >= 0 &&
    /export const ScreenFrame/.test(src)
  );
}

// PRE-FIX SHAPE: a frame that renders a plain flex box and forgets the band. It
// is exactly what the three screens had (their own `<View style={styles.container}>`).
const PRE_FIX_FRAME = `
export const ScreenFrame: React.FC<Props> = ({ children, style }) => (
  <View style={[styles.frame, style]}>{children}</View>
);
const styles = StyleSheet.create({ frame: { flex: 1 } });
`;

ok('the frame exists and reserves the band', frameReservesBand(frameSrc),
  'ScreenFrame.tsx does not apply screenFrameBottomInset(insets.bottom) as paddingBottom');
ok('a frame that forgets the band fails the same scan',
  frameReservesBand(PRE_FIX_FRAME) === false,
  'the pre-fix frame passed — the scan is blind');
// A commented-out reservation is not a reservation.
ok('a commented-out reservation does not count',
  frameReservesBand('// paddingBottom: screenFrameBottomInset(insets.bottom)\n' + PRE_FIX_FRAME) === false);
// The frame owns the ONE number: it may not carry a hand-typed inset.
const frameHex = (frame.match(/paddingBottom:\s*\d+/g) || []).length;
ok('the frame carries no hand-typed bottom padding', frameHex === 0, `${frameHex} literal(s)`);

// ─────────────────────────────────────────────────────────────────────────────
console.log('FooterBand (3/4) — the three screens the owner named render inside it');
// ─────────────────────────────────────────────────────────────────────────────

interface Surface {
  file: string;
  roots: number;
  what: string;
}

const SURFACES: Surface[] = [
  {
    file: 'src/screens/PracticeVideoScreen.tsx',
    roots: 3,
    what: 'the take screen ("e.g. bars 12–16, the run at the end")',
  },
  {
    file: 'src/screens/TransposedScoreReaderScreen.tsx',
    roots: 1,
    what: 'the reader ("… are free through launch")',
  },
  {
    file: 'src/components/MelodyCaptureWindow.tsx',
    roots: 1,
    what: 'the hum screen (the last staff of the score)',
  },
];

function countOf(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1;
}

for (const surface of SURFACES) {
  const src = read(surface.file);
  const masked = code(src);
  // FLOOR — a failed read must not pass vacuously.
  ok(`${surface.file} was actually read`, src.length > 2000, `${src.length} bytes`);
  ok(
    `${surface.what} imports the one frame`,
    masked.indexOf("from '../components/ScreenFrame'") >= 0 ||
      masked.indexOf("from './ScreenFrame'") >= 0,
  );
  const framed = countOf(masked, '<ScreenFrame style={styles.container}>');
  ok(
    `${surface.what}: every screen root is framed (${surface.roots})`,
    framed === surface.roots,
    `${framed} framed root(s), expected ${surface.roots}`,
  );
  // MUTATION: put ONE root back to `<View style={styles.container}>` — the count
  // above drops and this one names the defect: a root left outside the band.
  const bare = countOf(masked, '<View style={styles.container}>');
  ok(
    `${surface.what}: no root is left outside the band`,
    bare === 0,
    `${bare} unframed root(s)`,
  );
}

// The pre-fix root, verbatim — it must fail the "no root outside the band" scan.
const PRE_FIX_ROOT = 'return (<View style={styles.container}><ScrollView /></View>);';
ok(
  'the pre-fix root shape fails the framed-root scan',
  countOf(code(PRE_FIX_ROOT), '<ScreenFrame style={styles.container}>') === 0 &&
    countOf(code(PRE_FIX_ROOT), '<View style={styles.container}>') === 1,
);

// ─────────────────────────────────────────────────────────────────────────────
console.log('FooterBand (4/4) — the band and the tab bar cannot disagree');
// ─────────────────────────────────────────────────────────────────────────────

// The tab bar and the frame read the same layout module, so a device with a 48 dp
// navigation bar gets 48 dp reserved by the frame AND 48 dp added to the bar.
ok('the tab bar still adds the same inset it always did',
  tabBarHeight(48) === TAB_BAR_CONTENT_HEIGHT + 48 && tabBarHeight(0) === TAB_BAR_CONTENT_HEIGHT);
ok('the frame and the tab bar read the inset the same way',
  screenFrameBottomInset(48) === tabBarHeight(48) - TAB_BAR_CONTENT_HEIGHT);
// The frame is the ONE place the band is reserved: the three surfaces no longer
// carry a hand-rolled inset of their own at their root.
for (const surface of SURFACES) {
  const masked = code(read(surface.file));
  const rootStyle = masked.slice(masked.indexOf('<ScreenFrame style={styles.container}>'),
    masked.indexOf('<ScreenFrame style={styles.container}>') + 120);
  ok(`${surface.file}: the framed root adds no second inset of its own`,
    rootStyle.indexOf('paddingBottom') < 0, rootStyle.replace(/\s+/g, ' '));
}

if (failures > 0) {
  console.log(`\nFooterBand: ${failures} guard(s) failed`);
  process.exit(1);
}
console.log('\nFooterBand: all guards passed');

// Keeps this file a module: the tier1 project compiles every suite into one
// scope, and the `declare const` block above would otherwise land globally.
export {};

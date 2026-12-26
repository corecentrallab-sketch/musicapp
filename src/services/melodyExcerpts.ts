/**
 * melodyExcerpts.ts — the bundled ABC melody excerpts, made findable and named
 * for what they are (vc74 P1 #4).
 *
 * THE DEFECT THIS FILE EXISTS FOR. The app ships eight public-domain ABC
 * melodies (`src/data/abcScores.ts`): five full-length melody headliners
 * (Für Elise, Ode to Joy, Twinkle, Greensleeves, Jingle Bells) and three short
 * samples (Canon in D, Happy Birthday, Anvil Chorus). Every one of them is a
 * MELODY LINE ONLY — an excerpt, never the full score. They were reachable from
 * the notation editor's picker and from a saved Library row (which shows the
 * shared SampleBadge for the four-bar ones), but:
 *
 *   • Find a Piece never showed them at all. Typing "twinkle" or "greensleeves"
 *     matched no catalogue row and the screen answered "No pieces match" — the
 *     excerpt existed in the app and the search could not find it.
 *   • My Library only ever listed a bundled melody the user had already saved
 *     as a transposed copy. Nothing listed the eight themselves, so a learner
 *     opening the Library could not discover them.
 *
 * WHAT THIS MODULE OWNS (one place, both screens):
 *   • `melodyExcerptRows(scores)`     — the rows My Library lists, all of them;
 *   • `matchingMelodyExcerpts(scores, query)` — the rows Find a Piece shows for
 *     the user's own words (title or composer, accent-folded, every token must
 *     appear — "fur elise" and "für elise" both find Für Elise);
 *   • the ONE label every row carries — `excerptLine(countAbcBars(abc))`, i.e.
 *     "Bundled melody excerpt — 16 bars. Not the whole piece." The bar count is
 *     read from the score itself, the words are the app's existing honest
 *     excerpt sentence (services/fullScore.ts), and NO row is ever called a
 *     full score or given the catalogue's "Sheet music" badge.
 *
 * The screens (`LibraryScreen`, `FindPieceScreen`) render the shared
 * `components/MelodyExcerptRow` and open the notation editor with the excerpt's
 * own `sourcePieceId`. The source-scan predicates at the bottom of this file
 * pin that wiring; `scripts/vc74P4MelodyExcerpts.test.ts` mutation-probes them.
 *
 * PURE: no react, no react-native, no fs, no network. Compiled by
 * `tsconfig.tier1.json`.
 */
import type { AbcScore } from '../data/abcScores';
import { countAbcBars } from './transposedScore';
import { excerptLine } from './fullScore';
import { maskSource } from './genreFamilies';

/** One bundled melody excerpt, as both screens render it. */
export interface MelodyExcerpt {
  /** The bundled score's own id (`abcScores.ts`) — the editor's sourcePieceId. */
  id: string;
  title: string;
  composer: string;
  /** Bars the score itself holds (never typed by hand). */
  bars: number;
  /** "Bundled melody excerpt — 16 bars. Not the whole piece." */
  label: string;
}

/** The badge every excerpt row carries — an excerpt, never a full score. */
export const MELODY_EXCERPT_BADGE = 'Melody excerpt';

/** The My Library section heading, before the count. */
export const MELODY_EXCERPT_SECTION_TITLE = 'Melody excerpts — bundled in the app';

/** One line under the heading: what these are and what they are not. */
export const MELODY_EXCERPT_SECTION_HINT =
  'Short melody lines built into NoteSnap — free, and not full scores. Tap one to open it in the notation editor.';

/**
 * The one honest label for a bundled excerpt: the app's existing excerpt
 * sentence with the bar count read from the score itself.
 */
export function melodyExcerptLabel(abc: unknown): string {
  return excerptLine(countAbcBars(abc));
}

/**
 * The bundled scores as rows, in their own order. A score with no usable id or
 * title is dropped rather than rendered blank.
 */
export function melodyExcerptRows(scores: unknown): MelodyExcerpt[] {
  if (!Array.isArray(scores)) return [];
  const rows: MelodyExcerpt[] = [];
  for (const raw of scores) {
    if (!raw || typeof raw !== 'object') continue;
    const score = raw as Partial<AbcScore>;
    const id = typeof score.id === 'string' ? score.id.trim() : '';
    const title = typeof score.title === 'string' ? score.title.trim() : '';
    if (id === '' || title === '') continue;
    const bars = countAbcBars(score.abc);
    rows.push({
      id,
      title,
      composer: typeof score.composer === 'string' ? score.composer.trim() : '',
      bars,
      label: excerptLine(bars),
    });
  }
  return rows;
}

/**
 * Fold text for matching: lower case, accents stripped ("Für" → "fur"), curly
 * apostrophes dropped, whitespace collapsed. Deterministic, no locale calls.
 */
export function foldExcerptText(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[\u2018\u2019']/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * The bundled excerpts that answer the user's own words: every token of the
 * query must appear in the folded title or composer. An empty query matches
 * nothing here (the browse state uses `melodyExcerptRows` instead).
 */
export function matchingMelodyExcerpts(scores: unknown, query: unknown): MelodyExcerpt[] {
  const folded = foldExcerptText(query);
  if (folded === '') return [];
  const tokens = folded.split(' ').filter((token) => token.length > 0);
  if (tokens.length === 0) return [];
  return melodyExcerptRows(scores).filter((row) => {
    const haystack = foldExcerptText(`${row.title} ${row.composer}`);
    return tokens.every((token) => haystack.indexOf(token) >= 0);
  });
}

/** "Melody excerpts — bundled in the app (8)" */
export function melodyExcerptSectionTitle(count: number): string {
  const n = Number.isFinite(count) && count > 0 ? Math.round(count) : 0;
  return `${MELODY_EXCERPT_SECTION_TITLE} (${n})`;
}

/**
 * The results heading in Find a Piece: the browse wording when no query is
 * typed, otherwise "3 melody excerpts matching “… ”". Never says "sheet music"
 * or "full score".
 */
export function melodyExcerptResultsHeader(count: number, query?: unknown): string {
  const n = Number.isFinite(count) && count > 0 ? Math.round(count) : 0;
  const q = typeof query === 'string' ? query.trim() : '';
  if (q === '') return melodyExcerptSectionTitle(n);
  const noun = n === 1 ? '1 melody excerpt' : `${n} melody excerpts`;
  return `${noun} matching “${q}”`;
}

// ─── Source-scan guards (a surface cannot silently drop or mislabel the rows) ──

/** The shared row component — the ONE place an excerpt row's words are drawn. */
export const MELODY_EXCERPT_ROW_FILE = 'src/components/MelodyExcerptRow.tsx';
/** My Library — the bundled excerpts listed for discovery. */
export const MELODY_EXCERPT_LIBRARY_FILE = 'src/screens/LibraryScreen.tsx';
/** Find a Piece — the bundled excerpts found by search (and on browse). */
export const MELODY_EXCERPT_FIND_FILE = 'src/screens/FindPieceScreen.tsx';

/** The visible label element: the row's own `label` (derived from the score). */
const VISIBLE_EXCERPT_LABEL =
  /<Text[^>]*style=\{styles\.excerptLabel\}[^>]*>\s*\{excerpt\.label\}\s*<\/Text>/;

/** The one tap: open the bundled score in the notation editor by its own id. */
const OPENS_NOTATION_EDITOR =
  /navigate\('NotationEditor',\s*\{\s*sourcePieceId:\s*excerpt\.id\s*\}\)/;

/** A prop that would hand the words in instead of deriving them. */
const COPY_PROP = /(?:^|[\s{])(label|text|copy|words)\s*\??\s*:/;

/**
 * The row component labels an excerpt AS an excerpt: the visible label is the
 * row's own `excerpt.label` (from `melodyExcerptLabel`), the badge is
 * MELODY_EXCERPT_BADGE, and nothing in the component can call it a full score
 * or wear the catalogue's "Sheet music" badge. The words are never a prop.
 */
export function melodyExcerptRowIsLabelledAsExcerpt(source: unknown): boolean {
  if (typeof source !== 'string') return false;
  const masked = maskSource(source);
  if (masked.length < 600) return false;
  if (!VISIBLE_EXCERPT_LABEL.test(masked)) return false;
  if (masked.indexOf('{MELODY_EXCERPT_BADGE}') < 0) return false;
  if (masked.indexOf('sheetBadgeLabel') >= 0) return false;
  if (masked.indexOf('SHEET_BADGE_') >= 0) return false;
  if (/full score/i.test(masked)) return false;
  if (/sheet music/i.test(masked)) return false;
  if (COPY_PROP.test(masked)) return false;
  return true;
}

/**
 * My Library lists the bundled melody excerpts: rows built from
 * `PUBLIC_DOMAIN_ABC_SCORES` through `melodyExcerptRows`, drawn with the shared
 * row component inside the `library-melody-excerpts` section, in BOTH list
 * branches (footer of the saved list, and the empty-library state), and a tap
 * opens the notation editor with the excerpt's own id.
 */
export function libraryListsMelodyExcerpts(source: unknown): boolean {
  if (typeof source !== 'string') return false;
  const masked = maskSource(source);
  if (masked.length < 8000) return false;
  if (masked.indexOf('melodyExcerptRows(PUBLIC_DOMAIN_ABC_SCORES)') < 0) return false;
  if (masked.indexOf('testID="library-melody-excerpts"') < 0) return false;
  if (masked.indexOf('<MelodyExcerptRow') < 0) return false;
  if (!OPENS_NOTATION_EDITOR.test(masked)) return false;
  // Rendered in the saved-list branch (the FlatList footer) …
  if (masked.indexOf('ListFooterComponent={renderMelodyExcerpts()}') < 0) return false;
  // … and again in the empty-library branch: two mounts, not one.
  const mounts = masked.split('{renderMelodyExcerpts()}').length - 1;
  if (mounts < 2) return false;
  return true;
}

/**
 * Find a Piece finds the bundled melody excerpts: a typed query is matched with
 * `matchingMelodyExcerpts`, the browse state lists them all, the section renders
 * the shared row component, a tap opens the notation editor by id, and a query
 * that matched only an excerpt never also says "No pieces match".
 */
export function findPieceListsMelodyExcerpts(source: unknown): boolean {
  if (typeof source !== 'string') return false;
  const masked = maskSource(source);
  if (masked.length < 20000) return false;
  if (masked.indexOf('matchingMelodyExcerpts(PUBLIC_DOMAIN_ABC_SCORES, trimmedQuery)') < 0) return false;
  if (masked.indexOf('melodyExcerptRows(PUBLIC_DOMAIN_ABC_SCORES)') < 0) return false;
  if (masked.indexOf('testID="melody-excerpt-results"') < 0) return false;
  if (masked.indexOf('<MelodyExcerptRow') < 0) return false;
  if (!OPENS_NOTATION_EDITOR.test(masked)) return false;
  if (masked.indexOf("status === 'empty' && melodyExcerpts.length === 0") < 0) return false;
  return true;
}

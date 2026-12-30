# Daily Timetable

A personal daily planner (sign in with an email code; your data syncs through Supabase): a monthly calendar with a BIG3 / Small
Things memo, a live circular "Time Timer" synced to your schedule, and a
drag-to-plan vertical daily time box — inspired by paper planner layouts.

## Requirements

- Node.js 20+ (Node 22 LTS recommended)
- npm 10+

## Installation

```bash
npm install
```

## Development

```bash
npm run dev
```

Opens a local dev server (Vite prints the URL — typically
`http://localhost:5173`).

## Test

```bash
npm test
```

Runs the full Vitest suite once (unit tests for time/timer/overlap math,
the storage layer, and component-level interaction tests for the
calendar, memo, timer, and timetable). Use `npm run test:watch` for
watch mode while developing.

## Production Build

```bash
npm run build
```

Type-checks the project (`tsc -b`) and produces a static, deployable
bundle in `dist/`. Preview it locally with:

```bash
npm run preview
```

## Deployment

This is a static Vite/React app — no server/API is required.

**Vercel:**

1. Push the repository to GitHub (or any Git provider Vercel supports).
2. In Vercel, "Add New Project" → import the repository.
3. Vercel auto-detects the Vite framework preset:
   - Build command: `npm run build`
   - Output directory: `dist`
4. Deploy. No environment variables or extra config are required for the
   current LocalStorage-only version.

Any other static host (Netlify, Cloudflare Pages, GitHub Pages, S3 +
CDN, etc.) works the same way: run `npm run build` and serve the
contents of `dist/`.

## Data Storage

All data currently lives in the browser's **LocalStorage** — there is no
login and nothing is sent to a server. Each date's data (calendar memo,
timetable events, per-day settings) is stored independently under its
own key, and a separate key holds the global default start/end time for
the daily time box.

Storage access is abstracted behind a small interface
(`src/utils/storage.ts`):

- `StorageAdapter` — a minimal `getItem` / `setItem` / `removeItem`
  contract.
- `LocalStorageAdapter` — the current implementation, backed by
  `window.localStorage`.
- `DataStore` — the app-facing service that owns key naming and JSON
  (de)serialization, built on top of a `StorageAdapter`.

No UI component or hook talks to `localStorage` directly; they only use
the shared `dataStore` instance. Adding an account/database/cloud-sync
backend later means implementing a new adapter (e.g. `SupabaseAdapter`,
`FirebaseAdapter`, `ApiAdapter`) against the same `StorageAdapter`
interface and swapping the instance built at the bottom of
`storage.ts` — no component code needs to change.

## Architecture

```
src/
  components/
    CalendarPanel/   # A: year/month navigation + month grid
    MemoPanel/        # A: BIG3 + Small Things, inline editable lines
    Clock/             # B: live HH:mm clock
    TimeTimer/         # B: current-event/rest detection + circular dial(s)
    Timetable/         # C: 3-column 30-min cell grid, cell-based create/move/resize, per-cell progress
    EventEditor/        # popover: title/time/color/evaluation/delete
    EvaluationPicker/  # ○ / △ / × picker, reused in EventBlock + EventEditor
  hooks/
    useCurrentTime.ts  # ticking Date, drives the live clock/timer/overlay
    useDayData.ts       # loads/saves the selected date's DayData + global settings
  utils/
    time.ts            # HH:mm <-> minutes, cross-midnight "extended minutes" math
    timer.ts           # active-event/REST-block detection, 60-min circle decomposition
    events.ts          # overlap detection (cross-midnight aware)
    rest.ts            # event-internal REST helpers (safe default, 5-min clamp)
    grid.ts            # 30-min slot/row generation, event-to-cell mapping, per-cell progress
    evaluation.ts       # ○ / △ / × <-> internal value mapping
    storage.ts          # StorageAdapter + DataStore (see Data Storage above)
  types/
    index.ts            # DayData, EventItem, TimetableSettings, etc.
  __tests__/            # Vitest + Testing Library suite (see Test above)
```

- **A — Calendar / Memo**: pick a date (year picker, click ‹ › arrows to
  change month, day grid). The BIG3 and Small Things memo below it loads
  and saves per selected date.
- **B — Live Timer**: shows the real current time and a 60-minute
  circular dial, sized to fill the full height of the B panel (which now
  matches A/C's height). It looks up whichever event contains the current
  time (or the REST gap between/after events) in C's timetable and
  displays its title, color, and the time remaining — decomposed into one
  big dial (up to 60 min) plus small overflow dials for anything beyond
  that. The overflow dials are laid out as normal-flow flex siblings
  placed after the main dial (never absolutely positioned), so no matter
  how many are needed they can only extend to the main dial's right/below
  — never overlap or cover it — and they shrink adaptively (via CSS
  container queries) as their count grows, down to a readable minimum
  size.
- **C — Timetable**: a fixed 3-column "Time Box" — an hour-label column
  plus two 30-minute columns (`:00–:30`, `:30–:60`) — covering a
  configurable start/end time (which may cross midnight, e.g. `07:00` →
  `02:00` the next day). All rows are always visible with no internal
  scrolling; each row's height is simply the panel height divided by the
  row count. Interaction is cell-based in 30-minute units: drag across
  empty cells to select a growing/shrinking range, or double-click a
  single empty cell, to open the editor with a temporary (not-yet-saved)
  event — nothing is created until you press **확인** (Confirm); ESC or
  clicking outside discards it. A single click on an existing event just
  selects it (slightly darker, no editor); double-click opens the editor
  for it. A selected event can be removed with Backspace/Delete (ignored
  while typing in the editor's own fields). Drag an event's own cells to
  move it (whole-cell snapping) or grab its first/last cell to resize it
  by whole cells. The editor still allows exact start/end times to
  1-minute precision — the grid always shows every 30-minute cell the
  event's exact time range touches, with the title and ○/△/× evaluation
  drawn once, sized up slightly for longer events, on the middle cell.
  Each event can also reserve internal **REST** minutes (±5 min, via the
  editor) taken out of its own tail end — the B timer treats that tail as
  gray REST once the active portion ends, and the grid renders it as a
  gray region (sized to the exact minute, not rounded to the 30-min grid)
  layered under the same left-to-right "elapsed time" progress fill
  (`mix-blend-mode: multiply`) so an event's own color and any internal
  rest both stay visible underneath it.

## Known Limitations

- **No real-browser (Playwright/Chromium) test coverage.** The sandbox
  this project was developed in blocks the network host Playwright needs
  to download a browser binary, so true rendered-pixel/visual and
  trackpad-gesture verification could not be run here. Automated
  coverage instead uses Vitest + jsdom + React Testing Library, which
  verifies logic, state, and DOM structure/attributes (including pixel
  *values* computed by the app, e.g. element `style.top`/`style.height`)
  but cannot confirm actual on-screen rendering. Before shipping,
  manually verify in a real browser:
  - the `mix-blend-mode: multiply` red/event color blend actually reads
    well (not too muddy, not washing out the event color);
  - the exact visual proportions of panels A/B/C, timer size, border
    weights, and spacing against the reference design;
  - drag/resize feel or hit-target size on the 30-minute cell grid;
  - the overflow-timer adaptive sizing (container-query-based) actually
    reads well and stays legible at its minimum size;
  - responsive behavior below the ~1360px desktop-first breakpoint.
- **Global timetable start/end settings only.** The data model supports
  a per-day override (`DayData.timetableSettings`), but the gear-icon UI
  in the timetable header currently edits only the global default. Wiring
  a per-day override toggle into that popover is straightforward future
  work.
- **Single-device only.** Since storage is LocalStorage-only for now,
  data does not sync across browsers/devices. See "Data Storage" above
  for how a synced backend can be added later without UI changes.

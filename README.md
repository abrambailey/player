# PLAYER

A song builder on top of [Strudel](https://strudel.cc) — edit live-coding patterns as code, or act on
selected chunks through visual editors. The code is always the source of truth: every UI edit writes
back into the text.

## Features

- **Live code editor** (CodeMirror via `@strudel/codemirror`) with active-event highlighting, play/stop
  transport, and BPM control
- **Chunk toolbar** — click into any pattern statement to:
  - **solo** it (output-level hap filtering by source location — no code mutation)
  - **edit** it visually: drum patterns open a **step sequencer**, melodies open a **piano roll**
  - apply quick transforms: `+room` / `+lpf` / `+dist`, `×2` / `÷2` speed, `rev`
- **Effect knobs** bound to the numeric literals in the chain (`.gain(0.6)` etc.); ghost knobs add the call
- **Sound browser** — search the ~1.5k built-in sounds, click to preview, insert at cursor
- **Song timeline** — every successful eval is analyzed (`pattern.queryArc` over a detected period)
  into a multi-lane arrangement strip: per-voice activity, section ruler, click-to-seek, drag-to-loop
  (gapless pattern-space `ribbon`), lane solo, cycle counter + section skip in the transport. Works
  for **any** Strudel code — pickRestart timelines, `arrange()`, one giant `stack(...)` — because it
  reads the evaluated pattern, not the syntax
- **Arrangement editing** — voices shaped like `"<intro@4 verse@8>".pickRestart({...})` (or
  `arrange([n, pat], …)`) are recognized in the AST: drag section boundaries (weights rewrite across
  all voices in one undo step), repoint slots at variants, duplicate variants; the step sequencer /
  piano roll / solo all work on patterns **nested inside** the pickRestart map. **"Make this a song"**
  turns today's looping statements into per-voice pickRestart arrangements
- **Master oscilloscope** fed by an `editPattern` hook routing everything through `.analyze(1)`
- **Local-first songs** — IndexedDB autosave, song browser, `.strudel` file export/import, and share links
  with the song compressed into the URL hash (`/s#…`, never touches a server)

## Architecture notes

- `lib/strudel/engine.ts` — facade over `StrudelMirror` (editor + repl + scheduler); all transport,
  audition, and write-back flows through it
- `lib/chunks/detect.ts` — acorn parse of the doc → `ChunkInfo` (statement range, head fn, mini-notation
  string range, method chain with arg ranges)
- `lib/notation/` — strict editable subset of mini-notation (flat sequences, `~`, `[a,b]`, `@n`, and
  `[a b]` sub-sequences expanded onto a finer uniform grid) with a deterministic parse ⇄ serialize
  round-trip (vitest golden tests in `tests/notation/`); anything richer falls back to "edit as code"
- `lib/strudel/audition.ts` — solo = drop haps whose `hap.context.locations` don't intersect the selected
  statement range, at the output callback
- `lib/timeline/` — the timeline stack: `analyze.ts` queries the raw evaluated pattern (captured in the
  `editPattern` hook — a second headless repl would clobber strudel's global scheduler state) in
  main-thread-budgeted slices; `period.ts` finds the song's exact rational period (KMP over onset-group
  tokens — `.cpm()` makes periods non-integer, e.g. 405/4); `attribute.ts` maps haps to lanes by source
  location; `recognize.ts` / `edits.ts` / `author.ts` are the strict pickRestart/arrange editing subset
  (same philosophy as `lib/notation/`: deterministic round-trip or fall back to "edit as code");
  `components/timeline/` is the strip UI
- transport seek/loop wrap the evaluated pattern (`.early()` / `.ribbon()`) inside the `editPattern`
  hook and hot-swap it via `repl.setPattern` — the scheduler clock never stops, so both are gapless
- All `@strudel/*` imports live behind a `ssr: false` boundary (`components/editor/EditorScreenLoader.tsx`)

## Development

```sh
make install   # pnpm install
make run-dev   # portless player next dev → https://player.localhost:1355
make test      # vitest (notation round-trip + pitch tests)
make build     # next build
```

## License

This app builds on [Strudel](https://codeberg.org/uzu/strudel) and
[superdough](https://www.npmjs.com/package/superdough), which are **AGPL-3.0** licensed. If you deploy
this app publicly, keep its source available (e.g. a public repo link in the footer).

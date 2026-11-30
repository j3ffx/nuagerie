# Nuagerie — contributor notes

Read-only photo gallery for a personal OneDrive, as a PWA (React, strict TypeScript, Vite; no backend).
This file is the contributor guide for humans and AI assistants alike. Read first:

- `README.md` covers what it does.
- `docs/SETUP.md` covers install, phone testing, deployment and the Microsoft app registration (in French).

## Commands

```bash
npm run dev:demo     # ~20,000 synthetic photos, no account, no network: the default way to work
npm run dev          # real data on http://localhost:5173
npm run dev:lan      # HTTPS on the LAN + QR code, to test on a phone
npm run typecheck && npm run lint && npm test && npm run e2e
npm run deploy       # build + check:dist + Cloudflare Pages
```

`npm install` points git at `.githooks/`:

- `commit-msg` rejects messages that don't follow the commit rules below;
- `post-commit` re-dates each commit at noon UTC (see Privacy);
- `pre-push` runs `check:private`, the date check and the commit check.

## Commits

Follow [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/) strictly:

```
type(scope)!: imperative description, lowercase, no trailing period

Body explaining *why* (the diff already shows what).
```

- **Types:** `feat`, `fix`, `refactor`, `perf`, `test`, `docs`, `build`, `ci`, `chore`, `style`, `revert`.
- **Scope** is optional; `scripts/check-commits.mjs` holds the authoritative list of types and scopes.
- Header of 72 characters or fewer. One logical change and one type per commit.
- Code, comments and commit messages are in English. The UI is in French and English (see
  Languages); the user docs are in French, the README and the changelog in both.

## Privacy of the public repository

The repository is public. Nothing personal goes into code, tests, fixtures, docs, commit messages or
commit metadata.

- **No personal data:** real folder names, local paths, addresses, real photos, names, e-mail addresses.
  Demo data and tests use generic names only ("Camera Roll", "Albums/Animaux"…).
- **Identity:** commit with a GitHub `noreply` address. `check:private` rejects any other.
- **Times:** commit times show when someone works. The `post-commit` hook keeps only the day (noon UTC);
  `npm run fix:dates` re-dates unpushed commits made without the hook (rebases, other machines).
- **Docs only when they belong in public:** no personal to-do lists, plans or notes. Local working notes
  stay out of git (they are ignored).
- **Secrets:** none. A SPA needs no secret; configuration goes in `.env` (ignored), documented in
  `.env.example`.
- `.private-patterns` (ignored, one regex per line) lists your own private strings: `check:private` scans
  tracked files and commit messages for them, and `check:dist` scans what `npm run deploy` publishes.

## Invariants (discuss before changing)

- **Read-only by default.** At sign-in, Microsoft Graph delegated scopes are `Files.Read`, `User.Read`,
  `offline_access` (plus the `openid` and `profile` that MSAL always adds) and nothing else. Until the
  user turns on one of the two opt-ins below, the app never creates, changes, moves or deletes the
  user's files: requests are GETs, plus `POST /$batch` whose sub-requests are GETs. Every write is in
  `src/data/graph/client.ts`.
- **Opt-in 1, the app's own folder.** The sync (favourites, preferences, root folders) goes
  to OneDrive only once the user turns it on (Réglages → Favoris et synchronisation, or the first
  heart): only then is `Files.ReadWrite.AppFolder` requested (incremental consent), which reaches `Apps/Nuagerie`
  (`special/approot`) and nothing else. Microsoft grants it to the account, so another device follows
  on its own when a silent token and the app folder's copy are both there, unless the user turned the
  sync off on that device (a choice kept through sign-out). The app never deletes what it wrote there:
  the privacy page tells the user to delete `Apps/Nuagerie` to erase it. A gzipped copy of the index
  (`index.json.gz`, at most once a day) lets a new device start without listing the drive
  (`src/data/sync/indexSnapshot.ts`), then catch up by delta; it is used only for the
  same account and root folders.
  Its one write is `putAppFile`, which builds its path itself (the search in the photos' vectors go
  the same way, `src/data/content/vectorSnapshot.ts`); without the sync, there are no favourites in OneDrive mode (on the device only, they would be lost with the app; the demo keeps
  them locally). Réglages → Compte shows the scopes the tokens actually carry,
  and links to Microsoft's page to withdraw them.
- **Opt-in 2, changes** (`src/data/edits/`, `src/features/edits/`): off by default, per device
  (Réglages → Modifications). Only then is `Files.ReadWrite.All` requested (Graph restores from a
  personal OneDrive's recycle bin only with it), with its own token (`getEditToken`). The changes are
  the `DriveWriter` methods of `client.ts`, one item by its id: delete (to OneDrive's recycle bin),
  restore, move a photo into an album, create or rename an album, delete an empty album (Graph's
  `childCount` checked first). `createDriveEdits` refuses anything outside the index (only its photos
  and videos, only folders below a root, never a root or a technical folder, no technical album name).
  Photos are never renamed. The index kept on the device takes each change at once; the delta
  confirms it. Graph cannot list the recycle bin: the app keeps its own list of what it deleted
  (`edits.trash.<mode>`, 30 days, thumbnails in `nuagerie-trash-<mode>`), shown on `/corbeille` with
  "Restaurer". Each change says what it did, with "Annuler". Disabled offline. Sign-out erases the
  choice, the list and its thumbnails. The demo makes the changes in memory (`memoryWriter.ts`).
- **No backend, no tracking.** The only network calls go to Microsoft (sign-in, Graph), to the map
  tile provider and, once the search in the photos is turned on, to Hugging Face for the model's
  files. No analytics. Photo places are named on the device (`src/data/places/`, GeoNames list in
  `public/places/`, with the French names of its towns, regenerated by `scripts/build-places.mjs`):
  coordinates never leave it. For the search (`src/data/search/`), each photo's place is kept in IndexedDB (`nuagerie-places`, by rounded
  coordinates; `src/data/places/photoPlaces.ts`), erased on sign-out. The map
  (`src/features/map/`, MapLibre + supercluster) draws OpenFreeMap's vector tiles (OpenStreetMap
  data, `tiles.openfreemap.org`, no key): credited, never prefetched or stored for offline use, with
  country, town and sea names in the app's language when the tiles have them (`mapStyle.ts`). Its
  worker is one of the app's files (`setWorkerUrl`): the policy allows no `blob:` worker.
- **Search in the photos** (`src/data/content/`, `src/features/content/`, Réglages → Recherche dans les
  photos): off by default, per device. Words are matched with what photos show using SigLIP 2 B/16 224,
  chosen on real photos. It runs on the device, in a worker: neither photos nor searches leave it. Once on,
  the model comes from Hugging Face at a fixed revision (the one thing sent there is the request for those
  files), kept in Cache Storage (`nuagerie-content-model`). The analysis reads the grid's Graph thumbnail
  (never originals), keeps one vector per photo (768 bytes, IndexedDB `nuagerie-content-onedrive`), resumes
  after a stop, then follows new photos where it ran. With the sync on, it leaves the vectors in the app
  folder (`vectors.bin.gz`), so a phone needs only the text side. Turning it off or signing out erases the
  vectors and the model here; the app folder's copy follows the same rule as the rest of that folder.
  `Document-Isolation-Policy` gives the model its threads: page-wide COOP/COEP would block MSAL's iframe.
  Vectors from the graphics card (half floats) and the processor (bytes) are not comparable: never mixed.
- **Memories** (`src/data/memories.ts`): the photos taken on this day in earlier years, on the
  device's wall clock. The optional notification (`src/data/memoryNotifier.ts`, Réglages →
  Notification de souvenirs) runs in the service worker on Periodic Background Sync, from the index on the device
  and with no network: at most once a day, never before 8 o'clock, at a time the browser chooses.
- **Demo mode works with no account and no network** (`?demo=1`, `npm run dev:demo`, or no Client ID).
  The demo source goes through the same normalization as real data (`src/data/normalize.ts`).
- **Capture dates** (`MediaItem.takenAt`): `photo.takenDateTime` (EXIF) first, kept as wall-clock time
  and never shifted; otherwise a date read from the file name; otherwise none ("Sans date"). Never
  `createdDateTime` or `lastModifiedDateTime` (upload or export dates). A date is accepted only if it is
  real and between 2000 and today + 1 day. Undated items always come last, whatever the sort.
  Measured on a real drive (diagnostic "EXIF minus name"): videos take the name first, because their
  `takenDateTime` is the MP4 container time in UTC; OneDrive iPhone uploads (`…_iOS`) and 13-digit
  timestamps are UTC instants, shown in the device's time zone. Any new rule gets a unit test and a
  case in the demo generator, whose expected dates are checked for all 20,000 files.
- **Albums:** a folder is a potential album. Technical folders are never albums: years (`^\d{4}$`),
  months under a year (`^(0[1-9]|1[0-2])$`) and `Sans date` (or `Undated`); their files belong to the nearest
  non-technical parent (`src/data/technical.ts`). An album shows only its own files, not its sub-albums'.
  A root of the perimeter (OneDrive's Photos folder, `special/photos`, whatever its name in the
  account's language, or a folder added in the settings) is an album only when it has files of its
  own; its subfolders stay first-level albums. The Photos folder found is kept per device
  (`rootPaths.default`, not synced: a new device never overwrites folders chosen elsewhere).
- **Languages** (`src/lib/i18n.ts`): French and English, the device's by default or chosen in
  Réglages → Apparence (per device). The language is settled as the app starts (a change reloads
  it); each file keeps its texts next to its code in `localized({ fr, en })`, and the English ones
  must have the French ones' shape, so a missing text does not compile. Unit tests run in French
  (`src/test/setup.ts`), `e2e/english.spec.ts` in English. The search reads dates typed in either
  language. The memories notification follows the app's language (kept in IndexedDB for the
  service worker). The privacy page (`/confidentialite`, `src/features/privacy/`) is readable
  signed out: it is the privacy statement given to Microsoft, and says what this file promises.
- **Grids show Graph thumbnails only**, never the original file. They are kept on the device
  (`src/data/thumbnails/`: Cache Storage, keyed by id + size + eTag, size-capped), and grids are
  virtualized (`src/ui/grid/`): only the rows near the screen exist in the DOM. The viewer shows the
  large Graph thumbnail (JPEG, HEIC included); an original file is downloaded only on demand (video
  playback, "Ouvrir l'original").
- **Offline:** the index kept on the device (IndexedDB) shows with no network, even when no Microsoft
  session can be restored (the OneDrive source then runs with `accountId: null`: read only, never
  updated nor replaced). Only signing out, a full reindex or a change of root folders erases it.
  Whatever needs the network (sharing, saving an original, reindexing, signing out) is disabled
  offline rather than left to fail.
- **Kept offline** (`src/data/offline/`, `src/features/offline/`): the favourites and the albums
  the user chose, per device. For each photo, the grid's and the viewer's thumbnails (never
  originals, videos or map tiles), in a Cache Storage of their own (`nuagerie-offline-<mode>`),
  never evicted, read before the thumbnail cache. Downloads wait for Wi-Fi when the device says it
  is on mobile data, follow the index (new photos come, removed ones go), and are erased on
  sign-out.
- **Accessibility:** contrast ≥ 4.5:1 (tokens in `src/styles/tokens.css`), visible focus, touch targets
  ≥ 44 px, `alt` text, `prefers-reduced-motion` respected (scripted motion included, e.g. the map's
  momentum). `e2e/a11y.spec.ts` checks every screen against WCAG 2.1 AA with axe, light and dark.

## Layout

- `src/data/`: model, Graph types, normalization, data sources (`demo/` is the synthetic OneDrive).
- `src/features/<screen>/`: one folder per screen. `src/ui/`: shared components. `src/lib/`: helpers.
- `src/sw.ts`: service worker (vite-plugin-pwa, `injectManifest`).
- `e2e/`: Playwright tests in demo mode on a phone-sized screen, against the production build.
- `scripts/`: repository checks and git hook helpers. `build/`: Vite plugins (development, and the
  model's runtime added to the build).

## Dependencies

Keep them few, and say why in the commit that adds one. Dependabot proposes grouped updates every
Monday (`.github/dependabot.yml`); the CI checks them like any change. The CI installs with `npm ci` and the npm that
ships with Node 22 (npm 10): let npm write `package-lock.json`, never edit it by hand, and check a lock
change with `npx npm@10 ci` in a clean clone.

## Releases

Semantic versioning: `0.x.0` for a milestone of features, `0.x.y` for a batch of improvements or a
fix that matters between milestones, `1.0.0` once the app is considered complete. Small fixes and
touches get no version of their own: they go live as a new build of the current version (the app then
shows "0.x.y (commit)") and are listed under `## Depuis la dernière version` at the top of
`CHANGELOG.md` (`## Since the last version` in `CHANGELOG.en.md`), which the app's news screen shows
first. A published version's entry never changes. `CHANGELOG.md` (in French, for users) says what
each version brings, and `CHANGELOG.en.md` the same in English: the app shows the one of its language
after an update ("Nouveautés"). Unit tests require an entry for the version in `package.json`, and the
same versions, sections and number of items in both files.

1. Write the version's entry at the top of `CHANGELOG.md` (`## x.y.z — YYYY-MM-DD`, then
   `### Nouveautés` / `### Corrections` lists), taking in the items of `## Depuis la dernière version`
   and removing that section; then the same in `CHANGELOG.en.md` (`### New` / `### Fixes`).
2. `npm version x.y.z --no-git-tag-version`, then commit `package.json`, `package-lock.json` and
   both changelogs as `chore(release): x.y.z`.
3. `git tag vx.y.z`: a lightweight tag, as an annotated one would record the time (see Privacy).
4. `git push && git push origin vx.y.z`: `.github/workflows/release.yml` checks the tag against
   `package.json` and publishes the GitHub release with that version's notes.

## Deployment

On every push, the `deploy` job of `.github/workflows/ci.yml` deploys after all checks pass (secrets
`CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`, variable `VITE_MSAL_CLIENT_ID`; skipped when
unset). By hand, `npm run deploy` builds, runs `check:dist` (no source maps, no private pattern), then
uploads `dist/` to the Cloudflare Pages project with wrangler. The production branch is `main`; other branches get
`<branch>.<project>.pages.dev`. When creating a project, pass `--force` to
`wrangler pages project create`: without it, recent wrangler versions create a Workers project instead
and edit `vite.config.ts`.

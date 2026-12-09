[![Deploy to Neocities](https://github.com/dariotrinchero/handlebody/actions/workflows/deploy.yml/badge.svg)](https://github.com/dariotrinchero/handlebody/actions/workflows/deploy.yml)

# Handlebody

Personal (non-professional) website, hosted on Neocities at [handlebody.neocities.org](https://handlebody.neocities.org).

The landing page is a pixel-art QR code, rendered with WebGL2 through a CRT shader. Elements of the artwork
are interactive, & link to the different parts of the site.

## Compiling for development

1. Install requisite node packages using
   ```bash
   npm install
   ```

2. Launch dev server using
   ```bash
   npm run dev
   ```

The dev server (on http://localhost:8000) will watch source files, recompile upon updates, & reload the
webpage in the browser. Changes to the build scripts themselves require restarting the dev server.

## Project structure

- `src/index.ts` sets up the canvas & animation loop.
- `src/renderPipeline.ts` runs sequences of render passes (WebGL programs), allocating the frame buffers
  passed between them.
- `src/qrRenderer.ts` draws the QR code, & finds which interactive region lies under a given point.
- `src/menu.ts` handles pointer input, & the hover & selection animations of the QR code.
- `src/terminal.ts` handles the `>>` prompt (typed into through a hidden `<input>`), the commands suggested by
  hovering, & command output, all drawn by `src/textRenderer.ts`.
- `src/window.ts` opens text-mode windows (DOM, styled in `src/style.css` to match the CRT) over the screen, whose
  behaviour follows from classes in their markup (eg. `.index` & `.filter` for a list filtered by
  `src/fuzzy.ts`), & `src/route.ts` keeps what is shown (eg. `#campfire/cookbook`) in the URL.
- `src/campfire.ts` holds the contents of the campfire: its menu, & windows of the cookbook, its recipes, & the
  cooking journal (see [Recipes](#recipes)).
- `src/whoami.ts` holds the contents of whoami: a neofetch-style card beside the nametag.
- `src/garden.ts` holds the contents of the garden of its own (so far, only its description).
- `src/pages.ts` adds pages of the content vault with menu entries of their own to the menus of their destinations.
- `src/moonAndStars.ts` holds the explorers of the [media lists](#media-lists).
- `src/shell.ts` defines the commands: their syntax highlighting, completion, & what they do.
- `src/destinations.ts` maps groups in the QR code SVG to the destinations they link to, with their icons, commands,
  aliases, accent colours, & sounds (played by `src/ambience.ts`).
- `src/palette.ts` holds text colours & colour helpers.
- `src/shaders/` contains the GLSL shaders, including the CRT (`crt.frag`) & curved monitor (`warp.frag`)
  effects, whose parameters are set by `src/crt.ts` (screen modes) & `src/warp.ts`.

### Assets

Assets in `src/assets/` are processed at compile time, & never deployed as-is:

- `qr.svg` (drawn in Inkscape) is parsed by `scripts/bakeQR.js` into compact module data, which is bundled
  into `index.js`. Coloured modules must be 1×1 rectangles in the "Main" layer, grouped by element; the
  background colour comes from the rectangle in the "Background" layer.
- `DepartureMono-Regular.otf` is subsetted by `scripts/subsetFont.js` to only the glyphs listed in `glyphs.json`,
  & output as `fonts/DepartureMono.woff2`. Add glyphs to `glyphs.json` before using them in text. Its licence is
  deployed alongside it, from `public/fonts/DepartureMono-OFL.txt`.

Static files that should be deployed as-is (eg. `robots.txt`, & the 404 page `not_found.html`) go in `public/`,
& are served from the root of the site.

Media (for now, the ambient sounds in `media/sounds/`) go in `media/`, & are **not** deployed to Neocities, whose
free plan won't host audio. They are served instead from this repo's GitHub Pages site (see
[Hosting media on GitHub Pages](#hosting-media-on-github-pages)). Code refers to them by paths relative to `media/`
(eg. `sounds/garden.mp3`), prefixed with `MEDIA_URL`, which `scripts/build.js` defines at compile time: the Pages
site in production builds, & the site root in dev builds (which copy `media/` into `build/`, so they work offline).

## Content

The site's writing, pages & the like live in `content/`, an Obsidian vault, whose notes are baked into the site at
build time by `scripts/bakeContent.js` (as are the [media lists](#media-lists), from a vault of their own).
`content/schema.yaml` gives the type of every field of every collection, & `scripts/validateContent.js` checks each
note against it: problems fail production builds (naming the file & field), & only warn in dev. The templates in
`content/Templates/` give each collection's fields (in order) & defaults, & `draft: true` keeps any note off the site.

Folders go by type, & the bake script maps them to destinations, so content can move between destinations
without moving files:

| Folder | Holds | Destination |
|---|---|---|
| `adventures/` | one per outing | traveller |
| `garden/` | notes on iNaturalist observations | garden |
| `blog/` | blog posts, dated | realm-of-forms |
| `pages/` | standalone pages (packlist, wishlist) | each names its own `destination` |
| `attachments/` | `photos/` (Obsidian pastes here), `gpx/` | — |

Pages may give themselves an entry in the menu of their destination, with `menu:` (its label, eg. `eek! a rat!!`) &
`commands:` (names which open it while the destination is shown, besides its slug, eg. `[eek, rat]`); `src/pages.ts`
adds these to the menus. Bodies of pages & ranked lists (alone among notes) are rendered to HTML at build time by
`scripts/renderMarkdown.js`, which understands Obsidian's wikilinks (linking to windows of notes, in either vault) &
embeds (eg. `![[baraka.jpg]]`, deployed at their paths in the vault, eg. `attachments/photos/baraka.jpg`).

The repo is public, so all of `content/` is visible on GitHub, even what the site leaves out.

Filenames are slugs, which are also the URLs (`build/<dest>/<slug>.html`), so they are unique (across both vaults),
shell- & URL-safe, & stable when a title is corrected: `<date>-<place>` for adventures & garden
(`2026-10-01-table-mountain`), & `<title>` for blog posts & pages. Every note has `title:` (in full) & `aliases:`
(the short title), so typing `[[Packlist` in Obsidian inserts `[[packlist|Packlist]]`.

```bash
npm run check   # validate both vaults
npm test        # tests of the validator (also run in CI, before building)
```

## Media lists

The reading, watching & playing lists (novels, nonfiction, films, games & board games), & ranked lists of
favourites, live in another Obsidian vault, in a repo of their own
([dariotrinchero/media-lists](https://github.com/dariotrinchero/media-lists)), with their own schema & templates, &
with [`handle`](https://github.com/dariotrinchero/media-lists/blob/main/handle/README.md) (`hdl`), the terminal tool
for keeping them. The build reads them from `LISTS_DIR` (relative to this repo; by default `../media-lists`, beside
it), & `src/` imports each folder as `lists/<folder>` (eg. `lists/novels`), as it imports `content/<folder>`. Dev
builds without the lists go without them; production builds (& `npm run check`) fail.

Where each of their collections goes on the site is set by `lists` in `content/schema.yaml`:

| Folder | Holds | Destination |
|---|---|---|
| `novels/` | literature (incl. plays & short stories) | moon-and-stars |
| `nonfiction/` | textbooks, books & papers | realm-of-forms |
| `films/` | films, series & anime | moon-and-stars |
| `games/`, `boardgames/` | video games; board, card & other tabletop games | moon-and-stars |
| `rankings/` | ranked lists (eg. favourite films) | moon-and-stars, under its lists |

`scripts/validateContent.js` validates the lists against their own `schema.yaml`, by the same rules as handle, & checks
that no two notes of either vault share a URL. Its tests also run the cases it must agree with handle on, kept in the
lists' `handle/tests/validators.yaml` (skipped without the lists), beside cases of this vault's own collections, in
`tests/validators.yaml`. See handle's README for what to change where when the data model changes.

In CI, `deploy.yml` checks the lists out into `./lists`. Pushes to their `main` branch redeploy the site through
their `redeploy-site.yml` workflow (sending a `repository_dispatch`, `lists-updated`), as for recipes (below).

## Recipes

The campfire's recipes come from another Obsidian vault, in a repo of its own
([dariotrinchero/recipes](https://github.com/dariotrinchero/recipes)), which `scripts/bakeRecipes.js` reads at build
time from `RECIPES_DIR` (relative to this repo; by default `../recipes`, beside it), & `src/campfire.ts` imports as
`recipes`. Dev builds without the vault go without recipes; production builds fail. A recipe is any note with `tags`
outside `Templates/`, `Journal/` & `Images/` (as the vault's `Overview.base` has it); its slug (& URL,
`#campfire/<slug>`) comes from its filename, eg. `B’s Garlic Flatbread` → `bs-garlic-flatbread`.

How much of a recipe is published follows its `Publish:` field (`full`, `card`, or `hidden`), which defaults by its
`Source:`, & the build prints how many recipes each covers:
- **hidden:** tagged `todo`.
- **card:** from elsewhere: a URL, a book (a quoted title, or "… by …"), Instagram, or a meal kit, or citing a book
  (`[@citekey]`). Cards show the meta line, tags, ingredients & notes, & link to the original for the method.
- **full:** everything else (eg. `Original`, or a friend's name), including any images embedded (from `Images/`,
  deployed to `campfire/images/`).

Also left out are list items tagged `#todo`, citations, & notes of just "None". Wikilinks between recipes link to
their windows, & are dimmed where the recipe isn't published. Tagging a recipe `favourite` puts it in the campfire's
menu, & `untried` marks it so; `rating:` (1–5) shows as stars.

The cooking journal is `Journal/` in the vault: one note per cook (eg. `Journal/2026-10-02 Pasteis de Nata.md`), with
`date:`, `recipes: ["[[Pasteis de Nata]]"]`, & optionally `rating:` & `photo:`, its body being what to say about it.

In CI, `deploy.yml` checks the vault out into `./recipes`. Pushes to the vault's `main` branch redeploy the site
through its `redeploy-site.yml` workflow, which sends a `repository_dispatch` (`recipes-updated`) using a
fine-grained token scoped to this repo (Contents: read & write), kept as the `HANDLEBODY_DISPATCH_TOKEN` secret of the
recipes repo.

## Deploying

There is seldom a need to deploy the site manually, because pushing changes to the `main` branch
triggers a GitHub action (defined in `.github/workflows/deploy.yml`), which deploys the media to GitHub Pages (see
below), then executes the following steps automatically.

1. Compile for production using
   ```bash
   npm run build
   ```

2. Publish to Neocities by setting the `NEOCITIES_API_KEY`
   [environment variable](https://neocities.org/settings/handlebody#api_key) (note the leading space
   to avoid storing the secret key in terminal history), then running the deployment script
   ```bash
    export NEOCITIES_API_KEY="..."
   npm run publish
   ```

The deployment script syncs the site with the `build` directory: it uploads new & changed files, & **deletes
any remote files that are not in the build** (including files added through the Neocities editor). To see
what would change without changing anything, run
```bash
npm run publish -- --dry-run
```

### Hosting media on GitHub Pages

Besides the one user site (`dariotrinchero.github.io`, from the repo of that name, which hosts the professional
site), GitHub Pages hosts a *project site* for every other repo that turns it on, served at
`https://dariotrinchero.github.io/<repo>/`. This repo's serves the contents of `media/` at
https://dariotrinchero.github.io/handlebody/ (eg. `…/handlebody/sounds/garden.mp3`), & has nothing to do with the
professional site's build, besides owning the `/handlebody/` path of its domain.

The same GitHub action deploys it, in a job that runs first, so that the site never links to media not yet
uploaded. Pages must be turned on once, by setting the source under the repo's **Settings → Pages** to **GitHub
Actions**. Things to know:

- Pages sends `Access-Control-Allow-Origin: *`, which matters: sounds play through a Web Audio gain node (for fades,
  & volume on iOS), which outputs only silence for audio from another origin fetched without CORS. So
  `src/ambience.ts` sets `crossOrigin = "anonymous"` on its audio elements; hosts that don't send CORS headers
  (eg. GitHub release assets) won't do.
- Pages caches files for about 10 minutes, so a sound replaced under the same name may take that long to change;
  give it a new name to change it at once.
- If the user site is ever given a custom domain, project sites move to it (eg. `example.com/handlebody/`), &
  `MEDIA_URL` in `scripts/build.js` must follow.
- Limits: 1 GB published per site, & a soft limit of 100 GB of bandwidth a month; the repo must stay public.

## Credits

- Book data & covers from [Open Library](https://openlibrary.org/); film, series, game & book series data from
  [Wikidata](https://www.wikidata.org/) (CC0), both fetched by `handle` as entries are added
- Text set in Helena Zhang's [Departure Mono](https://departuremono.com/), under the SIL Open Font License (see
  `public/fonts/DepartureMono-OFL.txt`)
- QR code generated with Noel Friedrich's awesome [human-readable QR
  code](https://www.noel-friedrich.de/hqr/) tool; see also his [QR
  studio](https://www.noel-friedrich.de/qr/drawing/)

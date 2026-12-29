# shapez.io Wiki (self-hosted)

An ad-free shapez.io reference generated from the game's own source, in the style of our
[Mindustry wiki](https://github.com/BlaiseBaptist/mindustry-wiki). Live site: <https://shapez.tail2b35ba.ts.net>.

## Pipeline

- `dumper/dump.mjs` reads a checkout of [tobspr-games/shapez.io](https://github.com/tobspr-games/shapez.io) and writes
  `build/data.json`:
  - regular-mode levels (`modes/levels.js`) and upgrades (`modes/regular.js`), evaluated with the standalone build flags;
  - sizes, layers and unlock rewards from `buildings/*.js`, speeds from `core/config.js`, names and descriptions from
    `translations/base-en.yaml`;
  - building sprites and tutorial images, copied to `build/next/icons`.
  - The only hand-written table maps each building variant to its tooltip's speed formula; the dump fails if a building shows a
    speed the table doesn't know.
- `gen/gen.mjs` turns the JSON into a static site in `build/site`: buildings (sortable table, per-building pages with variants,
  speeds per upgrade tier and unlock levels), story levels, upgrade costs, shapes and colors, tips, the Shape Lab (`/lab/`),
  `/wikis/` and instant search.
- `gen/shape.js` parses shape codes, draws them as SVG and implements the cutter, rotators, stacker, painter and mixer. It runs at
  build time and in the browser in the Shape Lab.
- `build.sh` checks out `$SHAPEZ_REF` (default `master`) into `vendor/shapez.io`, installs `yaml` if missing, dumps, generates into
  `build/next` and swaps it into `build/site`. One build runs at a time (`build/.lock`).

## Build, test, serve, deploy

- `./build.sh`: full rebuild. `npm run dump` and `npm run build` run the two steps separately (`dump` needs `vendor/shapez.io`).
- `npm test`: shape logic, dumper, shared tests (including the server) and a full site build. The dumper and site tests skip without
  `vendor/shapez.io`, so run `./build.sh` once first.
- `packages/wiki-serve/target/release/wiki-serve [port] [root] [host]` (Rust, `packages/wiki-serve`, built by `build.sh`) serves `build/site` (defaults: 8750, `build/site`, 127.0.0.1 or `BIND_HOST`). GET/HEAD only, no
  directory listings or dotfiles, security headers. Any other port or non-loopback host turns on the dev theme in `hosting/dev-theme.css` (`--dev` /
  `--prod` force it). The default port is in `hosting/serve.conf`.
- `./deploy.sh` fast-forwards to `origin/main`, runs `build.sh`, installs the systemd units from `hosting/`, restarts `shapez-wiki.service` and checks
  `127.0.0.1:8750`.

## Hosting

- systemd user units on war, from `hosting/`: `shapez-wiki.service` (the server on 127.0.0.1:8750) and `shapez-wiki-build.timer`
  (nightly rebuild at 06:17).
- This wiki is its own userspace Tailscale node (`wiki-tailscaled@shapez.service` on war, from mindustry-wiki, state in `~/.local/state/ts-shapez`). Its Funnel
  points straight at the server.
- The [Factorio README](https://github.com/BlaiseBaptist/factorio-wiki#hosting-one-tailscale-node-per-wiki) lists every wiki's
  node and port.
- The header **Wikis** link (footer: **Other wikis**) opens `/wikis/`, which lists every sister wiki.

## Shared files

Byte-identical in every wiki repo: `gen/base.css` (design system: header, nav, Wikis link, search, tables, chips, cards, forms,
footer, 404), `gen/wikis.mjs` (the list behind `/wikis/`) and their tests (`tests/base-css.test.mjs`, `tests/wikis.test.mjs`), and the static server `packages/wiki-serve` with
`tests/wiki-serve.test.mjs` and `tests/helpers/wiki-serve.mjs`. `hosting/serve.conf` (port) and `hosting/dev-theme.css` are this
site's own.
`base.css` uses only CSS variables for color; each site's `gen/style.css` defines its palette in `:root`. The canonical copies live
in mindustry-wiki: edit them there and run its `scripts/sync-shared.sh`, which copies them into every sister checkout.

shapez.io is © tobspr Games and licensed under GPL-3.0; this site is not affiliated with them.

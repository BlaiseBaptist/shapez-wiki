# shapez.io Wiki (self-hosted)

A complete, ad-free shapez.io reference generated straight from the game's own
source, in the style of our [Mindustry wiki](https://github.com/BlaiseBaptist/mindustry-wiki).

- `dumper/dump.mjs` reads a checkout of
  [tobspr-games/shapez.io](https://github.com/tobspr-games/shapez.io) and writes
  `build/data.json`. It evaluates the regular-mode level list
  (`modes/levels.js`) and upgrade generator (`modes/regular.js`) with the
  standalone build flags, reads sizes, layers and unlock rewards from each
  `buildings/*.js`, speeds from `core/config.js`, and names and descriptions
  from `translations/base-en.yaml`. It also copies the building sprites and
  tutorial images. The only hand-written table maps each building variant to
  the speed formula its in-game tooltip uses; the dump fails if a building
  shows a speed the table doesn't know.
- `gen/gen.mjs` turns that JSON into a static site in `build/site`: building
  pages with every variant, speeds at each upgrade tier and unlock levels; a
  sortable building table; every story level with its shape and reward; the
  upgrade costs; a shape-code, color and mixing reference; tips; and instant
  search.
- `gen/shape.js` parses shape codes, draws them as SVG the way the game does,
  and implements the cutter, rotators, stacker, painter and mixer. The site
  uses it at build time, and the **Shape Lab** (`/lab/`) runs it in the
  browser so anyone can type a code and try operations on it.
- `build.sh` updates the source (`SHAPEZ_REF`, default `master`), re-dumps and
  regenerates, then swaps the new site in.

## Develop

```sh
./build.sh           # fetch the game source, dump, generate build/site
npm test             # shape logic, dumper and generated site (needs ./build.sh once)
./serve.py 8000      # serve build/site on http://127.0.0.1:8000
```

## Hosting

- `serve.py` serves `build/site` on 127.0.0.1:8750 (static files GET/HEAD only,
  no directory listings, no dotfiles, security headers). Put it behind a
  reverse proxy or tunnel (for example Tailscale Funnel) to expose it.
- Run `build.sh` on a schedule (cron, launchd, systemd timer) to keep the site
  current. Only one build runs at a time.

Live site: <https://shapez.tail2b35ba.ts.net>. A dedicated userspace Tailscale node
(`hosting/com.blaise.tailscaled-shapez.plist`, state in `~/.local/state/ts-shapez`)
Funnels to the shared nginx proxy for the sister wikis
([factorio-wiki/hosting/nginx.conf](https://github.com/BlaiseBaptist/factorio-wiki/blob/main/hosting/nginx.conf)),
which sends `shapez.*` to `serve.py` on 8750 (`hosting/com.blaise.shapez-wiki.serve.plist`).
`hosting/com.blaise.shapez-wiki.build.plist` rebuilds the site nightly at 06:17.
Every page header and footer links to the sister
[Factorio](https://factorio.tail2b35ba.ts.net) and
[Mindustry](https://mindustry.tail2b35ba.ts.net) wikis.

Deploy: `./deploy.sh` fast-forwards to `origin/main`, runs `build.sh`, restarts
the `com.blaise.shapez-wiki.serve` launchd job and checks that it answers.

shapez.io is © tobspr Games and licensed under GPL-3.0; this site is not
affiliated with them.


## Shared styling

`gen/base.css` is the design system shared by the Mindustry, Factorio and shapez.io wikis (header, nav, sister links, search, tables, chips, cards, buttons, forms, footer, 404). It is byte-identical in all three repos and uses only CSS variables for color; each site's `gen/style.css` defines its own palette in `:root` plus site-specific rules. The canonical copy lives in mindustry-wiki: edit it there and run `scripts/sync-base-css.sh` (copies it into the two sister checkouts). `tests/base-css.test.mjs` guards against hard-coded colors in base.css and a palette missing any contract variable.

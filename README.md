# skymob-library-sample

A sample module library for the SkyMob designer, built with `@skymobdev/sdk`. Fork it to start a
library of your own. Its id is `library-sample` and it depends on `standard-catalog`. It holds two
modules:

- **`desk`**, a base module that builds its own pieces: a top, two sides and a support beam under
  the top, with the top resting on the sides or fitting between them.
- **`drawer-door-cabinet`**, a composite of standard-catalog modules: a cabinet box with back
  stretchers and a batten on edge at the top front, split by a horizontal divider into a drawer
  section at the bottom and a pivot door above.

To make it yours, change `name` and `skymob.id` in `package.json`, `LIBRARY_ID` in `src/info.ts`,
and the library's name in `src/main.ts` and `src/i18n/`.

## Setup

Node 22.12 or newer, with pnpm through corepack: `package.json` pins the pnpm version, so
`corepack enable` once is all it takes.

```
corepack enable
pnpm install
```

- **`@skymobdev/sdk`, `@skymobdev/standard-catalog-types` and `@skymobdev/cad-mock`** come from
  https://npm.skymob.app, which `.npmrc` maps the `@skymobdev` scope to. No token or account is
  needed.
- `pnpm-workspace.yaml` holds third-party versions back for 5 days (`minimumReleaseAge`). The
  `@skymobdev/*` packages are exempt, so a new SDK release installs right away.

```
pnpm test          # vitest
pnpm run typecheck
pnpm run build     # dist/library-sample.js and dist/loadable.json
pnpm run check     # loads the bundle in the SES sandbox, materializes and fuzzes every module
pnpm run soak      # fuzzes the bundle's modules with random configurations
pnpm run dev       # the module workbench, hot-reloading on save
```

## Tests

Every spec builds its testbed with `createLibraryTestbed`, which loads the standard catalog and
then this library. `test/library.spec.ts` builds each module with its default params.

`test/desk.spec.ts` builds the desk and fuzzes it with `soakOracle()`, the soak's checks, including
for pieces that run into each other.

`test/drawer-door-cabinet.spec.ts` compares what the cabinet builds for each parameter set in the
spec with `test/fixtures/drawer-door-cabinet.json`: each piece's id, role, size, material, edges and
placement, plus the diagnostics. When a change alters a build, the spec fails and shows the
difference. Once you have reviewed it, `pnpm test -u` records the new build. The spec also runs
`soakOracle()` on the cabinet with hinges and a linear profile handle on its door.

The cabinet passes on only the group materials the user picked, so under a board preset every part
with an unset group takes the preset's board; the spec checks that too. It also checks the parts
each material group reaches, the drawer body among them. The cabinet seeds the drawer body with the
DFix join system, and the spec checks the routing with that seed and with a join system the user
picks.

## Soak

`pnpm run soak` fuzzes `dist/library-sample.js` in the sandbox, after `pnpm run build`.
`pnpm run soak --minutes 60 --module desk --seed 7` changes the time, the modules and the
starting seed. A failure is saved to `.skymob/soak/`, which git ignores, and `pnpm run soak
--replay` reruns the saved failures and removes the ones that now pass. The `skymob-testing` skill
covers it, along with the `skymob.soak` settings for pieces that cross on purpose.

## Agent skills

`pnpm run skills` copies the SDK's skills into `.claude/skills/` and writes `AGENTS.md`.

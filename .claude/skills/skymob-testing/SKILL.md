---
name: skymob-testing
description: >
  Test a SkyMob module library: specs on @skymobdev/sdk/testing (the library
  testbed, assertions on what a module builds, fuzzing with oracles), and the
  `skymob-lib soak` command that fuzzes the built library for minutes or hours
  and saves what fails. Use when writing a spec, chasing a fuzz or soak
  failure, or deciding whether a module is done.
allowed-tools: Read, Glob, Grep, Write, Edit, Bash
---

# Testing a SkyMob module library

Three tools, from fastest to most thorough:

| tool | runs | use it |
|---|---|---|
| `npx vitest run` | your specs, on the library's source | after every change; CI |
| `npx skymob-lib check` | the built bundle in the sandbox: each module at its defaults, then 25 configurations from a fixed seed | after every build; CI |
| `npx skymob-lib soak` | the built bundle in the sandbox: random configurations for 10 minutes or more, with pieces that cross each other counted as failures | before calling a module done, and overnight |

`check` and `soak` read `dist/<id>.js`, so run `npx skymob-lib build` first.

## 1. The testbed

```ts
import { mockRepository } from "@skymobdev/cad-mock"
import { createLibraryTestbed } from "@skymobdev/sdk/testing"
import * as library from "../src"

const testbed = createLibraryTestbed(library, { repository: mockRepository })
```

It loads the standard catalog and then your library, the way the designer does.
`mockRepository` is the sample catalog of boards (`oak-18`, `mdf-18`, …), edgebands and hardware.

| member | what it is |
|---|---|
| `testbed.modules` | your library's module refs, in the order `libMain` lists them |
| `testbed.library` | what `libMain` returned |
| `testbed.setupDiagnostics` | what loading reported; an `error` here means a module did not load |
| `testbed.materialize(ref, params, options?)` | runs `bindParams` then `materialize` on your source, in-process |
| `testbed.resolveDefinition(ref)` | the loaded `ModuleDefinition` |
| `testbed.resolver` | the module resolver, for placing a module in a host's slot by hand |

`materialize` returns `{ mat, resolved, diagnostics, bindDiagnostics }`. `diagnostics` holds what
`bindParams` and `materialize` reported, so a clamped param shows there as a `warning`.
`options` takes `bounds` (the free space, `[x, y, z]` in mm), `presets`, `elevation` and
`roomType`.

Breakpoints and `console.warn` inside the module work here, since the source runs in-process.

## 2. Asserting what a module builds

```ts
import { digestToString, flattenPieceNodes, summarizeMaterialization } from "@skymobdev/sdk/testing"

it("builds a top, two sides and a beam", () => {
  const { mat, diagnostics } = testbed.materialize(DESK, { width: 1200 })
  expect(diagnostics).toEqual([])
  expect(flattenPieceNodes(mat.root).map((n) => n.role)).toEqual([
    "piece.desk-top", "piece.desk-side", "piece.desk-side", "piece.desk-beam",
  ])
})
```

- `flattenPieceNodes(mat.root)` lists every piece node with its `role`, `piece` (uid, `width`,
  `height`, `thickness`, material) and `transform`.
- `summarizeMaterialization(mat)` sums the build up: pieces by role with their sizes and
  materials, work (holes, dados, pockets) by kind, slots and diagnostics. `digestToString` prints
  it, which helps while a spec settles.
- `mat.work` holds the machining; `mat.slots` the spaces offered to child modules.
- Start from one full `baseline` of params and override what each case is about.

A refused configuration reports an `error` that names the params to change:

```ts
const error = testbed.materialize(DESK, { beamHeight: 800 }).diagnostics.find((d) => d.severity === "error")
expect(error).toMatchObject({ code: "desk.beam_too_tall", params: { beamHeight: 800 } })
expect(error?.causes).toMatchObject([{ param: ["beamHeight"] }])
```

## 3. Fuzzing in a spec

```ts
import {
  composeOracles, createDeepCollisionOracle, declineWithErrorOracle, fuzzModule,
} from "@skymobdev/sdk/testing"

it("holds up under fuzzing", () => {
  const run = fuzzModule(testbed, DESK, {
    baseline: {},
    seed: 1,
    numRuns: 200,
    oracle: composeOracles(declineWithErrorOracle, createDeepCollisionOracle()),
  })
  expect(run.violations ?? [], JSON.stringify(run.counterexample)).toEqual([])
})
```

`fuzzModule` draws configurations from the module's schema: numbers across and just outside
their range, every enum option, booleans, real board, edgeband and hardware refs and now and
then a missing one, nested groups, lists, and cascades with their selector. It returns a result
and never throws; on a failure `counterexample` is the failing configuration, shrunk to the
smallest fast-check finds in the time left.

| option | does |
|---|---|
| `baseline` | the params every configuration starts from; `{}` starts from the defaults |
| `seed` | the same seed draws the same configurations; leave it out for a random run |
| `numRuns`, `timeBudgetMs` | how many configurations, or how long |
| `ranges` | `{ width: { min: 400, max: 900 } }`: draw a number param within this range only |
| `hold` | param keys left at the baseline's value |
| `includeOutOfRange`, `includeMissingRefs` | `false` stops drawing numbers outside their range, or missing refs |
| `oracle` | what fails a configuration (below) |

### Oracles

An oracle takes `{ mat, diagnostics }` and returns violations; `composeOracles(a, b)` runs both.

| oracle | fails a build that |
|---|---|
| `baseOracle` | throws, reports a `bug`, has a piece with a non-finite transform or a collapsed size, or builds no pieces without a root flagged `empty` |
| `declineWithErrorOracle` | fails `baseOracle`, except that no pieces is fine when an `error` says why |
| `checkOracle()` | fails `declineWithErrorOracle`, or a composite whose code threw, whose merge failed or whose slot index is invalid: what `check` applies under fuzzing |
| `soakOracle(overlaps?)` | fails `checkOracle()`, or two pieces that run into each other unless `overlaps` (as in `package.json`, below) lets them: what `soak` applies |
| `createDeepCollisionOracle(options?)` | has two pieces where one runs into the other deeper than a dado or pocket cut on either explains |

The collision oracle leaves out doors, drawers and other moving parts, shaped pieces, and a build
that reported an `error`. `allowedOverlaps: [["piece.brace-left", "piece.brace-right"]]` lets
those two roles cross, in either order; every other pair still fails. `["piece.tilted-panel", "*"]`
lets that role cross any piece.

`checkNoDisappearance(testbed, ref, baseline)` is a separate check: it blanks each board,
edgeband and hardware ref in `baseline` one at a time and fails when a piece disappears. A missing
material changes how a piece looks, never whether it is there. Give it a `baseline` with every
ref set.

### What the oracles cannot see

No oracle knows where a piece belongs, or which material, band or hole it should have, so a wrong
module can pass `check` and the soak. Cover these with specs, on both sides if the module can be
mirrored, and with each construction the parent offers (its top, how its sides meet the top and
bottom):

- **Place:** each piece and hardware insert against the opening or panel it belongs to, such as an
  overlay door inside its opening's `external` rect. Try every kind of fitting that adds pieces:
  a profile handle can add a stretcher behind the door.
- **Holes:** pair them by `matchingGroup`. Dowel and minifix holes meet at one point. VB and DFix
  holes are on different faces, so compare their positions along the joint. A screw drills one
  board only. New holes must also clear those already on the same board.
- **Material, edgebands and grain** of each visible piece, with the materials set and unset.
- **Routed values:** for a config group routed into a nested param, set another key of that same
  nested param, then check that the group's values still reach it.
- **Suggestions:** start from a configuration with only that error. Build with each suggested
  value, each listed option and each finite end of the range; where the range leaves out an end,
  use a value just inside it. Expect no errors.

## 4. Soaking

```
npx skymob-lib soak                          # every module, 10 minutes in all
npx skymob-lib soak --minutes 120            # a longer run, overnight
npx skymob-lib soak --module desk            # only this module (repeat --module for more)
npx skymob-lib soak --module desk --seed 7   # the same configurations as an earlier run
npx skymob-lib soak --replay                 # rerun the saved failures
```

The soak loads the built bundle in the sandbox as `check` does, then fuzzes one module at a time
with random configurations. Each module gets an equal share of the time left, so a module that
fails early hands its time to the next. It fails a configuration for what `check`'s fuzzing does,
and also for pieces that run into each other (`soakOracle`). It does not repeat `check`'s build
with the default params, so run `check` too.

Its output:

- `ok <lib>:<module>: N configs in S s (seed X, M declined with an error)`: no failure in N
  configurations. A large M means most configurations are refused; check that the module refuses
  only what it cannot build.
- `FAIL <lib>:<module>: <reason> with {…}`: the object is the failing configuration, shrunk in the
  time the module had left. The next line names the saved file and the `--seed` that draws the
  same configurations again; with the whole budget on that module, it may shrink further.
- `note: <lib>:<module> keeps <params> at their defaults`: params the soak cannot draw here.

### Overlaps a module means to have

Pieces may cross on purpose: two braces halved into each other to form an X. Or they only look
like they cross: the check sees each piece as a full box, so a panel mitred flush against the
pieces it meets overlaps them by its thickness times the cosine of its tilt. Name those roles in
`package.json`, under the module's id:

```json
"skymob": {
  "id": "my-library",
  "dependencies": ["standard-catalog"],
  "soak": {
    "x-brace": { "overlaps": [["piece.brace-left", "piece.brace-right"]] },
    "cabinet-with-tilted-divider": { "overlaps": [["piece.tilted-panel", "*"]] },
    "sculpture": { "overlaps": "any" }
  }
}
```

- A role pair lets those two pieces cross; `"*"` in a pair lets its role cross any piece. Every
  other collision in the module still fails.
- `"any"` turns the collision check off for the module.
- A module id that is not in the library fails the soak, so a renamed module is caught.

### Saved failures

Each failure is saved to `.skymob/soak/<module>.<hash>.json` with its params, what failed and the
seed. The folder ignores itself in git.

1. Copy the params from the `FAIL` line into the workbench's params JSON (`npx skymob-lib dev`)
   to see the build, or into a spec:
   ```ts
   it("builds the configuration the soak saved", () => {
     const { mat, diagnostics } = testbed.materialize(DESK, { beamSetback: 590, depth: 600 })
     // The module's overlaps from package.json, if it has any.
     expect(soakOracle([])({ mat, diagnostics })).toEqual([])
   })
   ```
   `soakOracle` fails the configuration for what the soak did, so the spec fails until the fix.
2. Fix the module, then `npx skymob-lib build`.
3. `npx skymob-lib soak --replay` reruns every saved failure and removes the ones that now pass.
4. Keep the spec: the saved folder is not committed, so the spec is what keeps the bug fixed in CI.
5. Soak again; the next failure, if any, shows up.

## 5. Done

A module is done when:
- its specs pass, including one per refused configuration it reports, and those for what the
  oracles cannot see (section 3);
- `check` prints `ok` for it;
- a soak of at least 10 minutes on it passes, and `--replay` leaves nothing saved.

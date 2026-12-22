# dsh-deep-ptc-stack — Deep PTC Mode (Stack)

Fuses the **runtime derivation engine** of
[dsh-deep-ptc-mode](https://github.com/lishize20040802-rgb/dsh-deep-ptc-mode) with the
**29 st-* loop skills and the turn-ending guard** of
[dsh-stack](https://github.com/58fly/dsh-stack) into **one package, one preset**. Since 3.0.0 the same package also bundles the **Live Compact 1.2.0** compaction engine (`live-compact/`) and **pstack**'s 69 skills (`pstack-skills/`, `poteto-mode` and companions). See `docs/fusion-3.0.0.md`.

- Preset id: `deep-ptc-stack`
- Display name: `深度PTC模式 (Stack)` — the `(Stack)` suffix is a co-existence marker, see below
- Skeleton: deep-ptc's **derived-at-runtime** engine, currently aligned with upstream **2.9.9**;
  the host upgrades, the preset follows
- Skills: 29 st-* shipped verbatim, plus 69 pstack skills in a second skill root (switch `pstackSkills`), **loaded on demand through a router**, never preloaded
- Side panel: subagents, background jobs, output files and SSH connections, opened from the
  capsule under the composer

> Current version **2.9.9**, aligned with **DSH 0.3.0-rc.1 or later RCs** and Node.js
> `^24.22.3 || >=26.13.1`. The 29 `st-*` skills remain verbatim; the separate
> `deep-group-member` skill is shipped for external members. dsh-stack 0.4.0 contributed the
> localized descriptions for the 29 `st-*` skills. Its runtime localization module is adapted
> into this fusion package, while the source `SKILL.md` bodies remain unchanged. The 2.9.9 bundle was tested against an isolated copy of DSH
> 0.3.0-rc.4's `app/dsh` tree with its bundled Node.js 24.22.3; this is not final-install or
> GUI/account/model validation. Details in NOTICE.md, CHANGELOG.md and TEST_REPORT.md.

## Upstream

This package is a **fusion of two MIT projects**, not a fork of either: it registers its own
preset id and can be installed alongside `deep-ptc` and `dsh-stack`.

| Upstream | Version adopted here | Newest upstream | Copyright | Role in this package |
|---|---|---|---|---|
| [lishize20040802-rgb/dsh-deep-ptc-mode](https://github.com/lishize20040802-rgb/dsh-deep-ptc-mode) | **2.9.9** | 2.9.9 | Copyright (c) 2026 lishize20040802-rgb | **Skeleton**: most of `lib/` — derivation engine, execution environment, tool collaboration layer, reachability guard, conversation cards, project cards, side panel |
| [58fly/dsh-stack](https://github.com/58fly/dsh-stack) | **0.4.0** | 0.4.0 | Copyright (c) 2026 sunjingzhi | The 29 st-* skill bodies, localized skill descriptions, `lib/stack-loop.mjs`, `lib/guard-lifecycle.mjs`, the uninstall guard |
| [aicodeking/deepseek-stack](https://github.com/aicodeking/deepseek-stack) | original source | — | Copyright (c) 2026 AICodeKing | Where those 29 skill bodies first came from (relayed through dsh-stack) |

All three are MIT. This package's own changes ship under the same license. The per-file change
list, the verbatim parts, why this is not a GitHub fork, and how to sync a new upstream version
live in **[NOTICE.md](NOTICE.md)**.

### Version status (2.9.9, checked December 21, 2026)

The upstream tags were checked on December 21, 2026. The skeleton and `st-*` skills match the latest `dsh-deep-ptc-mode` tag, **2.9.9**, and latest `dsh-stack` tag, **0.4.0**;
**nothing is behind**. Everything upstream shipped after 2.6.5 is merged:

| Upstream | What it adds | Status |
|---|---|---|
| deep-ptc-mode 2.6.6 | Per-conversation project-card access, waiting-answer dot, card popup defences | merged |
| deep-ptc-mode 2.6.7 | Project-card scope as a line tree; deep sleep and the virtual DSH stop narrating progress | merged |
| deep-ptc-mode 2.6.8 | File the card before acting; hardened rare missing cards; caps checked | merged |
| deep-ptc-mode 2.6.9 | Per-conversation creative mode, project cards per workspace, runtime-state audit | merged |
| deep-ptc-mode 2.9.0–2.9.9 | DSH 0.3 migration, Deep Group, revised task cards, desktop notices and settled-card draft fixes | merged |
| dsh-stack 0.4.0 | 29 skill descriptions follow the host language; host verification scripts from 0.3.5 remain reviewed, and the skill bodies and stack loop remain unchanged | adapted and tested |

How to run the next sync: [NOTICE.md](NOTICE.md#上游跟进). Per-item changes and measured results:
[CHANGELOG.md](CHANGELOG.md), entries 2.9.0, 2.9.1 and 2.9.9.

## Why the skeleton is deep-ptc

The two sides differ not in features but in **how the preset comes to exist**:

- `dsh-deep-ptc-mode` reads the official `ptc.patch.yml` of the **installed host**, rewrites
  it row by row, and registers the result. Host upgrade → official preset changes → it follows.
- `dsh-stack` hard-codes every row in `preset/agent.cordis.yml`. When the host adds a row it
  does not follow.

The fusion takes the former as the skeleton because both things stack contributes (the skill
directory and `st-loop.mjs`) are ordinary plugin rows that slot into a derived result with no
difficulty. The reverse direction — pushing deep-ptc into static YAML — throws away the one
capability that is hardest to replace.

## Install

As of December 21, 2026, this package is **not published to the public npm registry**:
`dsh-deep-ptc-stack@2.9.9` is not yet resolvable there. These are the two local testing paths:

```bash
# A. from a local directory (clone or unpack anywhere)
plugin_manager({ action: "install_bundle", target: "/path/to/dsh-deep-ptc-stack" })

# B. from a packed tarball (npm pack)
plugin_manager({ action: "install_bundle", target: "/path/to/dsh-deep-ptc-stack-2.9.9.tgz" })
```

Before packing, run `npm run prepublish:check` explicitly. `npm pack` runs the `prepack` lifecycle (`npm run check` and the full test suite); the publishing audit is a separate check.

The public `dsh-deep-ptc-tui@2.9.9-tui` package depends on upstream `dsh-deep-ptc-mode@2.9.9` and does not contain this repository's Stack integration. The matching TUI source in this checkout depends on `dsh-deep-ptc-stack@2.9.9`; build it from this checkout until the Stack bundle is published under its own package name.

After installing, **create a new empty session** and pick “深度PTC模式 (Stack)” in the selector.
Sessions already running keep the composition they started with; they do not switch.

**Co-existence naming**: the display name carries the `(Stack)` suffix because the old
`dsh-deep-ptc-mode` is already named “深度PTC模式”, so during co-existence the selector would
show two identically named entries. Once the old package is removed, change
`PRESET_META.name` in `lib/preset/model.mjs` back to “深度PTC模式” and publish.

## The four fusion extensions

`deriveDeepPtc()` does four things on top of the official PTC composition.
**The first three change an existing row; the fourth appends one new row** (the turn-ending guard).

1. **Skill root** — appends this package's `skills/` to `customSkillDirs` on the official
   `skill-filesystem` row. Rank 300, **additive**: the project roots (100/200) and the user's
   own skill roots (400/500) stay. When the official row is missing it **warns instead of
   pushing a row** — a pushed row would carry the default `includeDefaultRoots: true` and the
   host's default `bundledSkillDir`, mounting a deployment default root out of nowhere.
2. **Catalog description cap** — the official `tool-skill` row carries
   `catalogDescriptionMaxLength = 400`, but this package **disables that row**: the catalog the
   model sees is produced by `lib/skill/skill-manager.mjs`, so the cap that applies is
   `MAX_DESCRIPTION = 500` in `lib/skill-catalog.mjs`. The st-* “Use when …” clause sits at the
   **end** of the description (349 characters at most), so a tighter cap would cut off the routing
   signal. `MAX_ENTRIES = 500` in the same file caps the entry count: past it the catalog still
   lists 500 entries, but the message states “Only the first 500 of N matching skills are
   listed” instead of calling itself complete.
3. **Turn-ending guard** — appends one `stack-loop` row. It co-exists with the reachability
   guard: that one blocks a single call during tool execution, this one bounces an unverified
   edit at the end of the turn.
4. **Compaction swap** — replaces `compaction-basic` with `dsh-deep-ptc-stack/live-compact`
   (the bundled Live Compact 1.2.0 engine; switch `liveCompact`). The engine's gate decides
   takeover from a `PRESET_IDS` allowlist that contains no third-party preset id, so without
   the rename a long session silently falls back to the stock engine. The root patch also
   inserts `compaction-spine` (`./live-compact/shell.js`) for the official presets.
5. **pstack skill root** — appends `pstack-skills/` to `skill-filesystem`'s `customSkillDirs`
   (switch `pstackSkills`) and raises the catalog description cap to 480 characters.

## Capabilities

| Capability | What it does |
|---|---|
| Conversation cards | Single-choice, multi-choice and short-text cards that wait for an answer and return it; a hint sits above the composer while a card waits |
| Project cards | Read/write `PROJECT-CARDS.md` per workspace: settings (R), features (F), requirements (Q) and completed tasks |
| Task brief | Files your goals, constraints and acceptance criteria with verbatim quotes, asks about each item, archives on completion |
| Deep sleep | Unattended long runs: open questions are batched once, then the agent proceeds on its own |
| Side panel | Subagents, background jobs, output files and SSH connections; the capsule moves between the composer dock, the toolbar or hidden |
| Execution environment | WSL / Zsh / Bash, with host executor probing unified in `mapped-shell` |
| Background jobs | Interruptible managed jobs; a long foreground call moves itself to the background and wakes the agent on completion |
| Steering | A user message reaches the model at the next step boundary, without waiting for the running tool |
| Skill manager | Per-skill “visible to the model” switches; a closed skill leaves the context before the next turn |
| Virtual DSH | Test a plugin or preset in a second DSH instance without touching the current profile |

## Skill strategy

- Skill **bodies stay out of the context until loaded**: the automatic catalog injects
  summaries only, and a body is fetched on demand. This package's 29 skills account for 29 of
  those lines (a fixed prefix of roughly 1.7k tokens).
- The model calls `skill({ name })` to load **one** body on demand.
- Routing: when a request needs a capability outside st-*, go through `st-skill-router` first;
  it maps the request to exactly one module and you read only that `GUIDE.md`. Adding or
  merging a skill goes through `st-skill-governance`.
- A name present in **several layers** resolves nearest-layer-wins: the preset layer shadows
  the user layer. This package's 29 names do not overlap the ones already under
  `~/.dsh/skills/` (`st-skill-router`, `st-skill-governance`).

## Preset identity compatibility for external plugins

Third-party plugins often treat an agent preset id as a **capability switch** (the id decides
whether they take over compaction, whether they light up interface controls). This package
registers `deep-ptc-stack`, an id none of them has heard of, so such a plugin stays inert even
though it is looking at a PTC composition.

`lib/preset/preset-compat.mjs` wraps the host's `agentPresets.composedPreset` and answers in two
layers, **per caller**:

| Layer | Who receives it | Which id |
|---|---|---|
| 1 (native) | A plugin that does not limit preset names, or that declares `deep-ptc-stack` itself | `deep-ptc-stack` |
| 2 (base) | A plugin that limits preset names in code and does not declare this package's id | The id its own allowlist accepts (default `ptc`; a creative-mode row gets `cordis`) |
| Always | Host internals: subagent header inheritance, scheduled tasks, the registry itself | The exact `deep-ptc-stack` |

`ptc` is not an impersonation: this preset really is derived from the official PTC
composition, with a persona and a few rewritten rows on top.

- The decision happens **before returning**; there is no runtime retry. `composedPreset()`
  returns one string and the host offers no rejection callback, so a missed gate simply stays
  inert. The caller's own package contents are read once (bounded, cached).
- Settings: `presetCompat` (on by default, the kill switch), `presetFallback` (default
  `ptc`), `presetSupport` (force `native` / `base` per package name).
- Limits: this wraps an instance method and depends on `composedPreset` keeping a synchronous
  signature — **re-check after a DSH upgrade**. Probing package contents is heuristic; an id
  assembled dynamically in code may go unrecognised, in which case use `presetSupport`.

## Relationship to installed plugins

`node scripts/audit-conflicts.mjs` turns this into a reviewable list instead of an inference.
Measured on one machine (22 bundles): **no blocking conflicts**.

| Neighbouring plugin | Relationship | Verdict |
|---|---|---|
| `dsh-live-compact` (external) | Superseded: 3.0.0 bundles the engine. Uninstall the standalone package first — both patches insert a root `compaction-spine` row | Do not run both |
| `@deepseek-harness-tui/dsh-tui` | It disables root-level `compaction-basic` / `skill-filesystem` / `tool-skill` | Root level only; the preset is a separate `EntryTree` |
| `@tt-a1i/archify-dsh` | It brings its own `skill-filesystem` instance (`includeDefaultRoots: false`) | Services allow several instances, each with its own provider; skill names do not overlap |
| `dsh-stack` | Old package, preset id `dsh-stack` | Can co-exist (different id). Remove after verification |
| `dsh-deep-ptc-mode` | Old package, preset id `deep-ptc` | Same as above |
| `dsh-purge-community` | Registers the `unrestricted` preset | Different id, no conflict |
| `@michengai/dsh-skills-manager` | Manages user-level skills | Does not touch the preset-layer skill root |

## Upgrade

**It must be published to the npm registry.** The plugin page decides "a newer version exists"
from `pnpm view <name> versions`, and `updateRefusal` explicitly rejects non-registry
sources (`is not installed from a registry under its own name`). A git source or a tarball
source **never** produces an update prompt.

```bash
npm version patch && npm publish
```

## Uninstall

`lib/uninstall-guard/index.mjs` checks three things on disk (is the package there, is it in
bundles, does its row carry `disabled: true`) and only when it is **unusable** falls
`selectedDefault` back to `standard`, leaving `.dsh-deep-ptc-stack-guard.json` in the profile
as a note. On reinstall it restores the pointer if that pointer is still the fallback value; a
choice the user made in the meantime is never overwritten.

On a normal exit all three are present and it does not change a single byte.

## Local development and verification

```bash
npm install                # runtime: js-yaml; dev: react / react-test-renderer / schemastery

npm run link:host -- "/path/to/DSH Desktop/current"  # explicitly select the host
npm test                   # full automated suite
npm run check              # derivation self-check + source shape
npm run audit:conflicts    # conflict list against installed plugins
npm run prepublish:check   # files / exports / private-path checks before packing
```

**Why `link:host` exists**: the tests import the host's `@deepseek-ai/*` packages directly,
while the plugin itself resolves them through the host's module graph (`lib/preset/upstream.mjs`), so
the repository needs the links first. They cannot be committed, and after a host upgrade every
old link dangles; the suite then dies with `ERR_MODULE_NOT_FOUND` before running a single case
— which looks like dozens of broken tests but is one broken environment. The script discovers
the install. An explicit CLI path takes priority over `DSH_HOST_ROOT`, which takes priority over
automatic discovery. Automatic discovery checks `~/Applications/DSH Desktop/current`, each
`*-official` directory, then `/opt/dsh` and `/opt/dsh-current`, and chooses the freshest by mtime.
An invalid explicit path fails before any filesystem write. The script prunes dead links and
rebuilds the host package links idempotently.

Real-host checks (need the host's own `node_modules`):

```bash
export PTC_RUNTIME_MODULES="/path/to/resources/app/dsh/node_modules"
node scripts/check-parity.mjs                # align tool by tool with official PTC
node scripts/check-parity.mjs own-row-fails  # broken row -> safe-mode fallback
node scripts/check-parity.mjs runtime-update # host declaration changes -> follows
node scripts/check-preset.cjs                # every derived row resolves in the real runtime
node scripts/check-preset-identity.mjs       # identity layer end to end (two third-party plugins)
npm run check:upstream -- /path/to/ptc.patch.yml  # bundled snapshot vs a given declaration
```

`NODE_ENV=development` is required: the two UI tests use `react-test-renderer`'s `act()`, and
a production build of React throws `act(...) is not supported in production builds`.

`check-preset.cjs` derives with `liveCompact: false` for its row-resolution pass, because
`dsh-live-compact` is a profile dependency and is absent from the host `node_modules`, so
resolving it through the host's module graph must fail. The swap itself is asserted separately
in the same script.

> Note for patched hosts: if `ptc.patch.yml` has been edited by a third-party patch
> (e.g. dsh-purge), `check:upstream` reports the difference honestly — that is an environment
> difference, not drift in this package. Compare against the unpatched original or accept the
> assertion failing.

## Layout

| Path | Role |
|---|---|
| `cordis.patch.yml` | Host entry for the fused preset and uninstall guard |
| `lib/index.mjs` | Plugin entry point and feature wiring |
| `lib/preset/` | Reads the official PTC declaration, derives the fused preset and holds compatibility snapshots |
| `lib/core/`, `lib/environment/`, `lib/tools/` | Host integration, execution environments and tool policy |
| `lib/cards/`, `lib/tasks/`, `lib/context/`, `lib/project/`, `lib/skill/` | Interactive cards, task system, context, project cards and skills |
| `lib/creative/`, `lib/sleep/`, `lib/team/`, `lib/group/`, `lib/notify/` | Creative mode, deep sleep, team collaboration and notifications |
| `lib/client.js` / `src/client/` | Generated client bundle and its source modules |
| `skills/` | 29 `st-*` loop skills plus the external-member skill |
| `live-compact/` | Vendored Live Compact 1.2.0 engine (nested manifest without `dsh.client`) |
| `pstack-skills/` | 69 pstack skills from pstack-claude |
| `tui/` | Companion TUI package, pinned to this matching core |
| `test/`, `tui/test/`, `scripts/` | Regression tests, TUI checks and maintenance tools |
| `docs/fusion-3.0.0.md` | Three-way fusion notes, migration and verification limits |

## Known limits

- **The compaction engine ships inside this package since 3.0.0.** `live-compact/` carries its
  own manifest without `dsh.client` so the host does not treat it as a second client source.
  The preset row names the `./live-compact` export; set `liveCompact: false` to return to the
  official engine. Do not install the standalone `dsh-live-compact` alongside this package.
- **pstack is skills-only.** No pstack SessionStart hook, native extension or role sheet is
  installed; the 69 skills join the model catalog (about 2–3k tokens of descriptions). Turn
  `pstackSkills` off when they are not needed.
- **The compaction group gets no extra `isolate`.** The official PTC `compaction` group
  already carries `isolate: { compaction: true, toolResultPruner: true }`, so the in-preset row
  and the service-group row belong to two realms by construction.
- **The catalog description cap is hard-coded.** It is set by the derivation extension in
  `model.mjs`; there is no configuration entry.
- **Creative mode is not process-level isolation.** The tools stay registered in the host; a conversation with the mode off merely cannot see them and is refused on direct calls.
  merged; see "Upstream gap".

## Maintainer and license

- Maintainer: [@byqianye](https://github.com/byqianye)
- Upstream authors keep the copyright of their parts: @lishize20040802-rgb, @58fly, @AICodeKing
- License: MIT, see [LICENSE](LICENSE); attribution and the per-file change list are in
  [NOTICE.md](NOTICE.md)
- Before contributing, read [CONTRIBUTING.md](CONTRIBUTING.md) — it says whether an issue
  belongs upstream or here

Chinese edition: [README.md](README.md)

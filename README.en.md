# Integration and compatibility notes

[User guide](README.md) · [Chinese guide](README.zh.md) · [Changelog](CHANGELOG.md) · [Test report](TEST_REPORT.md) · [Source notices](NOTICE.md)

This page describes how the 3.0.3 package connects to DSH. Use README.md for installation and preset selection.

## Current release

`dsh-deep-ptc-stack@3.0.3` bundles `dsh-deep-ptc-mode@3.0.1` at upstream commit `5c5445084b5e43ac7f8df6405c0f673acf7340b9`. The update restores desktop CLI discovery for Deep Group, accepts custom CLI paths as files, install directories or `bin` directories, updates the Codex runner and team-tool permission scopes, reports MCP connection state, locks the deep-sleep switch while a task is active, and keeps the task-panel cancellation route aligned with the runtime. The TUI companion is `3.0.3-tui` and pins the same core package.

The repository checks cover the locked upstream replay, core and TUI suites, package metadata, conflict audit and the DSH `0.3.0-rc.3` / `0.3.0-rc.4` release matrix. The active desktop GUI, a real profile, real accounts, live model requests and a full interactive TUI session were not exercised by these checks.

## Preset and skill routing

The package derives one preset, `deep-ptc-stack`, from the PTC declaration exposed by the running host. It registers `pstack-skills/` as the bundled skill root used by the preset. DSH retains ownership of the skill manager and loads skill bodies on demand.

The host adds the bundled pstack root at rank `600`, after project custom roots at ranks `100` and `200`, the `user-dsh` root at `400`, and the `user-agents` root at `500`. The default-mode instruction appears only when the bundled `poteto-mode` actually wins and can be loaded. Personal or project copies keep their precedence. The reflect, teach and poteto-help skills use `pstack-reflect`, `pstack-teach` and `pstack-poteto-help` to avoid taking those user catalog names.

The package identity and preset id remain `dsh-deep-ptc-stack` and `deep-ptc-stack`. The bundle does not change the profile’s `selectedDefault` setting. Hosts with user-invocable slash routing can expose `/poteto-mode`. DSH’s skill tool can load the skill by catalog name on hosts without that route.

## Live Compact

The root patch registers the bundled Live Compact 1.2.0 engine for official presets. The derived Deep PTC preset points its compaction row to the package’s `live-compact` export. The engine compacts conversation history, archives oversized inbound output and supports folding older context groups. The `live_compact_context` tool reads and searches archived material.

Setting `liveCompact` to `false` makes the derived Deep PTC preset use the official compaction engine. Disable or remove a separate `dsh-live-compact` installation from the same profile before enabling this bundle, because both packages register the `compaction-spine` root row.

Setting `pstackSkills` to `false` disables only the pstack root. The separate Deep Group member skill root remains available.

## Host compatibility

| Host | Checked integration | Limit |
|---|---|---|
| Original DSH | Source commit `9e7a0955611d0ce6ad198b8b750cbb90ee1d120b` confirms additive `customSkillDirs`, custom-root rank, `selectedDefault` handling and `/name` skill routing. The official PTC declaration passed contract checks. | A standalone original DSH installation was not launched. |
| DSH Desktop Next `2.0.29-next` | Isolated checks loaded the installed package’s actual modules, derived the preset, loaded the default skill body, bound `live_compact_context` and completed a Live Compact AgentLoop compaction. | The active profile, GUI, real account and real model were not tested. |

Three profile fixtures passed the package skill-catalog conflict audit. This does not certify every third-party plugin combination. The current audit found no package-owned catalog conflicts after namespacing the three adapted skill names.

## Upstreams and licenses

| Source | Included contribution | License |
|---|---|---|
| [dsh-deep-ptc-mode](https://github.com/lishize20040802-rgb/dsh-deep-ptc-mode) 3.0.1 | Deep PTC runtime and preset derivation | MIT |
| [pstack-claude](https://github.com/michael-denyer/pstack-claude) | 69 skills from `plugins/pstack/skills/` | MIT, text in `LICENSE-PSTACK` |
| [dsh-live-compact](https://github.com/Tranquillitatis-Lab/dsh-live-compact) 1.2.0 | Bundled context compaction engine under `live-compact/` | MIT and Apache-2.0 components, see its notices |
| [dsh-stack](https://github.com/58fly/dsh-stack) 0.4.0 | Source of the adapted unload cleanup helper. Its preset implementation, `st-*` skills, `stack-loop` turn guard and `skill-i18n` runtime are removed. | MIT |

## Local validation

The current reliability follow-up passed 780 of 782 tests, with 2 skipped. Both DSH 0.3.0-rc.3 and rc.4 passed the ten-scenario host matrix, live settings updates and saved-session upgrade, injected-failure and rollback replay. See [TEST_REPORT.md](TEST_REPORT.md) and [fusion architecture](docs/fusion-architecture.md) for commands and validation limits.

# Integration and compatibility notes

[User guide](README.md) · [Chinese guide](README.zh.md) · [Changelog](CHANGELOG.md) · [Test report](TEST_REPORT.md) · [Source notices](NOTICE.md)

This page describes how the 3.0.5 package connects to DSH. Use README.md for installation and preset selection.

## Current release

`dsh-deep-ptc-stack@3.0.5` bundles Deep PTC 3.9.0, pstack 1.0.4 and Live Compact 1.4.4. Deep PTC waits for running direct DSH child agents before resuming the parent task. Live Compact updates preset cleanup, managed-route billing and fold diagnostics. The TUI companion is `3.0.5-tui` and pins the same core package.

## Preset and skill routing

The package derives one preset, `deep-ptc-stack`, from the PTC declaration exposed by the running host. It registers `pstack-skills/` as the bundled skill root used by the preset. DSH retains ownership of the skill manager and loads skill bodies on demand.

The host adds the bundled pstack root at rank `600`, after project custom roots at ranks `100` and `200`, the `user-dsh` root at `400`, and the `user-agents` root at `500`. The default-mode instruction appears only when the bundled `poteto-mode` actually wins and can be loaded. Personal or project copies keep their precedence. The reflect, teach and poteto-help skills use `pstack-reflect`, `pstack-teach` and `pstack-poteto-help` to avoid taking those user catalog names.

The package identity and preset id remain `dsh-deep-ptc-stack` and `deep-ptc-stack`. The bundle does not change the profile’s `selectedDefault` setting. Hosts with user-invocable slash routing can expose `/poteto-mode`. DSH’s skill tool can load the skill by catalog name on hosts without that route.

## Live Compact

The root patch registers the bundled Live Compact 1.4.4 engine for official presets. The derived Deep PTC preset points its compaction row to the package’s `live-compact` export. The engine compacts conversation history, archives oversized inbound output and supports folding older context groups. The `live_compact_context` tool reads and searches archived material.

Setting `liveCompact` to `false` makes the derived Deep PTC preset use the official compaction engine. Disable or remove a separate `dsh-live-compact` installation from the same profile before enabling this bundle, because both packages register the `compaction-spine` root row.

Setting `pstackSkills` to `false` disables only the pstack root. The separate Deep Group member skill root remains available.

## Host compatibility

| Host | Checked integration | Limit |
|---|---|---|
| Original DSH | Source commit `9e7a0955611d0ce6ad198b8b750cbb90ee1d120b` confirms additive `customSkillDirs`, custom-root rank, `selectedDefault` handling and `/name` skill routing. The official PTC declaration passed contract checks. | A standalone original DSH installation was not launched. |
| DSH Desktop Next `2.0.29-next` | The supported release matrix targets DSH `0.3.0-rc.3` and `0.3.0-rc.4`. | Current 3.0.5 runtime checks are pending. The active profile, GUI, real account and real model require separate verification. |

Three profile fixtures passed the package skill-catalog conflict audit in the prior 3.0.4 integration. This does not certify every third-party plugin combination. Current 3.0.5 audit results are pending.

## Upstreams and licenses

| Source | Included contribution | License |
|---|---|---|
| [dsh-deep-ptc-mode](https://github.com/lishize20040802-rgb/dsh-deep-ptc-mode/tree/v3.9.0) 3.9.0 | Deep PTC runtime and preset derivation | MIT |
| [pstack-claude](https://github.com/michael-denyer/pstack-claude/tree/v1.0.4) 1.0.4 | 69 skills from `plugins/pstack/skills/` | MIT, text in `LICENSE-PSTACK` |
| [dsh-live-compact](https://github.com/Tranquillitatis-Lab/dsh-live-compact/tree/v1.4.4) 1.4.4 | Bundled context compaction engine under `live-compact/` | MIT and Apache-2.0 components, see its notices |
| [dsh-stack](https://github.com/58fly/dsh-stack) 0.4.0 | Source of the adapted unload cleanup helper. Its preset implementation, `st-*` skills, `stack-loop` turn guard and `skill-i18n` runtime are removed. | MIT |

## Local validation

The release gate uses isolated DSH `0.3.0-rc.3` and `0.3.0-rc.4` hosts with a recording model adapter. The active desktop GUI, real profiles and accounts, live model requests and a full interactive TUI session require separate verification. See [TEST_REPORT.md](TEST_REPORT.md) and the [fusion architecture](docs/fusion-architecture.md).

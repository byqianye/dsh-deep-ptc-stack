# Integration and compatibility notes

[User guide](README.md) · [Chinese guide](README.zh.md) · [Changelog](CHANGELOG.md) · [Test report](TEST_REPORT.md) · [Source notices](NOTICE.md)

This page describes how the 3.0.0 package connects to DSH. Use README.md for installation and preset selection.

## Preset and skill routing

The package derives one preset, `deep-ptc-stack`, from the PTC declaration exposed by the running host. It appends `pstack-skills/` to the existing skill-filesystem `customSkillDirs`. DSH retains ownership of the skill manager and loads skill bodies on demand.

The bundled `poteto-mode` is the preset’s default work mode. Its root has rank `300`, before `user-dsh` roots at `400` and `user-agents` roots at `500`. The bundled version therefore takes precedence over a lower-ranked user copy of `poteto-mode`. The reflect, teach and poteto-help skills use `pstack-reflect`, `pstack-teach` and `pstack-poteto-help` to avoid taking those user catalog names.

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
| [dsh-deep-ptc-mode](https://github.com/lishize20040802-rgb/dsh-deep-ptc-mode) 2.9.9 | Deep PTC runtime and preset derivation | MIT |
| [pstack-claude](https://github.com/michael-denyer/pstack-claude) | 69 skills from `plugins/pstack/skills/` | MIT, text in `LICENSE-PSTACK` |
| [dsh-live-compact](https://github.com/Tranquillitatis-Lab/dsh-live-compact) 1.2.0 | Bundled context compaction engine under `live-compact/` | MIT and Apache-2.0 components, see its notices |
| [dsh-stack](https://github.com/58fly/dsh-stack) 0.4.0 | Source of the adapted unload cleanup helper. Its preset implementation, `st-*` skills, `stack-loop` turn guard and `skill-i18n` runtime are removed. | MIT |

## Local validation

The recorded local run passed 767 tests, with 765 passing and 2 skipped. `npm run check`, TUI tests 14/14, the TUI manifest check, prepublish checks, three-profile conflict audit, 27-tool parity and 371 pstack watcher tests passed. See [TEST_REPORT.md](TEST_REPORT.md) for commands and detailed validation limits.

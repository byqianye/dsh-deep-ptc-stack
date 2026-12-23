# dsh-deep-ptc-stack — Deep PTC Mode

[中文](README.zh.md) · MIT · [TUI guide](tui/README.md) · [Changelog](CHANGELOG.md)

This package registers one DSH preset with id deep-ptc-stack and display name 深度PTC模式. A session using this preset defaults to pstack’s poteto-mode skill. The persona asks DSH to load that catalog name through its skill tool before acting. A host that exposes skills as slash commands can present it as /poteto-mode.

The package keeps its existing name and preset id for linked DSH profiles. It bundles all 69 pstack skills, Live Compact 1.2.0 for context compaction, and the Deep Group member skill. The catalog names pstack-reflect, pstack-teach and pstack-poteto-help avoid shadowing user skills with the same names.

## Integration

- **One preset** — the package derives one preset from the PTC declaration exposed by the running host. The profile keeps its existing preset-selection setting.
- **pstack** — pstack-skills/ is appended to the host’s existing skill-filesystem customSkillDirs. The bundled poteto-mode has DSH custom-root rank 300 and takes precedence over user-dsh rank 400 and user-agents rank 500. The Deep Group member skill remains in skills/. Setting pstackSkills to false disables only the pstack root. Skill bodies load through DSH’s skill manager.
- **Live Compact** — the root patch registers the bundled engine for official presets. The derived Deep PTC preset points its compaction row to the package’s live-compact export. Setting liveCompact to false uses the official engine. Disable a separately installed dsh-live-compact in the same profile before enabling this bundle, because both register the compaction-spine root row.
- **dsh-stack mode removal** — the st-* skills, stack-loop turn guard and skill-i18n runtime are absent. The preset lifecycle cleanup helper remains so DSH can recover a dangling selected-preset pointer when the bundle is disabled or removed. The bundle does not load dsh-stack mode behavior.

## Compatibility

The target hosts are the original DSH and DSH Desktop Next. The original DSH source at 9e7a0955611d0ce6ad198b8b750cbb90ee1d120b defines additive custom skill roots, custom-root rank 300, selectedDefault handling and /name skill routing. DSH Desktop Next 2.0.29-next includes DSH 0.3.0-rc.3. Isolated checks loaded that installed package’s actual modules and verified the fused preset, poteto-mode discovery and bundled Live Compact.

The Desktop Next integration check ran from Node.js against the extracted application modules. It left the active profile untouched. It did not exercise the user’s GUI, credentials or a real model request. The original DSH source contracts were inspected and checked against its official PTC declaration. A standalone original DSH installation was not launched in this validation.

## Upstreams and licenses

| Source | Included contribution | License |
|---|---|---|
| [dsh-deep-ptc-mode](https://github.com/lishize20040802-rgb/dsh-deep-ptc-mode) 2.9.9 | Deep PTC runtime and preset derivation | MIT |
| [pstack-claude](https://github.com/michael-denyer/pstack-claude) | The 69 skills under plugins/pstack/skills/ | MIT, text in LICENSE-PSTACK |
| [dsh-live-compact](https://github.com/Tranquillitatis-Lab/dsh-live-compact) 1.2.0 | Bundled context compaction engine under live-compact/ | MIT and Apache-2.0 components, see its notices |
| [dsh-stack](https://github.com/58fly/dsh-stack) 0.4.0 | Source of the adapted preset lifecycle cleanup helper | MIT |

## Local checks

The recorded validation passed npm test, npm run check, npm run test:tui, npm run check:tui, npm run prepublish:check, npm run audit:conflicts, npm run check:parity, 371 pstack watcher tests and isolated DSH Desktop Next 2.0.29-next checks. See [TEST_REPORT.md](TEST_REPORT.md) for command results and the original DSH source evidence.

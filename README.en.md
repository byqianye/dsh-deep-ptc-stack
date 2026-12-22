# dsh-deep-ptc-stack — Deep PTC Mode

[中文](README.zh.md) · MIT · [TUI guide](tui/README.md) · [Changelog](CHANGELOG.md)

This package registers one DSH preset with id `deep-ptc-stack` and display name `深度PTC模式`. A session using this preset defaults to pstack's `poteto-mode` skill. The persona asks DSH to load the exact catalog name through its `skill` tool before acting. A host that exposes skills as slash commands can present it as `/poteto-mode`.

The package keeps its existing package name and preset id for linked profiles used by the Linux Desktop port. It bundles pstack's 69 skills, Live Compact 1.2.0 for context compaction, and the Deep Group member skill. To avoid shadowing same-named user skills in DSH, the bundled catalog names are `pstack-reflect`, `pstack-teach` and `pstack-poteto-help`.

## Integration

- **One preset** — the package derives one preset from the PTC declaration available in the running DSH host. The default `poteto-mode` route is part of that preset's persona. The profile's selected default preset remains under the user's existing DSH selection.
- **pstack** — `pstack-skills/` is appended to the host's existing `skill-filesystem` `customSkillDirs`. DSH gives custom roots priority over user roots, so the bundled `poteto-mode` is the selected default. The Deep Group member skill remains in `skills/`. Setting `pstackSkills: false` disables only the pstack root. Skill bodies load on demand through the skill manager.
- **Live Compact** — the root patch adds the engine for official presets. The derived preset points its compaction row at the package's `./live-compact` export. Setting `liveCompact: false` uses the official compaction engine. Disable a separately installed `dsh-live-compact` before enabling this bundle to avoid duplicate `compaction-spine` root rows.
- **Stack removal** — the former `st-*` skills, turn-ending guard and skill-localization runtime are removed. The uninstall lifecycle guard remains to clean the package's selected-preset pointer when the bundle is disabled or removed.

## Compatibility

The upstream DSH skill filesystem supports additive custom skill directories. The preset derivation preserves the host's existing skill roots and appends this package's roots when the official skill-filesystem row exists. It does not add a replacement provider when the host has no such row. The package's Live Compact subdirectory manifest omits `dsh.client`, so it does not declare a second client source.

The Linux Desktop port uses the package name and preset id to resolve linked plugins. Keeping both identifiers lets existing profiles continue to locate this bundle while the display name remains `深度PTC模式`. Repository tests cover these row and export contracts. A live DSH or Desktop install is required to verify actual module loading, UI rendering and `/poteto-mode` discovery.

## Upstreams and licenses

| Source | Included contribution | License |
|---|---|---|
| [dsh-deep-ptc-mode](https://github.com/lishize20040802-rgb/dsh-deep-ptc-mode) 2.9.9 | Deep PTC runtime and preset derivation | MIT |
| [pstack-claude](https://github.com/michael-denyer/pstack-claude) 1.0.1 | The 69 skills under `plugins/pstack/skills/` | MIT, text in `LICENSE-PSTACK` |
| [dsh-live-compact](https://github.com/Tranquillitatis-Lab/dsh-live-compact) 1.2.0 | Bundled context compaction engine under `live-compact/` | MIT and Apache-2.0 components, see its notices |
| [dsh-stack](https://github.com/58fly/dsh-stack) 0.4.0 | Uninstall lifecycle cleanup helper only | MIT |

## Local checks

```sh
npm test
npm run check
npm run check:tui
npm run test:tui
npm run prepublish:check
```

These checks exercise repository contracts. They do not replace installing the bundle in the target DSH and Linux Desktop hosts.

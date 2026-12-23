# 3.0.0 single-preset fusion

Version 3.0.0 bundles the pstack skills and Live Compact context-compaction engine in the Deep PTC package. The package registers one DSH preset with id deep-ptc-stack and display name 深度PTC模式. Its persona tells the model to load poteto-mode before acting. The DSH profile continues to manage the selected default preset through its existing setting.

## Components

| Component | Package path | Integration |
|---|---|---|
| Deep PTC runtime | lib/, src/client/, tui/ | Derives one deep-ptc-stack preset from the running DSH PTC declaration |
| pstack | pstack-skills/ | Adds its skill root to the existing skill-filesystem customSkillDirs and loads bodies through DSH’s skill tool |
| Deep Group member skill | skills/deep-group-member/ | Uses a separate project skill root and is independent from the pstack toggle |
| Live Compact 1.2.0 | live-compact/ | Registers at the profile root for official presets and replaces the compaction row in the derived Deep PTC preset |

## Default poteto-mode

lib/preset/model.mjs appends the default work-mode instruction to the preset persona. DSH loads the skill by catalog name poteto-mode. Hosts with user-invocable skill routes also accept /poteto-mode. DSH Desktop Next 2.0.29-next loaded the bundled skill through its actual DSH skill pipeline during the isolated host check.

## pstack skill catalog

The package includes the same 69 skill directories and 726 file paths as pstack-claude main at b18b90ceb580ab7e5360630157b42c5aa4cee080. Five files adapt catalog names and help for reflect, teach and poteto-help. The vendored watcher also validates unlisted startup-failure suites after a grace period and accounts for a held cancelled check before returning pending status. Two copied script helpers omit stale generator comments. The adapted names are pstack-reflect, pstack-teach and pstack-poteto-help. The default poteto-mode keeps its upstream catalog name. DSH custom roots have rank 300, before user-dsh rank 400 and user-agents rank 500.

lib/core/settings.mjs configures the pstack and Deep Group skill roots independently. Setting pstackSkills to false disables only the pstack root. DSH skill bodies load on demand through the skill manager.

## Live Compact

cordis.patch.yml registers live-compact/shell.js at the profile root for official presets. The derived Deep PTC preset points its compaction row to the package’s live-compact export. The subdirectory package manifest omits dsh.client, so DSH does not treat it as another client source. Setting liveCompact to false leaves the derived preset on the official compaction engine.

The isolated Desktop Next host test loaded the bundled SpineCompactionEngine in DSH’s AgentLoop and completed one compaction with a recording adapter. Six requests preserved earlier message prefixes. Context modules rebased once and JSON replay matched.

## dsh-stack mode removal

The package contains no st-* skills, lib/stack-loop.mjs or skill-i18n module. It retains the dsh-deep-ptc-stack package identity and deep-ptc-stack preset id used by linked DSH Desktop profiles. The preset lifecycle cleanup helper repairs a dangling selected-preset pointer when the bundle becomes unavailable. It does not register a second mode or load dsh-stack runtime behavior.

## Host compatibility evidence

The target hosts are the original DSH and DSH Desktop Next. The original DSH source at 9e7a0955611d0ce6ad198b8b750cbb90ee1d120b defines additive custom skill roots, rank 300 for custom roots, selectedDefault preset handling and /name skill routing. The package’s official PTC derivation passed against the Next package’s actual SDK preset declaration.

DSH Desktop Next 2.0.29-next bundles DSH 0.3.0-rc.3. The isolated Node.js checks loaded its extracted modules and verified the default poteto-mode persona, actual skill-body loading, the live_compact_context binding, a standard PTC session and the built-in compaction lifecycle. The active profile was untouched. Manual GUI, real-account and real-model checks were not run. The original DSH source was contract-checked, but a standalone original DSH installation was not launched in this run.

## Local validation

The 2026-12-22 recheck passed 767 tests with 765 passing, 2 skipped and 0 failing. The repository check, 14 TUI tests, TUI manifest, prepublish check, conflict audit, 27-tool parity, 371 pstack watcher tests and Next preset derivation passed. See TEST_REPORT.md for the commands and results.

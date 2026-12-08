// The plugin's settings as the preset derivation reads them.
// Split from lib/index.mjs.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { normalizePreferences } from './tool-policy.mjs';
import { normalizeToolOverrides } from './tool-overrides.mjs';
import { normalizeDisabledShellTools, normalizeDistribution } from './model.mjs';

// 融合扩展：本包的 skills/ 目录作为额外技能根叠加到官方 skill-filesystem 行上。
// 目录不存在时返回空串，派生逻辑会跳过并记进 report，不制造指向空目录的根。
export function stackSkillsDir() {
  try {
    const dir = fileURLToPath(new URL('../skills', import.meta.url));
    return existsSync(dir) ? dir : '';
  } catch {
    return '';
  }
}

// Tool preferences are advice for the model, so a malformed list must not cost the preset.
function preferencesOf(ctx, config) {
  try {
    return normalizePreferences(config.toolPreferences.get());
  } catch (error) {
    ctx.logger.warn('Deep PTC: ignoring toolPreferences (%s)', error.message);
    return [];
  }
}

export function settingsOf(ctx, config) {
  return {
    environment: config.environment.get(),
    wslDistribution: normalizeDistribution(config.wslDistribution.get()),
    shellExecutable: config.shellExecutable.get(),
    // The creative row stays in the preset; each conversation opts in at runtime.
    pluginLab: true,
    foregroundSeconds: config.foregroundSeconds.get(),
    toolCompatibility: config.toolCompatibility.get(),
    toolPreferences: preferencesOf(ctx, config),
    compactToolCatalog: config.compactToolCatalog.get(),
    disabledShellTools: normalizeDisabledShellTools(config.disabledShellTools.get()),
    toolOverrides: normalizeToolOverrides(config.toolOverrides?.get()),
    projectCards: config.projectCards.get() !== false,
    conversationCards: config.conversationCards.get() !== false,
    taskBrief: config.taskBrief.get() !== false,
    // 融合扩展：压缩行改走 dsh-live-compact（gate.js 白名单不含第三方预设 id）。
    liveCompact: config.liveCompact.get() !== false,
    stackSkillsDir: stackSkillsDir(),
    deepSleep: config.deepSleep.get() !== false,
  };
}

// The plugin's settings as the preset derivation reads them.
// Split from lib/index.mjs.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { normalizePreferences } from '../tools/tool-policy.mjs';
import { normalizeToolOverrides } from '../tools/tool-overrides.mjs';
import { normalizeDisabledShellTools, normalizeDistribution } from '../preset/model.mjs';
import { configFeatures } from './features.mjs';

// 融合扩展：本包的 skills/ 目录作为额外技能根叠加到官方 skill-filesystem 行上。
// 目录不存在时返回空串，派生逻辑会跳过并记进 report，不制造指向空目录的根。
export function stackSkillsDir() {
  try {
    const dir = fileURLToPath(new URL('../../skills', import.meta.url));
    return existsSync(dir) ? dir : '';
  } catch {
    return '';
  }
}

// 融合扩展 ⑤：本包的 pstack-skills/ 目录（pstack-claude 的 69 个技能）作为第二个额外技能根。
export function pstackSkillsDir() {
  try {
    const dir = fileURLToPath(new URL('../../pstack-skills', import.meta.url));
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
  // The rows a feature adds follow the feature tree (lib/core/features.mjs): a feature whose parent is
  // off adds nothing, so the preset and the profile-level layers always agree.
  const features = configFeatures(config);
  return {
    environment: config.environment.get(),
    wslDistribution: normalizeDistribution(config.wslDistribution.get()),
    shellExecutable: config.shellExecutable.get(),
    // The creative row follows the creativeMode feature; each conversation still opts in at runtime.
    pluginLab: config?.surface?.get?.() !== 'tui' && features.effective('creativeMode'),
    foregroundSeconds: config.foregroundSeconds.get(),
    toolCompatibility: config.toolCompatibility.get(),
    toolPreferences: preferencesOf(ctx, config),
    compactToolCatalog: config.compactToolCatalog.get(),
    disabledShellTools: normalizeDisabledShellTools(config.disabledShellTools.get()),
    toolOverrides: normalizeToolOverrides(config.toolOverrides?.get()),
    projectCards: features.effective('projectCards'),
    conversationCards: features.effective('conversationCards'),
    questionCards: features.effective('questionCards'),
    taskSystem: features.effective('taskSystem'),
    // Fusion settings survive the upstream feature-tree refactor.
    liveCompact: config.liveCompact?.get?.() !== false,
    stackSkillsDir: stackSkillsDir(),
    pstackSkills: config.pstackSkills?.get?.() !== false,
    pstackSkillsDir: config.pstackSkills?.get?.() !== false ? pstackSkillsDir() : '',
  };
}

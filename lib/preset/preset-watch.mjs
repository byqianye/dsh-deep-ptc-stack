// Publish the Deep PTC preset and keep it current, without ever holding the Host boot.
//
// - The first publication runs in the background; a Deep PTC conversation waits for it through the
//   resolve check (lib/freshness.mjs), so a slow preset registry delays that conversation only.
// - A preset the host refuses to mount turns on safe mode (`health`), which keeps the selected shell
//   unless the execution rows are what failed.
// - Settings changes and changed upstream declarations publish a new generation; open conversations
//   keep the one they leased.
// - Session-scoped preset identity: external consumers that do not know deep-ptc see the base id.
//
// Split from lib/index.mjs (apply), unchanged.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CREATIVE_PRESET_ID } from '../creative/creative.mjs';
import { BASE_DECLARATION_SPECIFIER, creativePresetUrl, officialPresetUrl } from './upstream.mjs';
import { resolveHost } from '../core/host.mjs';
import { presetLifecycle } from '../core/lifecycle.mjs';
import { installPresetCompat } from './preset-compat.mjs';
import { checkBeforeResolve } from './freshness.mjs';
import { classifyDiagnosis, touchesExecution } from './preset-health.mjs';
import { settingsOf } from '../core/settings.mjs';
import { buildPreset } from './preset-build.mjs';

/**
 * @param health - `{ safeMode, reason, keepsExecution }`, shared with apply(): the virtual DSH follows
 *   safe mode too.
 */
export function publishPreset(ctx, config, health) {
  let generation = 0;
  const lifecycle = presetLifecycle(
    definition => ctx.agentPresets.register(definition),
    target => buildPreset(ctx, config, target, ++generation),
    error => ctx.logger.error('Deep PTC environment update failed: %s', error.message),
  );
  ctx.effect(() => () => lifecycle.dispose());
  // Session-scoped preset identity: report the native deep-ptc id first; an external
  // consumer that does not declare support for it gets the base preset id instead.
  const compat = installPresetCompat(ctx, () => {
    if (config.presetCompat.get() === false) return { enabled: false };
    let support = {};
    try {
      const raw = config.presetSupport.get();
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) support = raw;
    } catch { /* keep the empty override list */ }
    return { enabled: true, nativeIds: ['deep-ptc-stack'], fallback: config.presetFallback.get() || 'ptc', support };
  });
  ctx.effect(() => () => compat.dispose(), 'Deep PTC: session-scoped preset identity');
  // A preset the host refuses to mount would leave its sessions unusable, so fall back to the official
  // composition with the persona. Only rows that failed count: a row still waiting for a service can
  // come up by itself, and its absence costs that row's feature, not the preset. Not awaited: reading
  // the diagnosis waits for the host tree.
  const verify = async ticket => {
    const row = (await ctx.agentPresets.compositionInventory?.())?.find(candidate => candidate.id === 'deep-ptc-stack');
    if (!active || ticket !== revision) return;
    const { failed, pending } = classifyDiagnosis(row?.broken);
    if (pending.length > 0) ctx.logger.info('Deep PTC: rows waiting for host services, kept in the preset: %s', pending.join('; '));
    if (failed.length === 0) return;
    const reason = failed.join('; ');
    ctx.logger.warn('Deep PTC: preset cannot mount (%s); using safe mode until settings or upstream presets change', reason);
    // Safe mode keeps the selected shell unless the execution rows are what failed: falling back to
    // the official shell would quietly switch WSL users to PowerShell.
    candidate = { safeMode: true, reason, keepsExecution: !failed.some(touchesExecution) };
    await refreshed(observed);
  };
  // Read the installed declarations, not fixture versions. Refresh only when our settings or
  // upstream declaration bytes change. Existing sessions keep their leased preset generation.
  // The check runs when settings change and once before each Deep PTC conversation starts; no timer.
  const signature = async () => {
    const read = url => {
      try { return readFileSync(fileURLToPath(url), 'utf8'); } catch { return ''; }
    };
    const document = async id => {
      try { return JSON.stringify(await ctx.agentPresets.readDocument?.(id)); } catch { return ''; }
    };
    const settings = settingsOf(ctx, config);
    return [JSON.stringify(settings), await document('ptc'), settings.pluginLab ? await document(CREATIVE_PRESET_ID) : '',
      read(officialPresetUrl()), read(resolveHost(BASE_DECLARATION_SPECIFIER)), settings.pluginLab ? read(creativePresetUrl()) : ''].join('\0');
  };
  let previous;
  let observed;
  let revision = 0;
  let retry = false;
  let active = true;
  let candidate = { ...health };
  const refreshed = async current => {
    if (!active) return;
    if (current !== observed) candidate = { safeMode: false, reason: '', keepsExecution: false };
    observed = current;
    const target = candidate;
    const ticket = ++revision;
    try {
      await lifecycle.refresh(target);
      if (!active) return;
      Object.assign(health, target);
      if (ticket !== revision) return;
      previous = current;
      retry = false;
      if (!target.safeMode) void verify(ticket).catch(error => {
        ctx.logger.warn('Deep PTC: preset health inspection failed (%s)', error.message);
      });
    } catch {
      if (ticket === revision) retry = true;
    }
  };
  // The first publication runs in the background. A Deep PTC conversation waits for it through the
  // resolve check below, so a slow preset registry delays that conversation, never the Host boot.
  let dirty = false;
  const published = (async () => {
    let current;
    try { current = await signature(); } catch (error) {
      ctx.logger.warn('Deep PTC: could not read the upstream presets at start (%s)', error.message);
    }
    // A notification has already queued a fresh check if this signature went stale.
    if (!dirty) await refreshed(current);
  })();
  let detecting;
  // Concurrent resolves share a check. A settings update during a read or publication
  // must be observed before those callers lease the next preset.
  const detect = () => detecting ??= (async () => {
    try {
      await published;
      do {
        dirty = false;
        const current = await signature();
        if (!active) return;
        if (!dirty && (current !== previous || retry)) await refreshed(current);
      } while (active && dirty);
    } catch (error) {
      ctx.logger.warn('Deep PTC: upstream detection failed (%s); retaining the active preset', error.message);
    } finally {
      detecting = undefined;
    }
  })();
  ctx.on('loader/volatile-update', () => {
    dirty = true;
    void detect();
  });
  const restoreResolve = checkBeforeResolve(ctx.agentPresets, detect);
  ctx.effect(() => () => { active = false; restoreResolve(); });
}

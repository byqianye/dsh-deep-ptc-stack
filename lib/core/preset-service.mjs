// Isolated preset services belong to the generation the agent leased. An
// absent service on a capable host must not select an unrelated root engine.
export function serviceFor(agent, name) {
  const ctx = agent?.ctx;
  try {
    const registry = ctx?.get ? ctx.get('agentPresets') : ctx?.agentPresets;
    if (typeof registry?.serviceFor === 'function') return registry.serviceFor(agent, name);
    return ctx?.get?.(name) ?? ctx?.[name];
  } catch {
    return undefined;
  }
}

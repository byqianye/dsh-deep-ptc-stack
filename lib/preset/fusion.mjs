export const DEFAULT_MODE_SKILL = 'poteto-mode';
export const DEFAULT_MODE_SECTION = 'deep-ptc:default-mode';
export const DEFAULT_MODE_INSTRUCTIONS = [
  '## Default working mode',
  '',
  'Use the `poteto-mode` skill as the default working mode. Before acting on a new conversation, load it with the DSH `skill` tool by the exact catalog name `poteto-mode`. The user-facing slash form is `/poteto-mode` when the host supports slash-form skill invocation.',
  '',
  'Keep the Deep PTC `run_code` tool contract and the live host tool schemas authoritative when applying the skill.',
].join('\n');

export function basePersonaSuffix(suffix) {
  const appended = '\n\n' + DEFAULT_MODE_INSTRUCTIONS;
  while (suffix.trimEnd().endsWith(appended)) suffix = suffix.trimEnd().slice(0, -appended.length);
  return suffix;
}

export function fusionLog(ctx, facts) {
  ctx.logger?.info?.('Deep PTC fusion %s', JSON.stringify(facts));
}

// Regenerate the bundled fallback snapshots from the installed official declarations: the PTC preset
// and the shell executors of the base deployment.
// Maintainer tool: `npm run sync:snapshot [-- <preset.patch.yml> [<base.patch.yml>]]`.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PRESET_META, personaFrom } from '../lib/preset/model.mjs';
import { BASE_DECLARATION_SPECIFIER, loadOfficialPreset, parseOfficialExecutors } from '../lib/preset/upstream.mjs';
import { resolveHost } from '../lib/core/host.mjs';
import { readFile, replaceFiles } from './upstream-transaction.mjs';

const PRESET_SNAPSHOT = 'lib/preset/preset.json';
const BASE_SNAPSHOT = 'lib/preset/base-snapshot.json';
const json = value => Buffer.from(JSON.stringify(value, null, 2) + '\n');

export function syncSnapshots(root, presetPath, basePath = resolveHost(BASE_DECLARATION_SPECIFIER)) {
  if (basePath === undefined) throw new Error('Cannot resolve ' + BASE_DECLARATION_SPECIFIER + '. Pass the base declaration as the second argument.');
  const loaded = loadOfficialPreset({ presetPath });
  const from = basePath.startsWith('file:') ? fileURLToPath(basePath) : basePath;
  const executors = parseOfficialExecutors(readFileSync(from, 'utf8'));
  if (!executors.bash || !executors.pwsh) throw new Error(from + ' does not declare both shell executors');
  const { verifiedUpstream } = JSON.parse(readFileSync(join(root, 'compatibility.json'), 'utf8'));

  const previousPreset = readFile(root, PRESET_SNAPSHOT);
  if (!previousPreset) throw new Error('Missing base persona in ' + PRESET_SNAPSHOT);
  const persona = personaFrom(JSON.parse(previousPreset.data));
  const plugins = structuredClone(loaded.preset.plugins);
  const row = plugins.find(item => item?.name === '@deepseek-ai/dsh-persona');
  if (row) row.config = { ...row.config, ...persona };
  else plugins.unshift({ id: 'persona', name: '@deepseek-ai/dsh-persona', config: persona });

  const changes = new Map();
  for (const [file, before, data] of [
    [PRESET_SNAPSHOT, previousPreset, json({ id: PRESET_META.id, order: PRESET_META.order, plugins, name: PRESET_META.name })],
    [BASE_SNAPSHOT, readFile(root, BASE_SNAPSHOT), json({ source: BASE_DECLARATION_SPECIFIER, verifiedUpstream, ...executors })],
  ]) {
    if (!before?.data.equals(data)) changes.set(file, { before, after: { data, executable: before?.executable ?? false } });
  }
  replaceFiles(root, changes);
  return { source: loaded.source, changed: [...changes.keys()], rows: plugins.length };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const result = syncSnapshots(fileURLToPath(new URL('../', import.meta.url)), process.argv[2], process.argv[3]);
  console.log(JSON.stringify(result, null, 2));
}

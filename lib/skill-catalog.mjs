// Pure helpers for the Deep PTC skill catalog.
//
// The official tool-skill row publishes the model-visible <available_skills> message and only lists
// invocable skills. Deep PTC replaces that row with the skill manager, so these helpers own the same
// message shape: the side panel's skill card and every other consumer keep reading it unchanged.

import { createHash } from 'node:crypto';

export const CATALOG_KIND = 'skill-catalog';
export const MAX_DESCRIPTION = 500;
export const MAX_ENTRIES = 500;

const clean = value => typeof value === 'string' ? value.replace(/[\u0000-\u001f]/gu, ' ').trim() : '';
const esc = value => value.replace(/&/gu, '&amp;').replace(/</gu, '&lt;').replace(/>/gu, '&gt;');

/**
 * The entries one catalog publishes, and how many candidates it had.
 *
 * The entry list alone cannot say whether it is everything: the cap is applied
 * inside this module, so a caller that only sees `entries` would quietly
 * describe a cut-down list as the complete catalog. `truncated` is that fact,
 * and every consumer of the catalog message carries it through to the text.
 */
export function catalogSelection(skills, hidden = [], maxDescription = MAX_DESCRIPTION, maxEntries = MAX_ENTRIES) {
  const blocked = new Set(Array.isArray(hidden) ? hidden : []);
  const eligible = (Array.isArray(skills) ? skills : [])
    .filter(skill => skill !== null && typeof skill === 'object' && typeof skill.name === 'string' && skill.name !== '' && !blocked.has(skill.name));
  const entries = eligible
    .slice(0, maxEntries)
    .map(skill => ({ name: skill.name, description: clean(skill.description).slice(0, maxDescription) }))
    .sort((left, right) => left.name < right.name ? -1 : left.name > right.name ? 1 : 0);
  return { entries, total: eligible.length, truncated: eligible.length > maxEntries };
}

/** One catalog entry per skill, hidden names removed, sorted by name. */
export function catalogEntries(skills, hidden = [], maxDescription = MAX_DESCRIPTION, maxEntries = MAX_ENTRIES) {
  return catalogSelection(skills, hidden, maxDescription, maxEntries).entries;
}

/** Identity of one catalog: entries plus how complete the discovery was. */
export function catalogDigest(entries, incomplete = false, truncated = false) {
  const canonical = (Array.isArray(entries) ? entries : []).map(entry => JSON.stringify([entry.name, entry.description])).join('\n');
  const salts = [incomplete ? 'incomplete' : '', truncated ? 'truncated' : ''].filter(Boolean);
  return createHash('sha256').update(salts.length === 0 ? '' : salts.join(',') + '\n').update(canonical).digest('hex');
}

/** The model-facing catalog text, the same frames the official skill tool emits. */
export function catalogText(entries, { incomplete = false, truncated = false, total = 0, update = false } = {}) {
  const lines = (Array.isArray(entries) ? entries : []).map(entry => '- \u0060' + entry.name + '\u0060: ' + esc(entry.description));
  const head = update
    ? (incomplete
      ? 'Skill discovery is incomplete. This catalog of currently available skills replaces every earlier available-skills list in this session:'
      : truncated
        ? 'The available skill catalog changed. This catalog replaces every earlier available-skills list in this session:'
        : 'The available skill catalog changed. This complete catalog replaces every earlier available-skills list in this session:')
    : (entries.length === 0
      ? 'No skills could be confirmed in this discovery attempt.'
      : 'A skill is a reusable set of task-specific instructions. The following skills are available in this session:');
  return [
    '<system-reminder>',
    head,
    '',
    '<available_skills>',
    ...lines,
    '</available_skills>',
    '',
    ...incomplete ? ['Some skills could not be checked. Only confirmed skills are listed; a lower-priority definition of the same name may be selected when a preferred source is unavailable. Discovery will be retried on the next request.', ''] : [],
    // A capped catalog says so. Without this line the message reads as the whole
    // catalog, and a skill past the cap looks uninstalled.
    ...truncated ? [`Only the first ${Array.isArray(entries) ? entries.length : 0} of ${total} matching skills are listed here. The catalog is capped, so a skill missing from this list may still be installed: call the \u0060skill\u0060 tool with the exact name, or hide skills you do not use to make room for others.`, ''] : [],
    ...entries.length === 0
      ? [update
        ? (incomplete ? 'No skills could be confirmed in this discovery attempt. Do not use names from earlier skill catalogs.' : 'No skills are currently available through the \u0060skill\u0060 tool. Do not use names from earlier skill catalogs.') : 'Wait for an updated catalog before calling the \u0060skill\u0060 tool. Do not infer skill instructions from an empty catalog.',
        'A user may still invoke a skill directly; its <skill_content> block then appears in this conversation. Follow it, and do not call the \u0060skill\u0060 tool for it.']
      : [update
        ? 'Use only names in this replacement catalog. If the user names a listed skill, or the task clearly matches its description, call the \u0060skill\u0060 tool with the exact name before acting.'
        : 'If the user names a skill, or the task clearly matches a skill\u2019s description, call the \u0060skill\u0060 tool with the exact skill name before taking task actions. Load all applicable skills, then follow their full instructions. This catalog contains summaries only; do not infer or follow a skill\u2019s instructions until it has been loaded.',
        'A user may also invoke a skill directly; its <skill_content> block then appears in this conversation. Follow it, and do not call the \u0060skill\u0060 tool again for that skill.'],
    '</system-reminder>',
  ].join('\n');
}

/** The source object carried by the catalog message. */
export function catalogSource(entries, { incomplete = false, truncated = false, update = false } = {}) {
  return {
    kind: CATALOG_KIND,
    form: 'catalog',
    ...update ? { update: true } : {},
    entries,
    ...incomplete ? { incomplete: true } : {},
    ...truncated ? { truncated: true } : {},
  };
}

/** Entries of one catalog source, or undefined when the record is not a usable catalog. */
export function readCatalogSource(source) {
  if (source === null || typeof source !== 'object' || source.kind !== CATALOG_KIND || !Array.isArray(source.entries)) return undefined;
  const entries = [];
  for (const entry of source.entries) {
    if (entry === null || typeof entry !== 'object' || typeof entry.name !== 'string' || entry.name === ''
      || typeof entry.description !== 'string') return undefined;
    entries.push({ name: entry.name, description: entry.description });
  }
  return { entries, incomplete: source.incomplete === true, truncated: source.truncated === true };
}

/** The first catalog message in a model-visible message list. */
export function catalogMessageOf(messages) {
  for (const message of Array.isArray(messages) ? messages : []) {
    if (message?.source?.kind !== CATALOG_KIND) continue;
    const read = readCatalogSource(message.source);
    if (read !== undefined) return { message, ...read };
  }
  return undefined;
}

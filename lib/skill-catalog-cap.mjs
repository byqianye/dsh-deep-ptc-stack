// What one catalog publishes, and how many candidates it had.
//
// Split out of skill-catalog.mjs on purpose: a live update keeps the previous version's modules in
// memory, so a name imported from a file that already existed in an earlier release must exist in
// that release too. scripts/check-live-update.mjs enforces exactly that, and the entry cap is newer
// than skill-catalog.mjs.

import { MAX_DESCRIPTION, MAX_ENTRIES } from './skill-catalog.mjs';

const clean = value => typeof value === 'string' ? value.replace(/[\u0000-\u001f]/gu, ' ').trim() : '';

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

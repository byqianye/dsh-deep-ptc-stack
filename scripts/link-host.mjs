// Link the host's @deepseek-ai/* packages into this repository's node_modules.
//
// The plugin resolves official runtime packages through the host's module graph
// (lib/upstream.mjs), but the test suite imports them directly, so a plain
// `node --test` needs them under this repository's node_modules. Those links
// cannot be committed and used to be created by hand against one exact install;
// after a host upgrade every one of them dangled, and the suite then failed with
// ERR_MODULE_NOT_FOUND before a single case ran — which reads as 21 broken tests
// but is one broken environment.
//
// This script discovers an installed host, prunes dead or foreign links and
// recreates the rest. It is idempotent and only touches node_modules/@deepseek-ai;
// no runtime behavior depends on it.
//
//   npm run link:host                     # newest installed host
//   npm run link:host -- /path/to/install # explicit install root
import { existsSync, lstatSync, mkdirSync, readdirSync, readlinkSync, rmSync, statSync, symlinkSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

const PACKAGE_SCOPE = '@deepseek-ai';
const HOST_SCOPES = [
  ['resources', 'app', 'dsh', 'node_modules', PACKAGE_SCOPE],
  ['resources', 'app', 'node_modules', PACKAGE_SCOPE],
];

/** Candidate install roots, most explicit first. */
function candidateRoots() {
  const roots = [];
  if (process.argv[2]) roots.push(resolve(process.argv[2]));
  if (process.env.DSH_HOST_ROOT) roots.push(resolve(process.env.DSH_HOST_ROOT));
  const desktop = join(homedir(), 'Applications', 'DSH Desktop');
  roots.push(join(desktop, 'current'), desktop);
  if (existsSync(desktop)) {
    for (const entry of readdirSync(desktop, { withFileTypes: true })) {
      if (entry.isDirectory() && entry.name.endsWith('-official')) roots.push(join(desktop, entry.name));
    }
  }
  roots.push('/opt/dsh', '/opt/dsh-current');
  return [...new Set(roots)];
}

const scopeOf = root => HOST_SCOPES.map(parts => join(root, ...parts)).find(dir => existsSync(dir));
const explicitRoot = process.argv[2] ? resolve(process.argv[2]) : undefined;
const envRoot = process.env.DSH_HOST_ROOT ? resolve(process.env.DSH_HOST_ROOT) : undefined;
const roots = candidateRoots();
const requestedRoot = explicitRoot ?? envRoot;

if (requestedRoot !== undefined && scopeOf(requestedRoot) === undefined) {
  console.error(`The explicitly selected DSH host has no ${PACKAGE_SCOPE} package scope: ${requestedRoot}`);
  process.exit(1);
}

/** Newest discovered install wins only when no host was explicitly selected. */
function freshness(root) {
  try {
    return statSync(scopeOf(root)).mtimeMs;
  } catch {
    return 0;
  }
}
const discovered = roots.filter(root => root !== explicitRoot && root !== envRoot && scopeOf(root) !== undefined);
const chosen = requestedRoot ?? discovered.sort((a, b) => freshness(b) - freshness(a))[0];

if (chosen === undefined) {
  console.error('No installed DSH host found.');
  console.error('Pass its install root explicitly: npm run link:host -- "/path/to/0.2.2-rc.5-official"');
  console.error('or set DSH_HOST_ROOT. Looked at:');
  for (const root of roots) console.error(`  ${root}`);
  process.exit(1);
}

/** Package directory for one name: dsh layout first, flat app layout second. */
function sourceOf(name) {
  for (const parts of HOST_SCOPES) {
    const candidate = join(chosen, ...parts, name);
    if (existsSync(candidate)) return candidate;
  }
  return undefined;
}

const isLink = path => {
  try {
    return lstatSync(path).isSymbolicLink();
  } catch {
    return false;
  }
};

const target = join(import.meta.dirname, '..', 'node_modules', PACKAGE_SCOPE);
mkdirSync(target, { recursive: true });

const wanted = new Set();
for (const parts of HOST_SCOPES) {
  const scope = join(chosen, ...parts);
  if (existsSync(scope)) for (const name of readdirSync(scope)) if (!name.startsWith('.')) wanted.add(name);
}

let pruned = 0;
for (const name of readdirSync(target)) {
  const path = join(target, name);
  const source = wanted.has(name) ? sourceOf(name) : undefined;
  const live = isLink(path) && existsSync(path) && source !== undefined && readlinkSync(path) === source;
  if (!live) {
    rmSync(path, { force: true, recursive: true });
    pruned += 1;
  }
}

let created = 0;
let unchanged = 0;
const missing = [];
for (const name of wanted) {
  const path = join(target, name);
  if (existsSync(path)) {
    unchanged += 1;
    continue;
  }
  const source = sourceOf(name);
  if (source === undefined) {
    missing.push(name);
    continue;
  }
  symlinkSync(source, path, 'junction');
  created += 1;
}

console.log(`host: ${chosen}`);
console.log(`packages: ${wanted.size} (${created} linked, ${unchanged} already correct, ${pruned} replaced)`);
if (missing.length > 0) console.log(`declared in no host scope, skipped: ${missing.join(', ')}`);

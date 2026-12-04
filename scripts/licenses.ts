/**
 * Writes dist/THIRD_PARTY_LICENSES.txt: every runtime package installed for the
 * browser build (a superset of what the bundler keeps), with its license text. Fails if a license is not on the
 * permissive allow-list, so nothing copyleft or unknown slips into a release.
 *
 *   npm run build   (runs this after vite build)
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const ALLOWED = new Set(['OFL-1.1', 'MIT', 'ISC', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', '0BSD', 'Zlib', 'CC0-1.0', 'Unlicense', 'BlueOak-1.0.0']);
const root = process.cwd();

interface Pkg {
  name: string;
  version: string;
  license?: string | { type: string };
  repository?: string | { url: string };
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

function resolvePkg(name: string, from: string): string | null {
  let dir = from;
  for (;;) {
    const candidate = join(dir, 'node_modules', name, 'package.json');
    if (existsSync(candidate)) return candidate;
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

const seen = new Map<string, { pkg: Pkg; dir: string }>();
function visit(name: string, from: string): void {
  const file = resolvePkg(name, from);
  if (!file) return; // optional peer (e.g. React Native) not installed
  const pkg = JSON.parse(readFileSync(file, 'utf8')) as Pkg;
  const key = `${pkg.name}@${pkg.version}`;
  if (seen.has(key)) return;
  const dir = dirname(file);
  seen.set(key, { pkg, dir });
  for (const dep of Object.keys({ ...pkg.dependencies, ...pkg.peerDependencies })) visit(dep, dir);
}

const app = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as Pkg;
for (const dep of Object.keys(app.dependencies ?? {})) visit(dep, root);

const licenseFile = (dir: string) => readdirSync(dir).find((f) => /^(licen[sc]e|copying)(\.|$)/i.test(f));
const dirOf = new Map([...seen.values()].map((e) => [e.pkg, e.dir]));
/** SPDX id from package.json, or from a standard MIT license file when the field is missing. */
const licenseOf = (p: Pkg): string => {
  const declared = typeof p.license === 'string' ? p.license : p.license?.type;
  if (declared) return declared;
  const dir = dirOf.get(p);
  const file = dir && licenseFile(dir);
  if (dir && file && /Permission is hereby granted, free of charge/.test(readFileSync(join(dir, file), 'utf8'))) return 'MIT';
  return 'UNKNOWN';
};
const repoOf = (p: Pkg) => (typeof p.repository === 'string' ? p.repository : (p.repository?.url ?? ''));
const allowed = (spdx: string) => spdx.replace(/[()]/g, '').split(/\s+OR\s+/).some((s) => ALLOWED.has(s.trim()));

const entries = [...seen.values()].sort((a, b) => a.pkg.name.localeCompare(b.pkg.name));
const bad = entries.filter((e) => !allowed(licenseOf(e.pkg)));
const parts = entries.map(({ pkg, dir }) => {
  const file = licenseFile(dir);
  const text = file ? readFileSync(join(dir, file), 'utf8').trim() : `(no license file shipped; package.json says ${licenseOf(pkg)})`;
  return `${pkg.name} ${pkg.version}\nLicense: ${licenseOf(pkg)}\n${repoOf(pkg)}\n\n${text}\n`;
});

const header = `HEX_GAME third-party software\n\nThis build includes the following open-source packages.\n\n`;
const out = join(root, 'dist', 'THIRD_PARTY_LICENSES.txt');
if (!existsSync(dirname(out))) throw new Error('dist/ not found: run vite build first');
writeFileSync(out, header + parts.join(`\n${'-'.repeat(72)}\n\n`));

const counts: Record<string, number> = {};
for (const e of entries) counts[licenseOf(e.pkg)] = (counts[licenseOf(e.pkg)] ?? 0) + 1;
console.log(`Wrote ${out}: ${entries.length} packages`, counts);
if (bad.length) {
  console.error('Licenses not on the allow-list:', bad.map((e) => `${e.pkg.name} (${licenseOf(e.pkg)})`).join(', '));
  process.exit(1);
}

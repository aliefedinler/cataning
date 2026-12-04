import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Layer guard. The engine and bots must stay pure so they can run on a server,
 * in a Web Worker, or headless in tests. tsconfig.engine.json already removes
 * DOM and Node types; this test also catches imports and non-deterministic calls.
 */
const root = join(__dirname, '..', '..', '..');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === '__tests__' ? [] : sourceFiles(path);
    return path.endsWith('.ts') && !path.endsWith('.test.ts') ? [path] : [];
  });
}

const pureFiles = [...sourceFiles(join(root, 'src', 'engine')), ...sourceFiles(join(root, 'src', 'ai'))];

const forbidden: [RegExp, string][] = [
  [/from ['"](react|react-dom|three|@react-three\/[^'"]+|howler|zustand)['"]/, 'UI/render import'],
  [/from ['"]node:/, 'Node built-in import'],
  [/\bMath\.random\b/, 'Math.random (use the seeded RNG)'],
  [/\bDate\.now\b|\bnew Date\b|\bperformance\.now\b/, 'clock access'],
  [/\b(window|document|localStorage|navigator)\./, 'browser global'],
  [/\bsetTimeout\b|\bsetInterval\b/, 'timers'],
];

describe('architecture', () => {
  it('finds the pure source files', () => {
    expect(pureFiles.length).toBeGreaterThan(10);
  });

  it.each(pureFiles.map((f) => [relative(root, f), f]))('%s stays pure', (_name, file) => {
    const code = readFileSync(file, 'utf8');
    for (const [pattern, what] of forbidden) expect(code, what).not.toMatch(pattern);
  });

  it('ai only imports the engine through its public API (plus the RNG)', () => {
    for (const f of pureFiles.filter((p) => p.includes(`${join('src', 'ai')}`))) {
      const code = readFileSync(f, 'utf8');
      const imports = [...code.matchAll(/from ['"](\.\.\/engine[^'"]*)['"]/g)].map((m) => m[1]);
      for (const i of imports) expect(['../engine', '../engine/rng']).toContain(i);
    }
  });
});

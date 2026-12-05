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
    return /\.tsx?$/.test(path) && !path.endsWith('.test.ts') ? [path] : [];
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

/**
 * Render and UI layering: the 3D scene reads game data passed in as props and
 * never reaches into UI state, so it can be driven by a local game, a replay
 * or (later) a network client. The UI talks to the render layer through its
 * public index only.
 */
describe('render and ui layers', () => {
  const renderFiles = sourceFiles(join(root, 'src', 'render'));
  const uiFiles = sourceFiles(join(root, 'src', 'ui'));
  const importsOf = (file: string) => [...readFileSync(file, 'utf8').matchAll(/from ['"]([^'"]+)['"]/g)].map((m) => m[1]!);

  it('finds the render and ui files', () => {
    expect(renderFiles.length).toBeGreaterThan(10);
    expect(uiFiles.length).toBeGreaterThan(2);
  });

  it.each(renderFiles.map((f) => [relative(root, f), f]))('%s does not import UI code or UI state', (_name, file) => {
    for (const i of importsOf(file)) {
      expect(i).not.toMatch(/(^|\/)ui(\/|$)/);
      expect(i).not.toBe('zustand');
    }
  });

  it.each(uiFiles.map((f) => [relative(root, f), f]))('%s only uses the render layer through its index', (_name, file) => {
    for (const i of importsOf(file).filter((x) => x.includes('render'))) expect(i).toBe('../render');
  });

  it('the engine and bots never import the render or ui layers', () => {
    for (const f of pureFiles) {
      for (const i of importsOf(f)) expect(i).not.toMatch(/(^|\/)(render|ui)(\/|$)/);
    }
  });
});

/** The game client sits between the UI and the engine. It must not know about React or the 3D scene. */
describe('client layer', () => {
  const clientFiles = sourceFiles(join(root, 'src', 'client'));
  const importsOf = (file: string) => [...readFileSync(file, 'utf8').matchAll(/from ['"]([^'"]+)['"]/g)].map((m) => m[1]!);

  it.each(clientFiles.map((f) => [relative(root, f), f]))('%s only imports the engine and bots', (_name, file) => {
    for (const i of importsOf(file)) expect(['../engine', '../ai', './types', './local', './avatar', '../local', '../types']).toContain(i);
  });

  it('render never imports the client', () => {
    for (const f of sourceFiles(join(root, 'src', 'render'))) {
      for (const i of importsOf(f)) expect(i).not.toMatch(/(^|\/)client(\/|$)/);
    }
  });
});

/** Sound plays from events: it must not depend on React, three, the scene or the UI. */
describe('audio layer', () => {
  const audioFiles = sourceFiles(join(root, 'src', 'audio'));
  it('finds the audio files', () => expect(audioFiles.length).toBeGreaterThanOrEqual(3));
  it.each(audioFiles.map((f) => [relative(root, f), f]))('%s imports nothing but the engine', (_name, file) => {
    const imports = [...readFileSync(file, 'utf8').matchAll(/from ['"]([^'"]+)['"]/g)].map((m) => m[1]!);
    for (const i of imports) expect(i === '../engine' || i.startsWith('./')).toBe(true);
  });
});

/** Time of day and weather are plain functions of the clock: no React, three, scene, UI or sound. */
describe('world layer', () => {
  const worldFiles = sourceFiles(join(root, 'src', 'world'));
  it('finds the world files', () => expect(worldFiles.length).toBeGreaterThanOrEqual(1));
  it.each(worldFiles.map((f) => [relative(root, f), f]))('%s imports nothing outside itself', (_name, file) => {
    const imports = [...readFileSync(file, 'utf8').matchAll(/from ['"]([^'"]+)['"]/g)].map((m) => m[1]!);
    for (const i of imports) expect(i.startsWith('./')).toBe(true);
  });
  it('sound does not depend on it (the UI passes the weather in)', () => {
    for (const f of sourceFiles(join(root, 'src', 'audio'))) expect(readFileSync(f, 'utf8')).not.toMatch(/from ['"][^'"]*world['"]/);
  });
});

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Preload berjalan di sandbox Electron: satu-satunya modul yang boleh
 * di-require adalah 'electron' (dan modul bawaan node: bila ada).
 * Paket npm seperti zod harus sudah terbundel ke dalam file preload.
 */
describe('bundel preload', () => {
  it('tidak me-require paket npm selain electron', () => {
    const root = join(import.meta.dirname, '..', '..');
    execFileSync(
      process.execPath,
      [join(root, 'node_modules', 'electron-vite', 'dist', 'cli.js'), 'build'],
      { cwd: root, stdio: 'pipe', timeout: 120_000 },
    );

    const bundle = readFileSync(join(root, 'out', 'preload', 'index.cjs'), 'utf8');
    const requiredModules = [...bundle.matchAll(/require\(\s*["']([^"']+)["']\s*\)/g)].map(
      (match) => match[1],
    );
    const disallowed = requiredModules.filter(
      (name) => name !== 'electron' && !name?.startsWith('node:'),
    );
    expect(disallowed).toEqual([]);
    expect(requiredModules).toContain('electron');
  }, 180_000);
});

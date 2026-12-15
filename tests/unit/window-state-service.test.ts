import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { noopLogger } from '@main/logging/logger';
import { DEFAULT_WINDOW_STATE, WindowStateService } from '@main/services/window-state-service';

describe('WindowStateService', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'muse-deck-window-'));
  });

  afterEach(() => {
    vi.useRealTimers();
    rmSync(dir, { recursive: true, force: true });
  });

  it('bawaan bila file belum ada', () => {
    const service = new WindowStateService(dir, noopLogger);
    expect(service.load()).toEqual(DEFAULT_WINDOW_STATE);
  });

  it('menyimpan dengan debounce lalu membaca ulang', () => {
    vi.useFakeTimers();
    const service = new WindowStateService(dir, noopLogger, 300);
    service.scheduleSave({ ...DEFAULT_WINDOW_STATE, width: 1000 });
    service.scheduleSave({ ...DEFAULT_WINDOW_STATE, width: 1100, x: 10, y: 20 });
    expect(existsSync(join(dir, 'window-state.json'))).toBe(false);

    vi.advanceTimersByTime(300);

    const saved = JSON.parse(readFileSync(join(dir, 'window-state.json'), 'utf8')) as {
      width: number;
    };
    expect(saved.width).toBe(1100);
    expect(new WindowStateService(dir, noopLogger).load().width).toBe(1100);
  });

  it('file korup dipindahkan, tidak ditimpa', () => {
    writeFileSync(join(dir, 'window-state.json'), '{rusak');
    const service = new WindowStateService(dir, noopLogger);
    expect(service.load()).toEqual(DEFAULT_WINDOW_STATE);
    const corruptFiles = readdirSync(dir).filter((name) => name.includes('.corrupt-'));
    expect(corruptFiles).toHaveLength(1);
    expect(readFileSync(join(dir, corruptFiles[0]!), 'utf8')).toBe('{rusak');
  });
});

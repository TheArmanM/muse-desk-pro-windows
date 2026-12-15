import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { z } from 'zod';
import type { Logger } from '@main/logging/logger';

export const windowStateSchema = z.strictObject({
  width: z.number().int().min(760).max(10000),
  height: z.number().int().min(480).max(10000),
  x: z.number().int().nullable(),
  y: z.number().int().nullable(),
  isMaximized: z.boolean(),
});

export type WindowState = z.infer<typeof windowStateSchema>;

export const DEFAULT_WINDOW_STATE: WindowState = {
  width: 1280,
  height: 800,
  x: null,
  y: null,
  isMaximized: false,
};

const WINDOW_STATE_FILENAME = 'window-state.json';
const DEBOUNCE_MS = 300;

/**
 * State jendela disimpan terpisah dari database akun dan ditulis dengan
 * debounce, sehingga menggeser jendela tidak pernah menulis ulang data akun.
 * File yang korup dipindahkan, tidak ditimpa.
 */
export class WindowStateService {
  private readonly filePath: string;
  private pendingState: WindowState | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    userDataDir: string,
    private readonly logger: Logger,
    private readonly debounceMs: number = DEBOUNCE_MS,
  ) {
    this.filePath = join(userDataDir, WINDOW_STATE_FILENAME);
  }

  load(): WindowState {
    if (!existsSync(this.filePath)) {
      return { ...DEFAULT_WINDOW_STATE };
    }
    try {
      const raw = readFileSync(this.filePath, 'utf8');
      const parsed = windowStateSchema.safeParse(JSON.parse(raw) as unknown);
      if (!parsed.success) {
        throw new Error('Skema window state tidak valid');
      }
      return parsed.data;
    } catch (error) {
      const corruptPath = `${this.filePath}.corrupt-${new Date()
        .toISOString()
        .replace(/[:.]/g, '-')}`;
      try {
        renameSync(this.filePath, corruptPath);
      } catch {
        this.logger.warn('Gagal memindahkan window state yang korup');
      }
      this.logger.warn('Window state korup; memakai nilai bawaan', {
        error: error instanceof Error ? error.message : String(error),
      });
      return { ...DEFAULT_WINDOW_STATE };
    }
  }

  scheduleSave(state: WindowState): void {
    this.pendingState = windowStateSchema.parse(state);
    if (this.timer) {
      clearTimeout(this.timer);
    }
    this.timer = setTimeout(() => {
      this.timer = null;
      this.flush();
    }, this.debounceMs);
  }

  flush(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (!this.pendingState) {
      return;
    }
    const state = this.pendingState;
    this.pendingState = null;
    mkdirSync(dirname(this.filePath), { recursive: true });
    const tempPath = `${this.filePath}.tmp`;
    writeFileSync(tempPath, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
    renameSync(tempPath, this.filePath);
  }
}

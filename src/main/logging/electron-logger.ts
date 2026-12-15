import log from 'electron-log/main';
import type { Logger } from './logger';

const MAX_LOG_BYTES = 5 * 1024 * 1024;

/**
 * Logger terstruktur berbasis electron-log.
 * File log dirotasi berdasarkan ukuran; tidak ada console.log di kode aplikasi.
 */
export function createElectronLogger(): Logger {
  log.initialize();
  log.transports.file.level = 'info';
  log.transports.file.maxSize = MAX_LOG_BYTES;
  log.transports.console.level = 'warn';

  return {
    debug: (message, meta) => log.debug(message, meta ?? {}),
    info: (message, meta) => log.info(message, meta ?? {}),
    warn: (message, meta) => log.warn(message, meta ?? {}),
    error: (message, meta) => log.error(message, meta ?? {}),
  };
}

export function getLogFilePath(): string {
  return log.transports.file.getFile().path;
}

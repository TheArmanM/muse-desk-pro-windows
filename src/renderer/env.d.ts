import type { MuseDeckApi } from '@shared/ipc-contract';

declare global {
  interface Window {
    museDeck: MuseDeckApi;
  }
}

export {};

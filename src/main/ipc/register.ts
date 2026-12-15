import { ipcContract, type IpcChannelContract } from '@shared/ipc-contract';
import { err, ok, type Result } from '@shared/schemas';
import { isTrustedSenderUrl } from '@main/security/ipc-guard';
import type { Logger } from '@main/logging/logger';

export interface IpcMainLike {
  handle(
    channel: string,
    listener: (event: IpcEventLike, input: unknown) => Promise<unknown>,
  ): void;
}

export interface IpcEventLike {
  senderFrame: { url: string } | null;
}

export type IpcHandlers = {
  [Name in keyof typeof ipcContract]: (
    input: ContractInput<(typeof ipcContract)[Name]>,
  ) =>
    | Promise<ContractOutput<(typeof ipcContract)[Name]>>
    | ContractOutput<(typeof ipcContract)[Name]>;
};

type ContractInput<C> = C extends IpcChannelContract<infer Input, unknown> ? Input : never;
type ContractOutput<C> = C extends IpcChannelContract<unknown, infer Output> ? Output : never;

/** Error domain yang boleh diteruskan ke renderer sebagai Result. */
export class IpcDomainError extends Error {
  constructor(
    readonly code: 'NOT_FOUND' | 'CONFLICT' | 'VALIDATION',
    message: string,
  ) {
    super(message);
    this.name = 'IpcDomainError';
  }
}

/**
 * Mendaftarkan semua kanal kontrak IPC. Setiap handler:
 * 1. memeriksa frame pengirim adalah renderer aplikasi,
 * 2. memvalidasi input dengan skema zod kontrak,
 * 3. memvalidasi output sebelum dikirim balik,
 * 4. mengembalikan Result bertipe, bukan exception mentah.
 */
export function registerIpcHandlers(
  ipcMain: IpcMainLike,
  handlers: IpcHandlers,
  logger: Logger,
  devRendererUrl: string | null,
): void {
  for (const name of Object.keys(ipcContract) as (keyof typeof ipcContract)[]) {
    const contract = ipcContract[name] as IpcChannelContract<unknown, unknown>;
    const handler = handlers[name] as (input: unknown) => Promise<unknown> | unknown;

    ipcMain.handle(contract.channel, async (event, rawInput) => {
      if (!isTrustedSenderUrl(event.senderFrame?.url, devRendererUrl)) {
        logger.warn('IPC ditolak: pengirim tidak tepercaya', {
          channel: contract.channel,
        });
        return err('FORBIDDEN', 'Pengirim IPC tidak diizinkan');
      }

      const parsedInput = contract.inputSchema.safeParse(rawInput ?? {});
      if (!parsedInput.success) {
        return err('VALIDATION', 'Input tidak valid');
      }

      let result: Result<unknown>;
      try {
        result = ok(await handler(parsedInput.data));
      } catch (error) {
        if (error instanceof IpcDomainError) {
          result = err(error.code, error.message);
        } else {
          logger.error('Handler IPC gagal', {
            channel: contract.channel,
            error: error instanceof Error ? error.message : String(error),
          });
          result = err('INTERNAL', 'Terjadi kesalahan internal');
        }
      }

      const parsedOutput = contract.outputSchema.safeParse(result);
      if (!parsedOutput.success) {
        logger.error('Output IPC tidak lolos skema kontrak', {
          channel: contract.channel,
        });
        return err('INTERNAL', 'Terjadi kesalahan internal');
      }
      return parsedOutput.data;
    });
  }
}

import Database from 'better-sqlite3';
import { beforeEach, describe, expect, it } from 'vitest';
import { runMigrations } from '@main/db/migrations';
import {
  AccountNotFoundError,
  AccountsService,
  ReorderConflictError,
} from '@main/services/accounts-service';
import type { CreateAccountInput } from '@shared/schemas';

const IDS = [
  '00000000-0000-4000-8000-000000000001',
  '00000000-0000-4000-8000-000000000002',
  '00000000-0000-4000-8000-000000000003',
];

function input(name: string): CreateAccountInput {
  return { name, role: '', icon: 'bot', color: '#7c5cff', groupName: null };
}

describe('AccountsService', () => {
  let service: AccountsService;
  let nextId: number;

  beforeEach(() => {
    const db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    runMigrations(db);
    nextId = 0;
    service = new AccountsService(
      db,
      () => IDS[nextId++] ?? IDS[0]!,
      () => new Date('2026-12-15T00:00:00.000Z'),
    );
  });

  it('nol akun adalah keadaan valid', () => {
    expect(service.list()).toEqual([]);
  });

  it('menambah akun dengan urutan menaik', () => {
    const first = service.create(input('Satu'));
    const second = service.create(input('Dua'));
    expect(first.sortOrder).toBe(0);
    expect(second.sortOrder).toBe(1);
    expect(service.list().map((account) => account.name)).toEqual(['Satu', 'Dua']);
  });

  it('mengedit akun dan menolak akun yang tidak ada', () => {
    const account = service.create(input('Satu'));
    const updated = service.update({
      id: account.id,
      patch: { name: 'Baru', groupName: 'Kerja' },
    });
    expect(updated.name).toBe('Baru');
    expect(updated.groupName).toBe('Kerja');
    expect(() => service.update({ id: IDS[1]!, patch: { name: 'Hantu' } })).toThrow(
      AccountNotFoundError,
    );
  });

  it('mengurutkan ulang secara transaksional dan menolak daftar tidak cocok', () => {
    const first = service.create(input('Satu'));
    const second = service.create(input('Dua'));
    const reordered = service.reorder([second.id, first.id]);
    expect(reordered.map((account) => account.name)).toEqual(['Dua', 'Satu']);
    expect(reordered.map((account) => account.sortOrder)).toEqual([0, 1]);
    expect(() => service.reorder([first.id])).toThrow(ReorderConflictError);
    expect(() => service.reorder([first.id, first.id])).toThrow(ReorderConflictError);
  });

  it('menghapus akun dan menormalkan urutan', () => {
    const first = service.create(input('Satu'));
    service.create(input('Dua'));
    service.delete(first.id);
    const remaining = service.list();
    expect(remaining).toHaveLength(1);
    expect(remaining[0]?.sortOrder).toBe(0);
    expect(() => service.delete(first.id)).toThrow(AccountNotFoundError);
  });
});

import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import {
  accountSchema,
  type Account,
  type CreateAccountInput,
  type UpdateAccountInput,
} from '@shared/schemas';

interface AccountRow {
  id: string;
  name: string;
  role: string;
  icon: string;
  color: string;
  group_name: string | null;
  sort_order: number;
  zoom_factor: number;
  last_selected_at: string | null;
  created_at: string;
  updated_at: string;
}

function rowToAccount(row: AccountRow): Account {
  return accountSchema.parse({
    id: row.id,
    name: row.name,
    role: row.role,
    icon: row.icon,
    color: row.color,
    groupName: row.group_name,
    sortOrder: row.sort_order,
    zoomFactor: row.zoom_factor,
    lastSelectedAt: row.last_selected_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  });
}

export class AccountNotFoundError extends Error {
  constructor(id: string) {
    super(`Akun tidak ditemukan: ${id}`);
    this.name = 'AccountNotFoundError';
  }
}

export class ReorderConflictError extends Error {
  constructor() {
    super('Daftar urutan tidak cocok dengan akun yang ada');
    this.name = 'ReorderConflictError';
  }
}

export class AccountsService {
  constructor(
    private readonly db: Database.Database,
    private readonly generateId: () => string = randomUUID,
    private readonly now: () => Date = () => new Date(),
  ) {}

  list(): Account[] {
    const rows = this.db
      .prepare('SELECT * FROM accounts ORDER BY sort_order ASC, created_at ASC')
      .all() as AccountRow[];
    return rows.map(rowToAccount);
  }

  getById(id: string): Account | null {
    const row = this.db.prepare('SELECT * FROM accounts WHERE id = ?').get(id) as
      AccountRow | undefined;
    return row ? rowToAccount(row) : null;
  }

  create(input: CreateAccountInput): Account {
    const timestamp = this.now().toISOString();
    const maxRow = this.db
      .prepare('SELECT COALESCE(MAX(sort_order), -1) AS max_order FROM accounts')
      .get() as { max_order: number };
    const account: Account = {
      id: this.generateId(),
      name: input.name,
      role: input.role,
      icon: input.icon,
      color: input.color,
      groupName: input.groupName,
      sortOrder: maxRow.max_order + 1,
      zoomFactor: 1,
      lastSelectedAt: null,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    this.db
      .prepare(
        `INSERT INTO accounts
           (id, name, role, icon, color, group_name, sort_order, zoom_factor, last_selected_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        account.id,
        account.name,
        account.role,
        account.icon,
        account.color,
        account.groupName,
        account.sortOrder,
        account.zoomFactor,
        account.lastSelectedAt,
        account.createdAt,
        account.updatedAt,
      );
    return account;
  }

  update(input: UpdateAccountInput): Account {
    const existing = this.getById(input.id);
    if (!existing) {
      throw new AccountNotFoundError(input.id);
    }
    const { patch } = input;
    const updated: Account = {
      ...existing,
      name: patch.name ?? existing.name,
      role: patch.role ?? existing.role,
      icon: patch.icon ?? existing.icon,
      color: patch.color ?? existing.color,
      groupName: patch.groupName !== undefined ? patch.groupName : existing.groupName,
      updatedAt: this.now().toISOString(),
    };
    this.db
      .prepare(
        `UPDATE accounts
           SET name = ?, role = ?, icon = ?, color = ?, group_name = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        updated.name,
        updated.role,
        updated.icon,
        updated.color,
        updated.groupName,
        updated.updatedAt,
        updated.id,
      );
    return updated;
  }

  delete(id: string): void {
    const result = this.db.prepare('DELETE FROM accounts WHERE id = ?').run(id);
    if (result.changes === 0) {
      throw new AccountNotFoundError(id);
    }
    this.normalizeSortOrder();
  }

  reorder(orderedIds: readonly string[]): Account[] {
    const existingIds = new Set(this.list().map((account) => account.id));
    const uniqueIds = new Set(orderedIds);
    if (
      orderedIds.length !== existingIds.size ||
      uniqueIds.size !== orderedIds.length ||
      orderedIds.some((id) => !existingIds.has(id))
    ) {
      throw new ReorderConflictError();
    }

    const updateOrder = this.db.prepare('UPDATE accounts SET sort_order = ? WHERE id = ?');
    const applyOrder = this.db.transaction(() => {
      orderedIds.forEach((id, index) => {
        updateOrder.run(index, id);
      });
    });
    applyOrder();
    return this.list();
  }

  setZoomFactor(id: string, zoomFactor: number): void {
    this.db.prepare('UPDATE accounts SET zoom_factor = ? WHERE id = ?').run(zoomFactor, id);
  }

  markSelected(id: string): void {
    this.db
      .prepare('UPDATE accounts SET last_selected_at = ? WHERE id = ?')
      .run(this.now().toISOString(), id);
  }

  private normalizeSortOrder(): void {
    const accounts = this.list();
    const updateOrder = this.db.prepare('UPDATE accounts SET sort_order = ? WHERE id = ?');
    const applyOrder = this.db.transaction(() => {
      accounts.forEach((account, index) => {
        if (account.sortOrder !== index) {
          updateOrder.run(index, account.id);
        }
      });
    });
    applyOrder();
  }
}

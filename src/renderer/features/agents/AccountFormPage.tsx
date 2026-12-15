import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft } from 'lucide-react';
import type { Account } from '@shared/schemas';
import { ACCOUNT_ICON_NAMES, AccountIcon } from '@renderer/components/AccountIcon';
import { useAppStore } from '@renderer/app/store';

export interface AccountFormState {
  id?: string;
  name: string;
  role: string;
  icon: Account['icon'];
  color: string;
  groupName: string;
}

export function emptyAccountForm(): AccountFormState {
  return { name: '', role: '', icon: 'bot', color: '#7c5cff', groupName: '' };
}

export function formFromAccount(account: Account): AccountFormState {
  return {
    id: account.id,
    name: account.name,
    role: account.role,
    icon: account.icon,
    color: account.color,
    groupName: account.groupName ?? '',
  };
}

/**
 * Formulir tambah/edit akun sebagai halaman sendiri, bukan dialog di atas
 * halaman lain, agar tidak pernah tertutup view native Muse.
 */
export function AccountFormPage(props: {
  form: AccountFormState;
  onCancel: () => void;
  onSaved: (accountId: string, isNew: boolean) => void;
}): React.JSX.Element {
  const { t } = useTranslation();
  const saveAccount = useAppStore((state) => state.saveAccount);
  const [draft, setDraft] = useState<AccountFormState>(props.form);
  const [saving, setSaving] = useState(false);

  const inputClass =
    'w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2 text-sm';

  return (
    <div className="mx-auto w-full max-w-xl space-y-4 p-6">
      <button
        type="button"
        onClick={props.onCancel}
        className="flex items-center gap-1 text-sm text-[var(--color-muted)]"
      >
        <ArrowLeft aria-hidden="true" size={16} />
        {t('cancel')}
      </button>
      <div className="rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
        <h2 className="text-xl font-semibold">
          {draft.id ? t('editAccount') : t('addAccountTitle')}
        </h2>
        <form
          className="mt-4 space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (!draft.name.trim() || saving) {
              return;
            }
            setSaving(true);
            void saveAccount({
              id: draft.id,
              name: draft.name.trim(),
              role: draft.role.trim(),
              icon: draft.icon,
              color: draft.color,
              groupName: draft.groupName.trim() || null,
            }).then((savedId) => {
              setSaving(false);
              if (savedId) {
                props.onSaved(savedId, !draft.id);
              }
            });
          }}
        >
          <label className="block text-sm">
            {t('name')}
            <input
              autoFocus
              required
              maxLength={80}
              value={draft.name}
              onChange={(event) => setDraft({ ...draft, name: event.target.value })}
              className={inputClass}
            />
          </label>
          <label className="block text-sm">
            {t('role')}
            <input
              maxLength={80}
              value={draft.role}
              onChange={(event) => setDraft({ ...draft, role: event.target.value })}
              className={inputClass}
            />
          </label>
          <label className="block text-sm">
            {t('group')}
            <input
              maxLength={60}
              placeholder={t('groupPlaceholder')}
              value={draft.groupName}
              onChange={(event) => setDraft({ ...draft, groupName: event.target.value })}
              className={inputClass}
            />
          </label>
          <fieldset>
            <legend className="text-sm">{t('icon')}</legend>
            <div className="mt-1 flex flex-wrap gap-1">
              {ACCOUNT_ICON_NAMES.map((icon) => (
                <button
                  key={icon}
                  type="button"
                  aria-label={icon}
                  aria-pressed={draft.icon === icon}
                  onClick={() => setDraft({ ...draft, icon })}
                  className={`rounded-lg p-0.5 ${draft.icon === icon ? 'ring-2 ring-[var(--color-accent)]' : ''}`}
                >
                  <AccountIcon icon={icon} color={draft.color} size={16} />
                </button>
              ))}
            </div>
          </fieldset>
          <label className="flex items-center justify-between text-sm">
            {t('color')}
            <input
              type="color"
              value={draft.color}
              onChange={(event) => setDraft({ ...draft, color: event.target.value })}
            />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={props.onCancel}
              className="rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm"
            >
              {t('cancel')}
            </button>
            <button
              type="submit"
              disabled={saving || !draft.name.trim()}
              className="rounded-lg bg-[var(--color-accent)] px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
            >
              {t('save')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import * as Dialog from '@radix-ui/react-dialog';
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

export function AccountFormDialog(props: {
  form: AccountFormState | null;
  snapshot: string | null;
  onClose: () => void;
}): React.JSX.Element {
  const { t } = useTranslation();
  const saveAccount = useAppStore((state) => state.saveAccount);
  const [draft, setDraft] = useState<AccountFormState>(emptyAccountForm());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (props.form) {
      setDraft(props.form);
    }
  }, [props.form]);

  const inputClass =
    'w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2 text-sm';

  return (
    <Dialog.Root
      open={props.form !== null}
      onOpenChange={(open) => {
        if (!open) {
          props.onClose();
        }
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/40">
          {props.snapshot ? (
            <img
              src={props.snapshot}
              alt=""
              className="absolute inset-0 h-full w-full object-cover opacity-60"
            />
          ) : null}
        </Dialog.Overlay>
        <Dialog.Content className="fixed left-1/2 top-1/2 w-[min(92vw,28rem)] -translate-x-1/2 -translate-y-1/2 rounded-[var(--radius-card)] bg-[var(--color-surface)] p-6 shadow-xl">
          <Dialog.Title className="text-lg font-semibold">
            {draft.id ? t('editAccount') : t('addAccountTitle')}
          </Dialog.Title>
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
              }).then((saved) => {
                setSaving(false);
                if (saved) {
                  props.onClose();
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
              <Dialog.Close asChild>
                <button
                  type="button"
                  className="rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm"
                >
                  {t('cancel')}
                </button>
              </Dialog.Close>
              <button
                type="submit"
                disabled={saving || !draft.name.trim()}
                className="rounded-lg bg-[var(--color-accent)] px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
              >
                {t('save')}
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

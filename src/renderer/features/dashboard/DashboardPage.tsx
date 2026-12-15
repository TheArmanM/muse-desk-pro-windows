import { useTranslation } from 'react-i18next';
import { AccountIcon } from '@renderer/components/AccountIcon';
import { UsageBar } from '@renderer/components/UsageBar';
import { useAppStore } from '@renderer/app/store';

export function DashboardPage(props: {
  onOpenAccount: (accountId: string) => void;
}): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const accounts = useAppStore((state) => state.accounts);
  const settings = useAppStore((state) => state.settings);
  const viewStates = useAppStore((state) => state.viewStates);
  const monitors = useAppStore((state) => state.monitors);

  const loggedIn = accounts.filter(
    (account) => monitors[account.id]?.loginState === 'logged-in',
  ).length;
  const lastUsed = [...accounts]
    .filter((account) => account.lastSelectedAt !== null)
    .sort((a, b) => (b.lastSelectedAt ?? '').localeCompare(a.lastSelectedAt ?? ''))[0];
  const dateFormat = new Intl.DateTimeFormat(i18n.language, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 p-6">
      <div className="rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
        <h2 className="text-2xl font-semibold">
          {t('greeting', { name: settings?.displayName ?? '' })}
        </h2>
        <p className="mt-1 text-sm text-[var(--color-muted)]">
          {new Intl.DateTimeFormat(i18n.language, { dateStyle: 'full' }).format(new Date())}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <SummaryCard label={t('totalAccounts')} value={String(accounts.length)} />
        <SummaryCard label={t('loggedInAccounts')} value={String(loggedIn)} />
        <SummaryCard
          label={t('lastUsed')}
          value={
            lastUsed
              ? `${lastUsed.name} · ${dateFormat.format(new Date(lastUsed.lastSelectedAt!))}`
              : t('never')
          }
        />
      </div>

      {accounts.length === 0 ? (
        <p className="rounded-[var(--radius-card)] border border-dashed border-[var(--color-border)] p-8 text-center text-[var(--color-muted)]">
          {t('noAccounts')}
        </p>
      ) : (
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {accounts.map((account) => {
            const monitor = monitors[account.id];
            const viewState = viewStates[account.id];
            const loginLabel =
              monitor?.loginState === 'logged-in'
                ? t('loggedIn')
                : monitor?.loginState === 'logged-out'
                  ? t('loggedOut')
                  : t('loginUnknown');
            return (
              <li
                key={account.id}
                className="space-y-3 rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4"
              >
                <div className="flex items-center gap-3">
                  <AccountIcon icon={account.icon} color={account.color} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{account.name}</p>
                    <p className="truncate text-sm text-[var(--color-muted)]">
                      {[account.role, account.groupName].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => props.onOpenAccount(account.id)}
                    className="rounded-lg bg-[var(--color-accent)] px-3 py-1.5 text-sm font-medium text-white"
                  >
                    {monitor?.loginState === 'logged-in' ? t('open') : t('login')}
                  </button>
                </div>
                <p className="text-sm text-[var(--color-muted)]">
                  {loginLabel} · {t(`status.${viewState?.status ?? 'not-created'}`)}
                </p>
                <UsageBar monitor={monitor} />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function SummaryCard(props: { label: string; value: string }): React.JSX.Element {
  return (
    <div className="rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4">
      <p className="text-sm text-[var(--color-muted)]">{props.label}</p>
      <p className="mt-1 truncate text-xl font-semibold">{props.value}</p>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshCw, ShieldCheck, ShieldOff, Wifi, WifiOff } from 'lucide-react';
import type { UsageHistoryPoint } from '@shared/schemas';
import { AccountIcon } from '@renderer/components/AccountIcon';
import { UsageBar } from '@renderer/components/UsageBar';
import { useAppStore } from '@renderer/app/store';

export function MonitorPage(): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const accounts = useAppStore((state) => state.accounts);
  const monitors = useAppStore((state) => state.monitors);
  const viewStates = useAppStore((state) => state.viewStates);
  const network = useAppStore((state) => state.network);
  const refreshNetwork = useAppStore((state) => state.refreshNetwork);
  const refreshMonitors = useAppStore((state) => state.refreshMonitors);
  const [history, setHistory] = useState<Record<string, UsageHistoryPoint[]>>({});
  const [checkingNetwork, setCheckingNetwork] = useState(false);

  useEffect(() => {
    void refreshMonitors();
    void refreshNetwork();
  }, [refreshMonitors, refreshNetwork]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const entries: Record<string, UsageHistoryPoint[]> = {};
      for (const account of accounts) {
        const result = await window.museDeck.getUsageHistory(account.id, 30);
        entries[account.id] = result.ok ? result.data : [];
      }
      if (!cancelled) {
        setHistory(entries);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [accounts]);

  const numberFormat = new Intl.NumberFormat(i18n.language, {
    maximumFractionDigits: 0,
  });

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 p-6">
      <h2 className="text-2xl font-semibold">{t('monitor')}</h2>

      <section
        aria-label={t('network')}
        className="space-y-3 rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4"
      >
        <div className="flex items-center gap-2">
          {network?.online ? (
            <Wifi aria-hidden="true" size={18} />
          ) : (
            <WifiOff aria-hidden="true" size={18} />
          )}
          <h3 className="flex-1 font-medium">{t('network')}</h3>
          <button
            type="button"
            disabled={checkingNetwork}
            onClick={() => {
              setCheckingNetwork(true);
              void refreshNetwork().finally(() => setCheckingNetwork(false));
            }}
            className="flex items-center gap-1 rounded-lg border border-[var(--color-border)] px-3 py-1.5 text-sm disabled:opacity-50"
          >
            <RefreshCw aria-hidden="true" size={14} />
            {checkingNetwork ? t('checking') : t('refresh')}
          </button>
        </div>
        {network ? (
          <dl className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-[var(--color-muted)]">{t('network')}</dt>
              <dd>{network.online ? t('online') : t('offlineLabel')}</dd>
            </div>
            <div>
              <dt className="text-[var(--color-muted)]">VPN</dt>
              <dd className="flex items-center gap-1">
                {network.vpnDetected ? (
                  <ShieldCheck aria-hidden="true" size={14} />
                ) : (
                  <ShieldOff aria-hidden="true" size={14} />
                )}
                {network.vpnDetected ? t('vpnDetected') : t('vpnNotDetected')}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--color-muted)]">{t('ping')}</dt>
              <dd>
                {network.pingMs === null
                  ? t('usageUnknown')
                  : `${numberFormat.format(network.pingMs)} ms`}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--color-muted)]">{t('publicIp')}</dt>
              <dd>{network.publicIpMasked ?? t('usageUnknown')}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-[var(--color-muted)]">{t('interfaces')}</dt>
              <dd>
                {network.interfaces.length === 0
                  ? t('usageUnknown')
                  : network.interfaces
                      .map(
                        (item) => `${item.name} (${item.address}${item.isVpnLike ? ', VPN' : ''})`,
                      )
                      .join(' · ')}
              </dd>
            </div>
          </dl>
        ) : (
          <p className="text-sm text-[var(--color-muted)]">{t('checking')}</p>
        )}
      </section>

      {accounts.length === 0 ? (
        <p className="rounded-[var(--radius-card)] border border-dashed border-[var(--color-border)] p-8 text-center text-[var(--color-muted)]">
          {t('noAccounts')}
        </p>
      ) : (
        <ul className="space-y-4">
          {accounts.map((account) => {
            const points = history[account.id] ?? [];
            return (
              <li
                key={account.id}
                className="space-y-3 rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4"
              >
                <div className="flex items-center gap-3">
                  <AccountIcon icon={account.icon} color={account.color} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{account.name}</p>
                    <p className="text-sm text-[var(--color-muted)]">
                      {t(`status.${viewStates[account.id]?.status ?? 'not-created'}`)}
                    </p>
                  </div>
                </div>
                <UsageBar monitor={monitors[account.id]} />
                <div>
                  <p className="mb-1 text-sm text-[var(--color-muted)]">{t('history30')}</p>
                  {points.length === 0 ? (
                    <p className="text-sm text-[var(--color-muted)]">{t('noHistory')}</p>
                  ) : (
                    <svg
                      role="img"
                      aria-label={t('history30')}
                      viewBox={`0 0 ${Math.max(points.length * 14, 14)} 64`}
                      className="h-16 w-full"
                      preserveAspectRatio="none"
                    >
                      {points.map((point, index) => {
                        const value = point.maxPercent ?? point.averagePercent ?? 0;
                        const height = Math.max(2, (value / 100) * 60);
                        return (
                          <rect
                            key={point.day}
                            x={index * 14 + 2}
                            y={64 - height}
                            width={10}
                            height={height}
                            rx={2}
                            fill="var(--color-accent)"
                          >
                            <title>{`${point.day}: ${numberFormat.format(value)}%`}</title>
                          </rect>
                        );
                      })}
                    </svg>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

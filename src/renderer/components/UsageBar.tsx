import { useTranslation } from 'react-i18next';
import type { AccountMonitor } from '@shared/schemas';

export function UsageBar(props: { monitor: AccountMonitor | undefined }): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const percent = props.monitor?.usagePercent ?? null;
  const source = props.monitor?.usageSource ?? null;
  const formatted =
    percent === null
      ? t('usageUnknown')
      : new Intl.NumberFormat(i18n.language, {
          style: 'percent',
          maximumFractionDigits: 0,
        }).format(percent / 100);
  return (
    <div>
      <div className="flex items-baseline justify-between text-sm">
        <span className="text-[var(--color-muted)]">{t('usage')}</span>
        <span>
          {formatted}
          {source ? (
            <span className="ml-2 text-xs text-[var(--color-muted)]">
              ({source === 'read' ? t('usageRead') : t('usageEstimate')})
            </span>
          ) : null}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={t('usage')}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent ?? undefined}
        className="mt-1 h-2 overflow-hidden rounded-full bg-[var(--color-border)]"
      >
        <div
          className="h-full rounded-full bg-[var(--color-accent)] transition-[width]"
          style={{ width: `${percent ?? 0}%` }}
        />
      </div>
    </div>
  );
}

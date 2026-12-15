import { useTranslation } from 'react-i18next';
import { Layers } from 'lucide-react';
import { useAppStore } from '@renderer/app/store';

export function AboutPage(): React.JSX.Element {
  const { t } = useTranslation();
  const appVersion = useAppStore((state) => state.appVersion);
  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 p-6">
      <div className="flex items-center gap-3">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--color-accent)] text-white">
          <Layers aria-hidden="true" size={24} />
        </span>
        <div>
          <h2 className="text-2xl font-semibold">{t('appName')}</h2>
          <p className="text-sm text-[var(--color-muted)]">
            {t('version', { version: appVersion })}
          </p>
        </div>
      </div>
      <p>{t('aboutText')}</p>
      <p className="text-[var(--color-muted)]">{t('privacySummary')}</p>
    </div>
  );
}

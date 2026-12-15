import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { MetadataTransferResult, Settings } from '@shared/schemas';
import { useAppStore } from '@renderer/app/store';

export function SettingsPage(): React.JSX.Element {
  const { t } = useTranslation();
  const settings = useAppStore((state) => state.settings);
  const update = useAppStore((state) => state.update);
  const updateSettings = useAppStore((state) => state.updateSettings);
  const refreshUpdate = useAppStore((state) => state.refreshUpdate);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void refreshUpdate();
  }, [refreshUpdate]);

  if (!settings) {
    return <p className="p-6 text-[var(--color-muted)]">{t('loading')}</p>;
  }

  const patch = (value: Partial<Settings>): void => {
    void updateSettings(value);
  };

  const runTransfer = async (
    action: () => Promise<{ ok: boolean; data?: MetadataTransferResult }>,
  ): Promise<void> => {
    setBusy(true);
    try {
      const result = await action();
      if (result.ok && result.data) {
        setMessage(
          result.data.cancelled
            ? t('transferCancelled')
            : (result.data.message ?? t('transferDone', { count: result.data.accountsAffected })),
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const selectClass =
    'rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2 text-sm';
  const buttonClass =
    'rounded-lg border border-[var(--color-border)] px-3 py-2 text-sm disabled:opacity-50';

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 p-6">
      <h2 className="text-2xl font-semibold">{t('settings')}</h2>

      <section className="space-y-4 rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4">
        <Row label={t('name')}>
          <input
            value={settings.displayName ?? ''}
            onChange={(event) => patch({ displayName: event.target.value.trim() || null })}
            className={selectClass}
          />
        </Row>
        <Row label={t('theme')}>
          <select
            value={settings.theme}
            onChange={(event) => patch({ theme: event.target.value as Settings['theme'] })}
            className={selectClass}
          >
            <option value="system">{t('themeSystem')}</option>
            <option value="light">{t('themeLight')}</option>
            <option value="dark">{t('themeDark')}</option>
          </select>
        </Row>
        <Row label={t('accent')}>
          <input
            type="color"
            value={settings.accentColor}
            onChange={(event) => patch({ accentColor: event.target.value })}
            aria-label={t('accent')}
          />
        </Row>
        <Row label={t('language')}>
          <select
            value={settings.language}
            onChange={(event) => patch({ language: event.target.value as Settings['language'] })}
            className={selectClass}
          >
            <option value="id">Bahasa Indonesia</option>
            <option value="en">English</option>
          </select>
        </Row>
        <Row label={t('hibernateAfter')}>
          <select
            value={
              settings.hibernateAfterMinutes === null
                ? 'never'
                : String(settings.hibernateAfterMinutes)
            }
            onChange={(event) =>
              patch({
                hibernateAfterMinutes:
                  event.target.value === 'never' ? null : Number(event.target.value),
              })
            }
            className={selectClass}
          >
            {[5, 15, 30, 60, 120].map((minutes) => (
              <option key={minutes} value={minutes}>
                {minutes}
              </option>
            ))}
            <option value="never">{t('hibernateNever')}</option>
          </select>
        </Row>
        <Row label={t('switchModifier')}>
          <select
            value={settings.switchAccountModifier}
            onChange={(event) =>
              patch({
                switchAccountModifier: event.target.value as Settings['switchAccountModifier'],
              })
            }
            className={selectClass}
          >
            <option value="ctrl">Ctrl+1…9</option>
            <option value="alt">Alt+1…9</option>
          </select>
        </Row>
        <Row label={t('paletteShortcut')}>
          <select
            value={settings.commandPaletteShortcut}
            onChange={(event) =>
              patch({
                commandPaletteShortcut: event.target.value as Settings['commandPaletteShortcut'],
              })
            }
            className={selectClass}
          >
            <option value="ctrl+k">Ctrl+K</option>
            <option value="ctrl+p">Ctrl+P</option>
          </select>
        </Row>
        <Toggle
          label={t('minimizeToTray')}
          checked={settings.minimizeToTray}
          onChange={(checked) => patch({ minimizeToTray: checked })}
        />
        <Toggle
          label={t('startWithWindows')}
          checked={settings.startWithWindows}
          onChange={(checked) => patch({ startWithWindows: checked })}
        />
        <Toggle
          label={t('notifyOnFinish')}
          checked={settings.notifyOnFinish}
          onChange={(checked) => patch({ notifyOnFinish: checked })}
        />
        <Toggle
          label={t('publicIpLookup')}
          checked={settings.publicIpLookupEnabled}
          onChange={(checked) => patch({ publicIpLookupEnabled: checked })}
        />
      </section>

      <section
        aria-label={t('updates')}
        className="space-y-3 rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4"
      >
        <h3 className="font-medium">{t('updates')}</h3>
        <Row label={t('updateChannel')}>
          <select
            value={settings.updateChannel}
            onChange={(event) =>
              patch({ updateChannel: event.target.value as Settings['updateChannel'] })
            }
            className={selectClass}
          >
            <option value="stable">{t('stable')}</option>
            <option value="beta">{t('beta')}</option>
          </select>
        </Row>
        {update ? (
          <div className="space-y-2 text-sm">
            <p>{t('currentVersion', { version: update.currentVersion })}</p>
            {update.status === 'disabled' ? <p>{t('updateDisabled')}</p> : null}
            {update.status === 'not-available' ? <p>{t('updateNotAvailable')}</p> : null}
            {update.status === 'available' && update.availableVersion ? (
              <p>{t('updateAvailable', { version: update.availableVersion })}</p>
            ) : null}
            {update.status === 'downloading' ? (
              <p>
                {t('checking')} {Math.round(update.progressPercent ?? 0)}%
              </p>
            ) : null}
            {update.status === 'downloaded' ? <p>{t('updateDownloaded')}</p> : null}
            {update.status === 'error' ? (
              <p role="alert">{t('updateError', { message: update.errorMessage ?? '' })}</p>
            ) : null}
            {update.releaseNotes ? (
              <div>
                <p className="font-medium">{t('releaseNotes')}</p>
                <p className="whitespace-pre-wrap text-[var(--color-muted)]">
                  {update.releaseNotes}
                </p>
              </div>
            ) : null}
          </div>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={buttonClass}
            disabled={busy || update?.status === 'checking'}
            onClick={() => {
              setBusy(true);
              void window.museDeck.checkForUpdates().finally(() => setBusy(false));
            }}
          >
            {t('checkUpdates')}
          </button>
          <button
            type="button"
            className={buttonClass}
            disabled={update?.status !== 'available'}
            onClick={() => void window.museDeck.downloadUpdate()}
          >
            {t('downloadUpdate')}
          </button>
          <button
            type="button"
            className={buttonClass}
            disabled={update?.status !== 'downloaded'}
            onClick={() => void window.museDeck.installUpdate()}
          >
            {t('installUpdate')}
          </button>
        </div>
      </section>

      <section className="space-y-3 rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={buttonClass}
            disabled={busy}
            onClick={() => void runTransfer(() => window.museDeck.exportMetadata())}
          >
            {t('exportMetadata')}
          </button>
          <button
            type="button"
            className={buttonClass}
            disabled={busy}
            onClick={() => void runTransfer(() => window.museDeck.importMetadata())}
          >
            {t('importMetadata')}
          </button>
          <button
            type="button"
            className={buttonClass}
            disabled={busy}
            onClick={() => void runTransfer(() => window.museDeck.importLegacyAccounts())}
          >
            {t('importLegacy')}
          </button>
          <button
            type="button"
            className={buttonClass}
            onClick={() => void window.museDeck.openLogsFolder()}
          >
            {t('openLogs')}
          </button>
          <button
            type="button"
            className={buttonClass}
            disabled={busy}
            onClick={() => void runTransfer(() => window.museDeck.exportDiagnostics())}
          >
            {t('exportDiagnostics')}
          </button>
        </div>
        {message ? (
          <p role="status" className="text-sm text-[var(--color-muted)]">
            {message}
          </p>
        ) : null}
      </section>
    </div>
  );
}

function Row(props: { label: string; children: React.ReactNode }): React.JSX.Element {
  return (
    <label className="flex items-center justify-between gap-4 text-sm">
      <span>{props.label}</span>
      {props.children}
    </label>
  );
}

function Toggle(props: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}): React.JSX.Element {
  return (
    <label className="flex items-center justify-between gap-4 text-sm">
      <span>{props.label}</span>
      <input
        type="checkbox"
        checked={props.checked}
        onChange={(event) => props.onChange(event.target.checked)}
        className="h-5 w-5 accent-[var(--color-accent)]"
      />
    </label>
  );
}

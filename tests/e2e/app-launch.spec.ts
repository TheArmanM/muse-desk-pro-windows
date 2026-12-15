import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { _electron as electron, expect, test } from '@playwright/test';

/**
 * Smoke test Electron: aplikasi terbuka dan API preload tersedia di renderer.
 * Tes ini menangkap kegagalan preload sandbox (misalnya require paket npm)
 * yang tidak terlihat oleh tes unit. Tidak memanggil Muse asli: tidak ada
 * akun yang dipilih, jadi tidak ada view yang memuat jaringan.
 */
test('aplikasi terbuka dan window.museDeck terdefinisi', async () => {
  const userDataHome = mkdtempSync(join(tmpdir(), 'muse-deck-e2e-'));
  // Server fixture lokal menggantikan Muse asli lewat MUSE_DECK_HOME_URL.
  const fixture = createServer((_request, response) => {
    response.writeHead(200, { 'Content-Type': 'text/html' });
    response.end('<title>Fixture</title><p>halo</p>');
  });
  await new Promise<void>((resolve) => fixture.listen(0, '127.0.0.1', resolve));
  const address = fixture.address();
  const fixtureUrl =
    typeof address === 'object' && address !== null
      ? `http://127.0.0.1:${address.port}/`
      : 'http://127.0.0.1/';
  const electronApp = await electron.launch({
    args: ['.'],
    env: {
      ...process.env,
      APPDATA: userDataHome,
      HOME: userDataHome,
      XDG_CONFIG_HOME: join(userDataHome, '.config'),
      MUSE_DECK_HOME_URL: fixtureUrl,
    },
  });

  try {
    const page = await electronApp.firstWindow();
    await page.waitForLoadState('domcontentloaded');

    await page.waitForFunction(() => typeof window.museDeck === 'object');

    const bootstrapOk = await page.evaluate(async () => {
      const result = await window.museDeck.getBootstrap();
      return result.ok;
    });
    expect(bootstrapOk).toBe(true);
    await expect(page).toHaveTitle(/Muse Deck Pro/);

    // View akun dibuat malas dan memuat fixture sampai status idle.
    const viewStatus = await page.evaluate(async () => {
      const created = await window.museDeck.createAccount({
        name: 'Fixture',
        role: '',
        icon: 'bot',
        color: '#7c5cff',
        groupName: null,
      });
      if (!created.ok) {
        return 'create-failed';
      }
      await window.museDeck.setViewBounds({ x: 264, y: 49, width: 800, height: 600 });
      await window.museDeck.selectView(created.data.id);
      for (let attempt = 0; attempt < 50; attempt += 1) {
        const bootstrap = await window.museDeck.getBootstrap();
        const state = bootstrap.ok
          ? bootstrap.data.viewStates.find((candidate) => candidate.accountId === created.data.id)
          : undefined;
        if (state && state.status !== 'loading') {
          return state.status;
        }
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
      return 'timeout';
    });
    expect(viewStatus).toBe('idle');
  } finally {
    await electronApp.close();
    fixture.close();
    rmSync(userDataHome, { recursive: true, force: true });
  }
});

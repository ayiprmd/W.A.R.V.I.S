// @ts-check
import { test, expect } from '@playwright/test';

const BASE_URL = process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:5173';

const SECTIONS = [
  { id: 'home', route: '/', steps: 6 },
  { id: 'products', route: '/produk', steps: 5 },
  { id: 'transactions', route: '/transaksi', steps: 5 },
  { id: 'restock', route: '/restock', steps: 5 },
  { id: 'reports', route: '/laporan', steps: 4 },
  { id: 'agent-history', route: '/riwayat-agen', steps: 4 },
  { id: 'settings', route: '/pengaturan', steps: 4 },
];

const VIEWPORTS = [
  { name: 'mobile-320', width: 320, height: 640 },
  { name: 'mobile-360', width: 360, height: 800 },
  { name: 'mobile-390', width: 390, height: 844 },
  { name: 'sm-640', width: 640, height: 800 },
  { name: 'tablet-768', width: 768, height: 1024 },
  { name: 'desktop-1280', width: 1280, height: 800 },
  { name: 'landscape-667x375', width: 667, height: 375 },
];

async function loginDemo(page) {
  await page.goto(`${BASE_URL}/login`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /Mode Demo/i }).click();
  await page.waitForURL((url) => url.pathname === '/', { timeout: 15000 });
  await page.locator('[data-tour="global-tutorial-desktop"]').waitFor({
    state: 'visible',
    timeout: 15000,
  });
}

async function assertCardGeometry(page, contextLabel) {
  const result = await page.evaluate(() => {
    const card = document.querySelector('[data-tutorial-overlay="true"] [role="dialog"]');
    const inner = card?.querySelector('[data-tutorial-card-inner="true"]');
    if (!card || !inner) {
      return { ok: false, reason: 'Tutorial card or inner container not found' };
    }

    const cardRect = card.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const problems = [];

    if (inner.scrollWidth > inner.clientWidth + 1) {
      problems.push(`inner horizontal overflow (${inner.scrollWidth} > ${inner.clientWidth})`);
    }
    if (cardRect.left < 0 || cardRect.right > vw || cardRect.top < 0 || cardRect.bottom > vh) {
      problems.push(
        `card outside viewport (${Math.round(cardRect.left)},${Math.round(cardRect.top)}..${Math.round(cardRect.right)},${Math.round(cardRect.bottom)} vs ${vw}x${vh})`,
      );
    }

    const buttons = Array.from(inner.querySelectorAll('button')).filter((btn) => {
      const r = btn.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });

    for (const btn of buttons) {
      const r = btn.getBoundingClientRect();
      const label = btn.textContent?.trim() || btn.getAttribute('aria-label') || 'button';
      if (
        r.right > cardRect.right - 0.5 ||
        r.left < cardRect.left + 0.5 ||
        r.bottom > cardRect.bottom + 0.5 ||
        r.top < cardRect.top - 0.5
      ) {
        problems.push(
          `button "${label}" overflows card (right delta: ${(r.right - cardRect.right).toFixed(1)}px)`,
        );
      }
      if (btn.scrollWidth > btn.clientWidth + 2) {
        problems.push(`button "${label}" clips its own label (${btn.scrollWidth} > ${btn.clientWidth})`);
      }
      const span = btn.querySelector('span');
      if (span && span.scrollWidth > span.clientWidth + 1) {
        problems.push(`button "${label}" text truncated (${span.scrollWidth} > ${span.clientWidth})`);
      }
    }

    for (let i = 0; i < buttons.length; i++) {
      const a = buttons[i].getBoundingClientRect();
      for (let j = i + 1; j < buttons.length; j++) {
        const b = buttons[j].getBoundingClientRect();
        const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (overlapX > 1 && overlapY > 1) {
          problems.push(`buttons overlap horizontally by ${overlapX.toFixed(1)}px`);
        }
      }
    }

    return { ok: problems.length === 0, problems };
  });

  expect(result.ok, `${contextLabel}: ${result.problems?.join('; ') || result.reason}`).toBe(true);
}

test.describe('Tutorial Overlay Scaling & Layout', () => {
  test.setTimeout(180000);

  test('all 7 tutorial sections render without overflow across mobile, tablet, desktop, and landscape', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await loginDemo(page);

    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      for (const section of SECTIONS) {
        await page.goto(`${BASE_URL}${section.route}`, { waitUntil: 'domcontentloaded' });
        const helpBtn =
          vp.width < 768
            ? page.locator('[data-tour="global-tutorial-mobile"]')
            : page.locator('[data-tour="global-tutorial-desktop"]');
        await helpBtn.waitFor({ state: 'visible', timeout: 10000 });
        await helpBtn.click();

        const dialog = page.locator('[data-tutorial-overlay="true"] [role="dialog"]');
        await dialog.waitFor({ state: 'visible', timeout: 5000 });

        for (let stepIdx = 0; stepIdx < section.steps; stepIdx++) {
          await page.waitForTimeout(120);
          await assertCardGeometry(page, `${vp.name} / ${section.id} step ${stepIdx + 1}`);

          if (stepIdx < section.steps - 1) {
            await dialog.getByRole('button', { name: 'Lanjut' }).click();
          } else {
            await dialog.getByRole('button', { name: 'Lewati tutorial' }).click();
          }
        }
      }
    }
  });

  test('reports final step navigates cleanly to agent-history tutorial', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await loginDemo(page);

    await page.goto(`${BASE_URL}/laporan`, { waitUntil: 'domcontentloaded' });
    await page.locator('[data-tour="global-tutorial-desktop"]').click();

    const dialog = page.locator('[data-tutorial-overlay="true"] [role="dialog"]');
    await dialog.waitFor({ state: 'visible' });

    for (let i = 0; i < 3; i++) {
      await dialog.getByRole('button', { name: 'Lanjut' }).click();
      await page.waitForTimeout(100);
    }

    await assertCardGeometry(page, 'desktop-1280 / reports final step');
    await dialog.getByRole('button', { name: /Ke Riwayat Agen/i }).click();

    await page.waitForURL((url) => url.pathname.startsWith('/riwayat-agen'), { timeout: 8000 });
    await page
      .locator('[data-tutorial-overlay="true"][data-tutorial-section="agent-history"]')
      .waitFor({ state: 'visible', timeout: 8000 });
    await assertCardGeometry(page, 'desktop-1280 / agent-history step 1 after transition');
  });
});

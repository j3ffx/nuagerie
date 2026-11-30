import type { Page } from '@playwright/test';

/**
 * A plain background instead of OpenFreeMap's style, and none of its tiles: the tests neither
 * depend on (nor load from) their servers.
 */
export async function stubMapTiles(page: Page): Promise<void> {
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.request().url().includes('/styles/')
      ? route.fulfill({
          json: {
            version: 8,
            sources: {},
            layers: [
              { id: 'background', type: 'background', paint: { 'background-color': '#ddd' } },
            ],
          },
        })
      : route.abort(),
  );
}

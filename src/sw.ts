/// <reference lib="webworker" />
import { clientsClaim } from 'workbox-core';
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  matchPrecache,
  precacheAndRoute,
  type PrecacheEntry,
} from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { RUNTIME_CACHE } from './data/content/cacheNames.ts';
import { currentDateContext } from './data/dates.ts';
import type { MediaItem } from './data/model.ts';
import { thumbnailKey } from './data/thumbnails/thumbnailStore.ts';
import {
  loadStoredIndex,
  MEMORIES_SYNC_TAG,
  MEMORIES_URL,
  notifyMemories,
  openMemoryState,
  readLanguage,
  readToldOn,
  writeToldOn,
  type NavigateMessage,
} from './data/memoryNotifier.ts';

declare let self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: (string | PrecacheEntry)[];
};

// A new version waits until the app asks for it ("Mettre à jour"), so the page
// is never reloaded by surprise. The first install takes control at once.
self.addEventListener('message', (event) => {
  if ((event.data as { type?: string } | null)?.type === 'SKIP_WAITING') void self.skipWaiting();
});
clientsClaim();

// App shell: everything produced by the build is precached.
cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);

// SPA: every navigation is answered with the cached index.html.
registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html')));

// The model's runtime: only for who turned the search in the photos on, too big to precache, and
// needed for that search offline.
registerRoute(
  ({ url }) => url.origin === self.location.origin && url.pathname.startsWith('/assets/ort-'),
  async ({ request }) => {
    const cache = await caches.open(RUNTIME_CACHE);
    const kept = await cache.match(request);
    if (kept) return kept;
    const response = await fetch(request);
    if (!response.ok) return response;
    // Read whole, not cloned: a clone of a big file waits for its other half, and neither ends.
    const body = await response.blob();
    await cache.put(request, new Response(body, { headers: response.headers }));
    return new Response(body, { headers: response.headers });
  },
);

// Thumbnails are cached by the page itself (src/data/thumbnails/), in Cache Storage:
// the page holds the Graph token, and the cache works in development too.

// Memories of the day (src/data/memoryNotifier.ts): when the browser wakes the app, from the
// index kept on the device, with no network.
interface PeriodicSyncEvent extends ExtendableEvent {
  readonly tag: string;
}

/** A response's image as a data URL: Android draws it with no network. */
async function dataUrl(response: Response): Promise<string> {
  const bytes = new Uint8Array(await response.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return `data:${response.headers.get('Content-Type') ?? 'image/png'};base64,${btoa(binary)}`;
}

/**
 * One of the app's own images, from the precache, as a data URL. Android fetches a notification's
 * images itself, from the network and around this worker: woken in the background (battery
 * saving, no signal), it got neither and drew a bell and the app's letter instead.
 */
async function precachedImage(path: string): Promise<string | undefined> {
  const response = await matchPrecache(path).catch(() => undefined);
  return response ? dataUrl(response) : undefined;
}

/**
 * A photo of the memories for beside the text, from the thumbnails kept on the device (the
 * offline images first, then the thumbnail cache): the first of `covers` found there, in any
 * size. The app icon when none is.
 */
async function coverIcon(covers: readonly MediaItem[]): Promise<string | undefined> {
  const names = await caches.keys();
  const places = [
    ...names
      .filter((name) => name.startsWith('nuagerie-offline-'))
      .map((name) => [name, 'offline'] as const),
    ...names
      .filter((name) => name.startsWith('nuagerie-thumbnails-'))
      .map((name) => [name, 'thumbnails'] as const),
  ];
  const opened = await Promise.all(
    places.map(async ([name, path]) => [await caches.open(name), path] as const),
  );
  for (const cover of covers) {
    for (const size of ['medium', 'large', 'small'] as const) {
      const key = thumbnailKey(cover, size);
      for (const [cache, path] of opened) {
        const hit = await cache.match(`${self.location.origin}/__${path}/${key}`);
        if (hit) return dataUrl(hit);
      }
    }
  }
  return precachedImage('/pwa-192x192.png');
}

/** One connection per wake-up, closed at the end: an open one would block a later upgrade. */
async function tellMemories(): Promise<void> {
  const state = await openMemoryState();
  try {
    await notifyMemories({
      loadIndex: loadStoredIndex,
      now: () => currentDateContext().nowWallClock,
      language: (await readLanguage(state)) ?? undefined,
      readNotifiedOn: () => readToldOn(state),
      writeNotifiedOn: (day) => writeToldOn(state, day),
      show: async (title, body, covers) =>
        self.registration.showNotification(title, {
          body,
          icon: (await coverIcon(covers).catch(() => undefined)) ?? '/pwa-192x192.png',
          // The cloud alone, in white on nothing (scripts/build-badge.mjs): Android draws the
          // status bar icon from its transparency; without it, Chrome shows a bell.
          badge: (await precachedImage('/notification-badge.png')) ?? '/notification-badge.png',
          tag: MEMORIES_SYNC_TAG,
          data: { url: MEMORIES_URL },
        }),
    });
  } finally {
    state.close();
  }
}

self.addEventListener('periodicsync', (event) => {
  const sync = event as PeriodicSyncEvent;
  if (sync.tag !== MEMORIES_SYNC_TAG || Notification.permission !== 'granted') return;
  sync.waitUntil(tellMemories());
});

// A tap on the notification opens the memories: in the app if it is open (its own routing, no
// reload), else in a new window.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data as { url?: string } | null)?.url ?? '/';
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window' });
      const app = windows.find((client) => new URL(client.url).origin === self.location.origin);
      if (app) {
        await app.focus();
        app.postMessage({ type: 'NAVIGATE', url } satisfies NavigateMessage);
      } else {
        await self.clients.openWindow(url);
      }
    })(),
  );
});

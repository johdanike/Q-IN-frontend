const CACHE_NAME = 'qin-v4'
const STATIC_ASSETS = ['/manifest.json', '/favicon.svg', '/icons.svg', '/icons/icon-192.png']
const MAX_ENTRIES = 80

// Every page is the same app shell, so one copy is enough. It also keeps links that
// carry private codes, such as a PIN reset, out of the cache.
const SHELL = '/'

const isHtml = (response) => (response.headers.get('content-type') || '').includes('text/html')

/** The scripts and styles the page itself asks for. */
const filesIn = (html) => [...new Set(html.match(/\/assets\/[\w.-]+\.(?:js|css)/g) || [])]

// Install: save the shell with its files, so the app opens without a connection after one visit
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME)
      const shell = await fetch(SHELL, { cache: 'no-cache' })
      if (!shell.ok) throw new Error(`Could not load the app: ${shell.status}`)
      const files = filesIn(await shell.clone().text())
      await cache.addAll([...STATIC_ASSETS, ...files])
      await cache.put(SHELL, shell)
      await self.skipWaiting()
    })(),
  )
})

// Activate: clean old caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  )
})

/** Saves a file and drops the oldest ones, which belong to earlier versions of the app. */
async function save(request, response) {
  const cache = await caches.open(CACHE_NAME)
  await cache.put(request, response)
  const old = (await cache.keys()).filter((key) => new URL(key.url).pathname.startsWith('/assets/'))
  await Promise.all(old.slice(0, Math.max(0, old.length - MAX_ENTRIES)).map((key) => cache.delete(key)))
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)

  // Leave writes, other sites, live connections and API data to the network.
  // API answers are private to the signed-in user and must never be cached.
  if (
    request.method !== 'GET' ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/ws')
  ) {
    return
  }

  // Pages: network first so a fresh deploy always serves the latest shell
  // (prevents blank screen from a stale cached index.html after deploy).
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok && isHtml(response)) event.waitUntil(save(SHELL, response.clone()))
          return response
        })
        .catch(async () => (await caches.match(SHELL)) || Response.error()),
    )
    return
  }

  // Files: saved copy first. Names under /assets/ change with their content, so those are saved as they are used.
  event.respondWith(
    caches.match(request).then(
      (cached) =>
        cached ||
        fetch(request).then((response) => {
          // A missing file is answered with the app's page, which must not be saved as a script.
          if (response.ok && url.pathname.startsWith('/assets/') && !isHtml(response)) {
            event.waitUntil(save(request, response.clone()))
          }
          return response
        }),
    ),
  )
})

// Handle push notifications (future-ready)
self.addEventListener('push', (event) => {
  if (!event.data) return
  const payload = event.data.json()
  const options = {
    body: payload.body || 'You have a new notification from Q-In.',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag: payload.tag || 'qin-notification',
    data: payload.data || {},
  }
  event.waitUntil(self.registration.showNotification(payload.title || 'Q-In', options))
})

// Handle notification click
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = event.notification.data.url || '/app/dashboard'
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      const running = clients.find((client) => client.url.includes(url) || client.url.includes('/app'))
      if (running) return running.focus()
      return self.clients.openWindow(url)
    }),
  )
})

// '/sw.js'

//(Сервис-воркер — личный прокси-сервер внутри браузера)

// Имена «полок» в хранилище Cache API. Меняем цифру (v5 -> v6), когда хотим принудительно обновить кэш у всех.
const CACHE_CORE = 'bobber-shell-core-v6'; // Полка 1: железный фундамент (каркас, шрифты, скрипты, иконки)
const CACHE_DATA = 'bobber-shell-data-v6'; // Полка 2: динамический контент и страницы, которые юзер открывал

const NET_TIMEOUT_MS = 350; // Сколько миллисекунд ждём ответа от OpenServer, прежде чем решить, что он спит
let serverOfflineUntil = 0; // Метка времени (timestamp): до какой секунды не дёргать сервер, если он только что упал

/**
 * Проверяет, жив ли сейчас сервер/интернет.
 * Зачем: чтобы не тратить 350 мс на каждый из 10 файлов подряд, если сервер уже секунду назад не ответил.
 */
function isServerLikelyOffline() {
    return !self.navigator.onLine || Date.now() < serverOfflineUntil;
}

// Список файлов, которые кладовщик обязан скачать в «закрома» сразу при первой установке сайта
const PRECACHE_URLS = [
    '/',
    '/manifest.webmanifest',
    '/logo.svg',
    '/favicon.ico',
    '/favicon.svg',
    '/apple-touch-icon.png',
    '/icon-192.png',
    '/icon-512.png',
    '/fonts/inter-regular.woff2',
    '/fonts/b-icons.woff2',
    '/lib/bootstrap/bootstrap-icons.css',
    '/lib/bobber/shell/shell.js',
    '/lib/bobber/utils/template.js',
    '/lib/bobber/utils/mediaEvents.js',
    '/lib/bobber/shell/css/base.css',
    '/lib/bobber/shell/css/theme-light.css',
    '/lib/bobber/shell/css/theme-dark.css',
    '/lib/bobber/shell/css/mobile.css',
    '/lib/bobber/shell/css/tablet.css',
    '/lib/bobber/shell/css/desktop.css',
    '/cnt/index/_nav.json',
    '/cnt/index/_.page.json',
    '/cnt/index/_.json',
    '/cnt/index/_.html',
    '/cnt/index/_.css',
    '/cnt/index/_.theme-light.css',
    '/cnt/index/_.theme-dark.css',
    '/cnt/index/_.mobile.css',
    '/cnt/index/_.tablet.css',
    '/cnt/notFound/_.page.json',
    '/cnt/notFound/_.json',
    '/cnt/notFound/_.html',
    '/cnt/notFound/_.css',
    '/cnt/tools/_nav.json',
    '/cnt/tools/_.page.json',
    '/cnt/tools/_.json',
    '/cnt/tools/_.html',
    '/cnt/tools/_.css',
    '/cnt/tools/_item.page.json',
    '/cnt/tools/_item.html'
];


/**
 * Событие INSTALL — срабатывает один раз, когда браузер увидел новый sw.js.
 */
self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_CORE).then(async (cache) => {
            await Promise.allSettled(
                PRECACHE_URLS.map((url) => cache.add(url))
            );
            return self.skipWaiting();
        })
    );
});

/**
 * Событие ACTIVATE — срабатывает сразу после того, как новый воркер захватил власть.
 */
self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) => Promise.all(
            keys
                .filter((key) => key !== CACHE_CORE && key !== CACHE_DATA)
                .map((key) => caches.delete(key))
        )).then(() => self.clients.claim())
    );
});

/**
 * Событие FETCH — главный перехватчик. Через него проходит КАЖДЫЙ GET-запрос со страницы.
 */
self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET') return;

    const url = new URL(req.url);
    if (url.origin !== self.location.origin) return;

    if (req.mode === 'navigate') {
        event.respondWith(handleNavigate(req));
        return;
    }

    if (url.pathname.startsWith('/cnt/')) {
        event.respondWith(staleWhileRevalidate(req));
        return;
    }

    event.respondWith(cacheFirst(req));
});

/**
 * Умный fetch с таймером.
 */
function fetchWithTimeout(req, ms = NET_TIMEOUT_MS) {
    if (isServerLikelyOffline()) {
        return Promise.reject(new Error('offline'));
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), ms);
    return fetch(req, { signal: ctrl.signal })
        .then((res) => {
            serverOfflineUntil = 0;
            return res;
        })
        .catch((err) => {
            serverOfflineUntil = Date.now() + 5000;
            throw err;
        })
        .finally(() => clearTimeout(timer));
}

/**
 * Тактика для открытия HTML-страницы в адресной строке.
 */
async function handleNavigate(req) {
    try {
        const netRes = await fetchWithTimeout(req);
        if (netRes && netRes.ok) {
            const cache = await caches.open(CACHE_DATA);
            cache.put(req, netRes.clone());
        }
        return netRes;
    } catch {
        const shell = await caches.match('/');
        if (!shell) return new Response('Offline', { status: 503 });
        const body = await shell.text();
        return new Response(body, {
            status: 200,
            headers: {
                'Content-Type': 'text/html; charset=utf-8',
                'X-Bobber-Offline': '1'
            }
        });
    }
}

/**
 * Тактика «Сначала закрома» (Cache First) — для скриптов, CSS, шрифтов и иконок.
 */
async function cacheFirst(req) {
    const cached = await caches.match(req);
    if (cached) return cached;
    try {
        const netRes = await fetchWithTimeout(req);
        if (netRes && netRes.ok) {
            const cache = await caches.open(CACHE_DATA);
            cache.put(req, netRes.clone());
        }
        return netRes;
    } catch {
        return new Response('', { status: 404 });
    }
}

/**
 * Тактика «Отдай сразу из закромов, а в фоне обнови» (Stale-While-Revalidate) — для /cnt/*.
 */
async function staleWhileRevalidate(req) {
    const cached = await caches.match(req);

    if (cached && isServerLikelyOffline()) {
        return cached;
    }

    const netPromise = fetchWithTimeout(req).then(async (netRes) => {
        if (netRes && netRes.ok) {
            const cache = await caches.open(CACHE_DATA);
            cache.put(req, netRes.clone());
        }
        return netRes;
    }).catch(() => null);

    if (cached) return cached;
    const netRes = await netPromise;
    return netRes || new Response('', { status: 404 });
}

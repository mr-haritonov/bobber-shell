// '/sw.js'

//(Сервис-воркер — личный прокси-сервер внутри браузера)

// Имена «полок» в хранилище Cache API. Меняем цифру (v3 -> v4), когда хотим принудительно обновить кэш у всех.
const CACHE_CORE = 'bobber-shell-core-v5'; // Полка 1: железный фундамент (каркас, шрифты, скрипты, иконки)
const CACHE_DATA = 'bobber-shell-data-v5'; // Полка 2: динамический контент и страницы, которые юзер открывал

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
    '/cnt/nav.json',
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

    '/cnt/tools/_.page.json',
    '/cnt/tools/_.json',
    '/cnt/tools/_.html',
    '/cnt/tools/_.css',
    '/cnt/tools/_item.page.json',
    '/cnt/tools/_item.html'

];


/**
 * Событие INSTALL — срабатывает один раз, когда браузер увидел новый sw.js.
 * Зачем: открывает полку CACHE_CORE, скачивает туда весь список PRECACHE_URLS
 * и командой skipWaiting() говорит: «Не жди закрытия вкладок, я готов работать прямо сейчас».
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
 * Зачем: удаляет старые полки (например v1, v2), чтобы не забивать диск мусором,
 * и командой clients.claim() берёт под контроль все уже открытые вкладки сайта.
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
 * Зачем: решает, по какой тактике отдать файл:
 * 1) Переход по адресу страницы (navigate) -> handleNavigate
 * 2) Файл контента из /cnt/ -> staleWhileRevalidate
 * 3) Всё остальное (шрифты, CSS, JS, картинки) -> cacheFirst
 */
self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET') return; // POST-запросы (например формы/админка) не кэшируем

    const url = new URL(req.url);
    if (url.origin !== self.location.origin) return; // Чужие домены не трогаем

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
 * Зачем: обычный fetch при выключенном OpenServer висит 4.5 секунды.
 * Здесь мы обрываем ожидание через 350 мс, ставим метку «сервер спит на 5 секунд»
 * и сразу отдаём управление кэшу. Если сервер ответил — сбрасываем метку обратно в 0.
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
 * Тактика для открытия HTML-страницы в адресной строке (F5 или ввод URL руками).
 * Зачем:
 * - Если сервер жив: берём свежий SSR-HTML с PHP и сохраняем копию в закрома.
 * - Если сервер спит: достаём из закромов пустой каркас главной ('/') и отдаём его браузеру,
 *   а дальше shell.js сам посмотрит на URL в адресной строке и нарисует нужный раздел (или 404).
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
 * Зачем: эти файлы меняются редко. Если файл уже есть в кэше — отдаём за 0 мс, даже не глядя в сеть.
 * Если файла ещё нет — качаем из сети и кладём на полку CACHE_DATA.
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
 * Зачем: чтобы тексты, _.json и шаблоны открывались мгновенно (за 1-5 мс),
 * но при включённом сервере тихо подтягивали свежие правки в кэш на следующий раз.
 * Если файла в закромах вообще ещё не было — ждём ответа из сети.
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


/* Описание, Примеры, Examples

	=============================================================================
	BOBBER SHELL SERVICE WORKER (/sw.js)
	Оффлайн-прокси и «закрома» для гибридной работы (PHP SSR + Offline SPA).
	=============================================================================

	Стратегии кэширования:
	1. PRECACHE_URLS -> CACHE_CORE (install):
	   При первой установке предзагружает каркас оболочки (CSS, JS, шрифты, иконки)
	   и базовые разделы (cnt/index/, cnt/notFound/).
	2. Статика (/lib/, /fonts/, иконки) -> cacheFirst:
	   Отдаёт мгновенно (0 мс) из кэша без обращения к сети.
	3. Контент (/cnt/*) -> staleWhileRevalidate + serverOfflineUntil:
	   Мгновенно отдаёт из закромов; при живой сети тихо обновляет кэш в фоне.
	   Если сервер не ответил за NET_TIMEOUT_MS (350 мс), ставит 5-секундную отсечку,
	   чтобы не плодить таймауты и отменённые запросы в Network.
	4. Навигация (mode === 'navigate') -> handleNavigate:
	   При живом сервере возвращает свежий SSR-HTML и сохраняет копию;
	   при недоступном сервере отдаёт каркас '/' с заголовком X-Bobber-Offline: 1,
	   после чего OfflineRouter в shell.js рендерит целевой URL на клиенте.

*/


//### Вся цепочка целиком (за 10 секунд)
//* **Есть OpenServer:** Браузер грузит готовый PHP SSR -> параллельно `sw.js` тихо обновляет «закрома» -> клики по ссылкам внутри сайта работают мгновенно через `OfflineRouter` без перезагрузки страницы.
//* **Нет OpenServer:** `sw.js` за `350 мс` понимает, что сервер спит, ставит себе 5-секундную паузу от лишних запросов и мгновенно отдаёт всё из `Cache API`, а `OfflineRouter` собирает нужную страницу (или `404`) прямо в браузере.


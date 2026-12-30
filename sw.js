// '/sw.js'

//( Сервис-воркер — личный прокси-сервер внутри браузера )

// Имена «полок» в хранилище Cache API. Меняем цифру (v10 -> v11), когда хотим принудительно обновить кэш у всех.
const CACHE_CORE = 'bobber-shell-core-v11'; // Полка 1: железный фундамент (каркас, шрифты, скрипты, иконки, главная, 404)
const CACHE_DATA = 'bobber-shell-data-v11'; // Полка 2: декларативный кэш разделов/карточек и посещённые страницы

const BASE_PATH = new URL( './', self.registration.scope ).pathname;

//const NET_TIMEOUT_MS = 350; // Сколько миллисекунд ждём ответа от OpenServer, прежде чем решить, что он спит
const NET_TIMEOUT_MS = 2500; // Сколько миллисекунд ждём ответа от OpenServer, прежде чем решить, что он спит
let serverOfflineUntil = 0; // Метка времени (timestamp): до какой секунды не дёргать сервер, если он только что упал

function withBase( path ){

	if( typeof path !== 'string' || path === '' ) return BASE_PATH;

	if( path.startsWith( BASE_PATH ) ) return path;

	return BASE_PATH + path.replace( /^\/+/, '' );

}

function stripBase( pathname ){

	if( pathname.startsWith( BASE_PATH ) ){

		return '/' + pathname.slice( BASE_PATH.length );

	}

	return pathname;

}

/**
 * Проверяет, жив ли сейчас сервер/интернет.
 * Зачем: чтобы не тратить 350 мс на каждый из 10 файлов подряд, если сервер уже секунду назад не ответил.
 */
function isServerLikelyOffline() {

	return !self.navigator.onLine || Date.now() < serverOfflineUntil;

}

// Список файлов, которые кладовщик обязан скачать в «закрома» сразу при первой установке сайта.
// Сюда входит ТОЛЬКО ядро оболочки, главная страница и 404.
// Контент и ассеты разделов/инструментов (например, /cnt/tools/...) кэшируются декларативно через поле "cache" в *.page.json / _.json.
let PRECACHE_REL_URLS = [

	'/',

	'404.html',

	'manifest.webmanifest',

	'logo.svg',
	'favicon.ico',
	'favicon.svg',
	'apple-touch-icon.png',
	'icon-192.png',
	'icon-512.png',

	'fonts/inter-regular.woff2',
	'fonts/b-icons.woff2',

	'lib/bobber/icons.css',
	'lib/bobber/bobber.js',

	'lib/bobber/shell/shell.js',
	'lib/bobber/shell/theme.js',
	'lib/bobber/shell/router.js',

	'lib/bobber/utils/template.js',
	'lib/bobber/utils/mediaEvents.js',
	'lib/bobber/shell/css/base.css',
	'lib/bobber/shell/css/theme-light.css',
	'lib/bobber/shell/css/theme-dark.css',
	'lib/bobber/shell/css/mobile.css',
	'lib/bobber/shell/css/tablet.css',
	'lib/bobber/shell/css/desktop.css',

	'stc/layout/header/default.html',
	'stc/layout/header/service.html',
	'stc/layout/footer/default.html',
	'stc/layout/root/default.html',
	'stc/layout/root/service.html',

	'cnt/index/_nav.json',
	'cnt/index/_.page',
	'cnt/index/_.json',
	'cnt/index/_.html',
	'cnt/index/_.css',
	'cnt/index/_.theme-light.css',
	'cnt/index/_.theme-dark.css',
	'cnt/index/_.mobile.css',
	'cnt/index/_.tablet.css',

	'cnt/notFound/_.page',
	'cnt/notFound/_.json',
	'cnt/notFound/_.html',
	'cnt/notFound/_.css'

];


/**
 * Событие INSTALL — срабатывает один раз, когда браузер увидел новый sw.js.
 */
self.addEventListener( 'install', ( event ) => {

	event.waitUntil(

		caches.open( CACHE_CORE ).then( async ( cache ) => {

			await Promise.allSettled(

				PRECACHE_REL_URLS.map( ( url ) => cache.add( withBase( url ) ) )

			);

			return self.skipWaiting();

		} )

	);

} );


/**
 * Событие ACTIVATE — срабатывает сразу после того, как новый воркер захватил власть.
 */
self.addEventListener( 'activate', (event) => {

	event.waitUntil(

		caches.keys().then((keys) => Promise.all(

			keys
                .filter((key) => key !== CACHE_CORE && key !== CACHE_DATA)
                .map((key) => caches.delete(key))

        )).then(() => self.clients.claim())

    );

});

/**
 * Событие MESSAGE — приём команд от клиентской оболочки (BobberShell / OfflineRouter).
 * Зачем: когда пользователь открывает раздел или карточку/инструмент, страница передаёт сюда
 * декларативный список файлов (из поля "cache" в *.page.json или "_cache" в _.json),
 * чтобы кладовщик тихо в фоне положил их в CACHE_DATA для будущей работы в оффлайне.
 */
self.addEventListener( 'message', ( event ) => {
    const data = event.data;
    if (!data || data.type !== 'CACHE_URLS' || !Array.isArray(data.urls)) return;

    event.waitUntil(precacheDeclaredUrls(data.urls));
});

/**
 * Фоново докачивает и складывает на полку CACHE_DATA список URL, объявленный страницей.
 * Пропускает пустые строки, чужие домены, дубликаты и файлы, которые уже лежат в закромах.
 * Использует mode: 'cors' и credentials: 'same-origin', чтобы кэш 1-в-1 совпадал с ES-модулями (<script type="module">).
 */
async function precacheDeclaredUrls( rawUrls ){
    
	// Если браузер точно знает, что интернета нет — не тратим силы
    if (!self.navigator.onLine) return;

    const uniqueUrls = [];
    const seen = new Set();

    // Нормализуем пути и отсеиваем дубликаты и внешние ссылки
    for (const item of rawUrls) {
        
		if (typeof item !== 'string' || item === '') continue;
		try {

			let resolved = item.startsWith( '/' ) ? withBase( item ) : item;
			let parsed = new URL( resolved, self.location.origin );

			if( parsed.origin !== self.location.origin ) continue;
            const normalized = parsed.pathname + parsed.search;
            if (!seen.has(normalized)) {
                seen.add(normalized);
                uniqueUrls.push(normalized);
            }
        
		} catch {
            
			// Игнорируем некорректные URL
        
		}
    
	}

    if (uniqueUrls.length === 0) return;

    const cache = await caches.open(CACHE_DATA);

    // Скачиваем только те файлы, которых ещё нет ни на одной полке кэша
    await Promise.allSettled(
        uniqueUrls.map(async (url) => {
            const existing = await caches.match(url, { ignoreSearch: true });
            if (existing) return;

            const req = new Request(url, { mode: 'cors', credentials: 'same-origin' });
            const res = await fetch(req).catch(() => null);
            if (res && res.ok) {
                await cache.put(url, res);
            }
        })
    );

}

/**
 * Событие FETCH — главный перехватчик. Через него проходит КАЖДЫЙ GET-запрос со страницы.
 */
self.addEventListener( 'fetch', ( event ) => {

	const req = event.request;

	if (req.method !== 'GET') return;

    const url = new URL(req.url);

	if (url.origin !== self.location.origin) return;

    if (req.mode === 'navigate') {
        event.respondWith(handleNavigate(req));
        return;
    }

	let appPath = stripBase( url.pathname );

	if( appPath.startsWith( '/cnt/' ) || appPath.startsWith( '/stc/layout/' ) ){

		event.respondWith( staleWhileRevalidate( req ) );

		return;

	}


    event.respondWith(cacheFirst(req));

});

/**
 * Умный fetch с таймером.
 */
function fetchWithTimeout( req, ms = NET_TIMEOUT_MS ){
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
async function handleNavigate( req ){
    try {
        const netRes = await fetchWithTimeout(req);
        if (netRes && netRes.ok) {
            const cache = await caches.open(CACHE_DATA);
			cache.put( req, netRes.clone() );
			return netRes;
        }

		if( netRes && netRes.status === 404 ){

			let html = await netRes.text();

			if( html.includes( 'lib/bobber/shell/shell.js' ) ){

				return new Response( html, {
					status: 200,
					headers: {
						'Content-Type': 'text/html; charset=utf-8',
						'X-Bobber-Static': '1'
					}
				} );

			}

		}

        return netRes;

    } catch {
        // Сначала проверяем, не лежит ли точный слепок этой страницы на полке CACHE_DATA
        const cachedExact = await caches.match(req, { ignoreSearch: true });
        if (cachedExact) return cachedExact;

        // Если точного HTML нет — отдаём базовый каркас главной, а клиентский OfflineRouter сам отрисует нужный раздел
        let shell = await caches.match( withBase( '404.html' ), { ignoreSearch: true } )
			|| await caches.match( BASE_PATH, { ignoreSearch: true } );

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
 * ignoreSearch: true позволяет находить файлы в кэше, даже если к URL добавлены параметры (?t=..., ?v=...).
 */
async function cacheFirst( req ){
    const cached = await caches.match(req, { ignoreSearch: true });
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
 * ignoreSearch: true гарантирует попадание в кэш при наличии query-параметров.
 */
async function staleWhileRevalidate( req ){
    const cached = await caches.match(req, { ignoreSearch: true });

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

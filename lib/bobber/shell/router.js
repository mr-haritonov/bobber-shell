// '/lib/bobber/shell/router.js'

// ( Клиентский SPA / Offline роутер оболочки )

import bobber from '../bobber.js';

import { renderTemplate } from '../utils/template.js';


// Базовый путь проекта по умолчанию ('/' на PHP или '/bobber-shell/' на GitHub Pages)
const AUTO_BASE_PATH = new URL( '../../../', import.meta.url ).pathname;

class OfflineRouter {

	#shell;

	#basePath = AUTO_BASE_PATH;

	#manifestCache = null;

	#logoSvgCache = null;

	#navCache = new Map();

	constructor( shell ){

		this.#shell = shell;

		bobber.shell.register( this );

	}

	get basePath(){

		return this.#basePath;

	}

	/**
	 * Преобразует внутренний путь от корня проекта ('/cnt/...' или 'cnt/...') в URL с учётом basePath.
	 */
	resolveUrl( path ){

		if( typeof path !== 'string' || path === '' ) return this.#basePath;

		if( /^(?:[a-z]+:)?\/\//i.test( path ) || path.startsWith( 'data:' ) || path.startsWith( 'blob:' ) || path.startsWith( '#' ) ) return path;

		if( path.startsWith( this.#basePath ) ) return path;

		return this.#basePath + path.replace( /^\/+/, '' );

	}

	/**
	 * Отрезает basePath от location.pathname, возвращая чистый маршрут раздела ('tools/icon-font').
	 */
	stripBase( pathname ){

		if( pathname.startsWith( this.#basePath ) ){

			return pathname.slice( this.#basePath.length ).replace( /^\/+|\/+$/g, '' );

		}

		return pathname.replace( /^\/+|\/+$/g, '' );

	}

	get currentSection(){

		let cleanPath = this.stripBase( window.location.pathname );

		let segments = cleanPath === '' ? [] : cleanPath.split( '/' );

		return ( segments[ 0 ] || 'index' ).replace( /[^a-zA-Z0-9_-]/g, '' );

	}

	async navigate( url, pushState = true ){

		let manifest = await this.#getManifest();

		let targetUrl = new URL( url, window.location.origin );

		let cleanPath = this.stripBase( targetUrl.pathname );

		let segments = cleanPath === '' ? [] : cleanPath.split( '/' );

		let section = ( segments[ 0 ] || 'index' ).replace( /[^a-zA-Z0-9_-]/g, '' );

		let subSegments = segments.slice( 1 );

		let resolved = await this.#resolveSection( section, subSegments, manifest )
			|| await this.#resolveSection( 'notFound', [], manifest );

		if( !resolved ) return false;

		if( pushState ){

			let nextPath = this.resolveUrl( cleanPath ? `${cleanPath}/` : '' );

			window.history.pushState( {}, '', nextPath + targetUrl.search + targetUrl.hash );

		}

		await this.#applyPage( resolved );

		return true;

	}

	/**
	 * Резолвит раздел или карточку по сегментам URL: точка входа — паспорт _.page,
	 * разворачивает наследование "..." для объектов и массивов, загружает opts и рендерит шаблон.
	 */
	async #resolveSection( section, subSegments, manifest = {} )
	{

		let cntDir = this.resolveUrl( `cnt/${section}` );

		let passportUrl = '';

		let itemDir = '';

		if( subSegments.length === 0 ){

			passportUrl = `${cntDir}/_.page`;

		} else if( subSegments.length === 1 ){

			let itemId = subSegments[ 0 ].replace( /[^a-zA-Z0-9_-]/g, '' );

			itemDir = `${cntDir}/a/${itemId}`;

			passportUrl = `${itemDir}/_.page`;

		} else {

			return null;

		}

		let visited = new Set();

		let passportChain = [];

		let resolvedPassport = await this.#resolvePage( passportUrl, visited, passportChain );

		if( !resolvedPassport ) return null;

		let defaultTitle = manifest.name || 'bobber-shell';

		let page = {

			layout: 'page',

			aside: 'none',

			width: 'boxed',

			title: section === 'notFound' ? `404 — Страница не найдена` : defaultTitle,

			description: '',

			tpl: 'stc/layout/root/default.html',

			html: {},

			opts: '',

			libs: [],

			cache: [],

			...resolvedPassport,

			_itemDir: itemDir

		};

		// Нормализуем пути из паспорта с учётом basePath
		page.tpl = this.resolveUrl( page.tpl );

		if( page.back ) page.back = this.resolveUrl( page.back );

		if( page.opts ) page.opts = this.resolveUrl( page.opts );

		page.libs = ( page.libs || [] ).map( ( lib ) => {

			if( typeof lib === 'string' ) return this.resolveUrl( lib );

			if( lib && typeof lib === 'object' && lib.src ) return { ...lib, src: this.resolveUrl( lib.src ) };

			return lib;

		} );

		page.cache = ( page.cache || [] ).map( ( u ) => this.resolveUrl( u ) );

		let baseDir = itemDir || cntDir;

		let rawHtmlMap = ( page.html && typeof page.html === 'object' ) ? page.html : {};

		let htmlMap = {};

		for( let [ k, v ] of Object.entries( rawHtmlMap ) ){

			htmlMap[ k ] = ( typeof v === 'string' && v !== '' ) ? this.resolveUrl( v ) : v;

		}

		if( !htmlMap.content ){

			let defaultContentUrl = `${baseDir}/_.html`;

			let checkHtml = await fetch( defaultContentUrl ).catch( () => null );

			if( checkHtml && checkHtml.ok ){

				htmlMap.content = defaultContentUrl;

			}

		}

		page.html = htmlMap;

		let opts = {};

		if( typeof page.opts === 'string' && page.opts !== '' ){

			let loadedOpts = await this.#fetchJson( page.opts );

			if( loadedOpts ){

				opts = loadedOpts;

			}

		}

		let [ logoSvg, navItems ] = await Promise.all( [
			this.#getLogoSvg(),
			this.#loadNavItems( section )
		] );

		if( section === 'index' ){

			opts.hero = opts.hero || {};

			opts.hero.logoSvg = logoSvg;

		}

		let baseCache = [

			...passportChain,

			`${cntDir}/_nav.json`,

			page.tpl,

			...Object.values( htmlMap ).filter( ( v ) => typeof v === 'string' && v !== '' )

		];

		if( page.opts ){

			baseCache.push( page.opts );

		}

		page.cache = [ ...new Set( [ ...baseCache, ...page.cache ] ) ];

		let renderData = {

			...opts,

			basePath: this.#basePath,

			page,

			html: htmlMap,

			nav: navItems || [],

			logoSvg

		};

		let tplRes = await fetch( page.tpl ).catch( () => null );

		let tplSource = ( tplRes && tplRes.ok ) ? await tplRes.text() : '';

		let bodyHtml = tplSource ? await renderTemplate( tplSource, renderData ) : '';

		return { section, cntDir, page, bodyHtml };

	}

	async #resolvePage( passportUrl, visited = new Set(), chain = [] )
	{

		if( typeof passportUrl !== 'string' || passportUrl === '' ) return null;

		let resolvedUrl = this.resolveUrl( passportUrl );

		if( visited.has( resolvedUrl ) ) return {};

		let raw = await this.#fetchJson( resolvedUrl );

		if( !raw || typeof raw !== 'object' ) return null;

		visited.add( resolvedUrl );

		chain.push( resolvedUrl );

		let result = {};

		for( let [ key, val ] of Object.entries( raw ) ){

			if( key === '...' && typeof val === 'string' && val !== '' ){

				let parent = await this.#resolvePage( val, visited, chain );

				if( parent ){

					for( let [ pKey, pVal ] of Object.entries( parent ) ){

						if( Array.isArray( result[ pKey ] ) && Array.isArray( pVal ) ){

							result[ pKey ] = this.#mergeSpreadArray( pVal, result[ pKey ] );

						} else {

							result[ pKey ] = pVal;

						}

					}

				}

			} else if( Array.isArray( result[ key ] ) && Array.isArray( val ) ){

				result[ key ] = this.#mergeSpreadArray( result[ key ], val );

			} else {

				result[ key ] = val;

			}

		}

		return result;

	}

	#mergeSpreadArray( parentArr, childArr )
	{

		let spreadIndex = childArr.indexOf( '...' );

		if( spreadIndex === -1 ) return childArr;

		let merged = [];

		for( let idx = 0; idx < childArr.length; idx++ ){

			if( idx === spreadIndex ){

				merged.push( ...parentArr );

			} else {

				merged.push( childArr[ idx ] );

			}

		}

		return merged;

	}

	/**
	 * Применяет резолвленную страницу к DOM оболочки: сначала дожидается загрузки стилей и меню,
	 * затем атомарно обновляет атрибуты <html>, стили, <main> и запускает скрипты.
	 */
	async #applyPage( { section, cntDir, page, bodyHtml } )
	{

		let aside = page.aside || 'none';

		let pendingLinks = await this.#preloadSectionStyles( cntDir, page.styles, page._itemDir );

		let commitDom = () => {

			document.documentElement.dataset.layout = page.layout;

			document.documentElement.dataset.aside = aside;

			document.documentElement.dataset.width = page.width;

			document.title = page.title;

			this.#commitSectionStyles( pendingLinks );

			document.body.innerHTML = bodyHtml;

			this.#normalizeRenderedLinks();

			this.#shell.theme.syncUI();

			window.scrollTo( { top: 0, behavior: 'instant' } );

		};

		if( document.startViewTransition ){

			await document.startViewTransition( commitDom ).finished.catch( () => {} );

		} else {

			commitDom();

		}

		await this.#syncSectionScripts( page.libs );

		let scriptUrls = ( page.libs || [] ).map( ( lib ) => typeof lib === 'object' ? lib.src : lib );

		this.sendCacheUrls( [
			page.tpl,
			`${cntDir}/_nav.json`,
			...scriptUrls,
			...( page.cache || [] )
		] );

		this.cacheLoadedResources();

	}

	/**
	 * На GitHub Pages (когда basePath !== '/') автоматически дописывает basePath
	 * к внутренним ссылкам и медиа-путям вида href="/..." и src="/..." в отрендеренном шаблоне.
	 */
	#normalizeRenderedLinks()
	{

		if( this.#basePath === '/' ) return;

		let normalizeAttr = ( selector, attr ) => {

			document.body.querySelectorAll( selector ).forEach( ( el ) => {

				let rawVal = el.getAttribute( attr );

				if( rawVal && !rawVal.startsWith( '//' ) && !rawVal.startsWith( this.#basePath ) ){

					el.setAttribute( attr, this.resolveUrl( rawVal ) );

				}

			} );

		};

		normalizeAttr( 'a[href^="/"]', 'href' );
		normalizeAttr( 'img[src^="/"], source[src^="/"], video[src^="/"], audio[src^="/"]', 'src' );
		normalizeAttr( 'video[poster^="/"]', 'poster' );

	}

	/**
	 * Отправляет в активный Service Worker команду CACHE_URLS для фонового докэширования списка файлов.
	 */
	async sendCacheUrls( urls = [] ){

		if( !Array.isArray( urls ) || urls.length === 0 ) return;

		if( !( 'serviceWorker' in navigator ) || !window.isSecureContext ) return;

		let resolvedUrls = urls.map( ( u ) => this.resolveUrl( u ) );

		try {

			let reg = await navigator.serviceWorker.ready;

			let sw = navigator.serviceWorker.controller || reg.active;

			if( sw ){

				sw.postMessage( { type: 'CACHE_URLS', urls: resolvedUrls } );

			}

		} catch {

			// Игнорируем, если Service Worker ещё не активирован

		}

	}

	/**
	 * Собирает все локальные ресурсы (ES-подмодули, воркеры, WASM, шрифты, стили),
	 * которые реально загрузились на странице через Performance API, и отправляет их в Service Worker.
	 */
	cacheLoadedResources(){

		if( !navigator.onLine || typeof performance === 'undefined' ) return;

		setTimeout( () => {

			let origin = window.location.origin;

			let urls = performance.getEntriesByType( 'resource' )
				.map( ( entry ) => entry.name )
				.filter( ( name ) => typeof name === 'string' && name.startsWith( origin ) )
				.map( ( name ) => {

					let u = new URL( name );

					return u.pathname;

				} );

			if( urls.length > 0 ){

				this.sendCacheUrls( urls );

			}

		}, 150 );

	}

	async syncNav( section = this.currentSection ){

		let items = await this.#loadNavItems( section );

		this.#renderNavItems( items );

	}

	async #loadNavItems( section = this.currentSection )
	{

		let items = this.#navCache.get( section );

		if( !items ){

			items = await this.#fetchJson( this.resolveUrl( `cnt/${section}/_nav.json` ) );

			if( !Array.isArray( items ) && section !== 'index' ){

				items = this.#navCache.get( 'index' ) || await this.#fetchJson( this.resolveUrl( 'cnt/index/_nav.json' ) );

				if( Array.isArray( items ) ) this.#navCache.set( 'index', items );

			}

			if( Array.isArray( items ) ){

				items = items.map( ( item ) => ( {
					...item,
					href: this.resolveUrl( item.href )
				} ) );

				this.#navCache.set( section, items );

			}

		}

		return items;

	}

	#renderNavItems( items )
	{

		if( !Array.isArray( items ) ) return;

		let navInner = document.querySelector( '[data-area="nav-inner"]' );

		if( !navInner ) return;

		navInner.innerHTML = items
			.map( ( item ) => `<a href="${this.resolveUrl( item.href )}">${item.title}</a>` )
			.join( '' );

	}


	/**
	 * Предзагружает стили нового раздела/карточки, не удаляя текущие стили до полной готовности.
	 */
	async #preloadSectionStyles( cntDir, styles = [], itemDir = '' )
	{

		let theme = this.#shell.theme.current;

		let pending = [];

		let newLinks = [];

		let attachLink = ( href, { themeName = '', media = '' } = {} ) => {

			let link = document.createElement( 'link' );

			link.rel = 'stylesheet';

			link.href = href;

			link.dataset.pendingSheet = '';

			if( themeName ){

				link.dataset.themeSheet = themeName;

				link.media = ( themeName === theme ) ? 'all' : 'not all';

			} else if( media ){

				link.media = media;

			}

			pending.push( new Promise( ( resolve ) => {

				link.onload = resolve;

				link.onerror = resolve;

			} ) );

			newLinks.push( link );

			document.head.appendChild( link );

		};

		let map = {
			'base': { href: `${cntDir}/_.css` },
			'theme-light': { href: `${cntDir}/_.theme-light.css`, themeName: 'light' },
			'theme-dark': { href: `${cntDir}/_.theme-dark.css`, themeName: 'dark' },
			'mobile': { href: `${cntDir}/_.mobile.css`, media: '(max-width: 500px)' },
			'tablet': { href: `${cntDir}/_.tablet.css`, media: '(min-width: 501px) and (max-width: 900px)' },
			'desktop': { href: `${cntDir}/_.desktop.css`, media: '(min-width: 901px)' }
		};

		for( let key of styles ){

			let item = map[ key ];

			if( item ) attachLink( item.href, item );

		}

		if( itemDir ){

			let itemCssHref = `${itemDir}/_.css`;

			let check = await fetch( itemCssHref ).catch( () => null );

			if( check && check.ok ){

				attachLink( itemCssHref );

			}

		}

		await Promise.all( pending );

		return newLinks;

	}

	#commitSectionStyles( newLinks = [] )
	{

		document.querySelectorAll( 'link[data-section-sheet]' ).forEach( ( el ) => el.remove() );

		for( let link of newLinks ){

			delete link.dataset.pendingSheet;

			link.dataset.sectionSheet = '';

		}

	}

	/**
	 * Последовательно загружает скрипты раздела/карточки.
	 * Для ES-модулей добавляем ?t=..., чтобы браузер перезапускал модуль при повторном входе в инструмент
	 * (sw.js ищет в кэше с ignoreSearch: true, поэтому в оффлайне это не мешает).
	 */
	async #syncSectionScripts( libs = [] )
	{

		document.querySelectorAll( 'script[data-section-script]' ).forEach( ( el ) => el.remove() );

		for( let lib of libs ){

			let src = typeof lib === 'object' ? lib.src : lib;

			let isModule = typeof lib === 'object' && Boolean( lib.module );

			if( !src ) continue;

			await new Promise( ( resolve ) => {

				let script = document.createElement( 'script' );

				script.dataset.sectionScript = '';

				if( isModule ){

					script.type = 'module';

					let sep = src.includes( '?' ) ? '&' : '?';

					script.src = src + sep + 't=' + Date.now();

				} else {

					script.src = src;

				}

				script.onload = resolve;

				script.onerror = resolve;

				document.head.appendChild( script );

			} );

		}

	}

	async #fetchJson( url )
	{

		try {

			let res = await fetch( url );

			if( !res.ok ) return null;

			return await res.json();

		} catch {

			return null;

		}

	}

	async #getManifest()
	{

		if( this.#manifestCache !== null ) return this.#manifestCache;

		let data = await this.#fetchJson( this.resolveUrl( 'manifest.webmanifest' ) );

		this.#manifestCache = ( data && typeof data === 'object' ) ? data : {};

		if( typeof this.#manifestCache.start_url === 'string' && this.#manifestCache.start_url.startsWith( '/' ) ){

			let normalized = this.#manifestCache.start_url.replace( /\/+$/, '' ) + '/';

			if( normalized !== '/' || this.#basePath === '/' ){

				this.#basePath = normalized;

			}

		}

		return this.#manifestCache;

	}


	async #getLogoSvg()
	{

		if( this.#logoSvgCache !== null ) return this.#logoSvgCache;

		try {

			let res = await fetch( this.resolveUrl( 'logo.svg' ) );

			this.#logoSvgCache = res.ok ? await res.text() : '';

		} catch {

			this.#logoSvgCache = '';

		}

		return this.#logoSvgCache;

	}

}

export { OfflineRouter };


/* Описание, Примеры, Examples

OfflineRouter — клиентский SPA / Offline роутер оболочки Bobber Shell.
Резолвит паспорта _.page (с наследованием "..."), предзагружает стили
и меню раздела, атомарно обновляет DOM через document.startViewTransition
и передаёт декларативный список ассетов в Service Worker.

Пример использования:

let router = new OfflineRouter( shell );
await router.navigate( '/tools/' );

*/
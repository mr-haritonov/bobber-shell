// '/lib/bobber/shell/shell.js'

// ( Клиентский дирижёр оболочки )

import bobber from '/lib/bobber/bobber.js';

import { MediaEvents } from '/lib/bobber/utils/mediaEvents.js';

import { renderTemplate } from '/lib/bobber/utils/template.js';

/**

 * КЛАСС 1: OfflineRouter — клиентский роутер ( зеркало PHP-шного Router + SectionController ).

 */

class OfflineRouter {

	#shell;

	#logoSvgCache = null;

	#navCache = new Map();

	constructor( shell ){

		this.#shell = shell;
		
		bobber.shell.register( this );

	}

	get currentSection(){

		const cleanPath = window.location.pathname.replace( /^\/+|\/+$/g, '' );

		const segments = cleanPath === '' ? [] : cleanPath.split( '/' );

		return ( segments[ 0 ] || 'index' ).replace( /[^a-zA-Z0-9_-]/g, '' );

	}

	async navigate( url, pushState = true ){

		const targetUrl = new URL( url, window.location.origin );

		const cleanPath = targetUrl.pathname.replace( /^\/+|\/+$/g, '' );

		const segments = cleanPath === '' ? [] : cleanPath.split( '/' );

		const section = ( segments[ 0 ] || 'index' ).replace( /[^a-zA-Z0-9_-]/g, '' );

		const subSegments = segments.slice( 1 );

		const resolved = await this.#resolveSection( section, subSegments )

		|| await this.#resolveSection( 'notFound', [] );

		if( !resolved ) return false;

		if( pushState ){

			window.history.pushState( {}, '', targetUrl.pathname + targetUrl.search + targetUrl.hash );

		}

		await this.#applyPage( resolved );

		return true;

	}

	/**
	 * Резолвит раздел или карточку по сегментам URL: точка входа — паспорт _.page.json,
	 * разворачивает наследование "..." для объектов и массивов, загружает opts и рендерит шаблон.
	 */
	async #resolveSection( section, subSegments )
	{

		let cntDir = `/cnt/${section}`;

		let passportUrl = '';

		let itemDir = '';

		if( subSegments.length === 0 ){

			passportUrl = `${cntDir}/_.page.json`;

		} else if( subSegments.length === 1 ){

			let itemId = subSegments[ 0 ].replace( /[^a-zA-Z0-9_-]/g, '' );

			itemDir = `${cntDir}/a/${itemId}`;

			passportUrl = `${itemDir}/_.page.json`;

		} else {

			return null;

		}

		let visited = new Set();

		let passportChain = [];

		let resolvedPassport = await this.#resolvePage( passportUrl, visited, passportChain );

		if( !resolvedPassport ) return null;

		let page = {

			layout: 'page',

			aside: 'none',

			width: 'boxed',

			title: section === 'notFound' ? '404 — Страница не найдена' : 'bobber-shell',

			description: '',

			tpl: `${cntDir}/_.html`,

			opts: '',

			libs: [],

			cache: [],

			...resolvedPassport,

			_itemDir: itemDir

		};

		let opts = {};

		if( typeof page.opts === 'string' && page.opts !== '' ){

			let loadedOpts = await this.#fetchJson( page.opts );

			if( loadedOpts ){

				opts = loadedOpts;

			}

		}

		if( section === 'index' ){

			opts.hero = opts.hero || {};

			opts.hero.logoSvg = await this.#getLogoSvg();

		}

		let baseCache = [

			...passportChain,

			`/cnt/${section}/_nav.json`,

			page.tpl

		];

		if( page.opts ){

			baseCache.push( page.opts );

		}

		page.cache = [ ...new Set( [ ...baseCache, ...( page.cache || [] ) ] ) ];

		let tplRes = await fetch( page.tpl ).catch( () => null );

		let tplSource = ( tplRes && tplRes.ok ) ? await tplRes.text() : '';

		let contentHtml = tplSource ? renderTemplate( tplSource, opts ) : '';

		return { section, cntDir, page, contentHtml };

	}

	async #resolvePage( passportUrl, visited = new Set(), chain = [] )
	{

		if( typeof passportUrl !== 'string' || passportUrl === '' ) return null;

		if( visited.has( passportUrl ) ) return {};

		let raw = await this.#fetchJson( passportUrl );

		if( !raw || typeof raw !== 'object' ) return null;

		visited.add( passportUrl );

		chain.push( passportUrl );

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
	 * Применяет резолвленную страницу к DOM оболочки и отправляет её декларативный список ассетов в Service Worker.
	 */
	async #applyPage( { section, cntDir, page, contentHtml } ){

		const aside = page.aside || 'none';

		document.documentElement.dataset.layout = page.layout;

		document.documentElement.dataset.aside = aside;

		document.documentElement.dataset.width = page.width;

		document.title = page.title;

		const barTitle = document.querySelector( '[data-area="bar-title"]' );

		if( barTitle ){

			barTitle.textContent = page.layout === 'landing' ? 'bobber-shell' : page.title;

		}

		this.#syncAsideSlots( aside );

		await this.#syncSectionStyles( cntDir, page.styles, page._itemDir );

		this.#syncBackLink( page.back );

		await this.syncNav( section );

		const main = document.querySelector( 'body > main' );

		if( main ){

			main.innerHTML = contentHtml;

		}

		await this.#syncSectionScripts( page.libs );

		// Передаём в Service Worker всё, что нужно для оффлайн-работы этой страницы/раздела
		const scriptUrls = ( page.libs || [] ).map( ( lib ) => typeof lib === 'object' ? lib.src : lib );

		this.sendCacheUrls( [
			page.tpl,
			`/cnt/${section}/_nav.json`,
			...scriptUrls,
			...( page.cache || [] )
		] );

		this.cacheLoadedResources();

		const footerSpan = document.querySelector( 'body > footer > span' );

		if( footerSpan ){

			const asideInfo = aside !== 'none' ? ` • aside: <code>${aside}</code>` : '';

			footerSpan.innerHTML = `Footer • Режим макета: <code>${page.layout}</code>${asideInfo}`;

		}

		window.scrollTo( { top: 0, behavior: 'instant' } );

	}

	/**
	 * Отправляет в активный Service Worker команду CACHE_URLS для фонового докэширования списка файлов.
	 */
	async sendCacheUrls( urls = [] ){

		if( !Array.isArray( urls ) || urls.length === 0 ) return;

		if( !( 'serviceWorker' in navigator ) || !window.isSecureContext ) return;

		try {

			const reg = await navigator.serviceWorker.ready;

			const sw = navigator.serviceWorker.controller || reg.active;

			if( sw ){

				sw.postMessage( { type: 'CACHE_URLS', urls } );

			}

		} catch {

			// Игнорируем, если Service Worker ещё не активирован

		}

	}

	/**
	 * Собирает все локальные ресурсы (ES-подмодули, воркеры, WASM, шрифты, стили),
	 * которые реально загрузились на странице через Performance API, и отправляет их в Service Worker.
	 * Можно вызывать из любого модуля/инструмента после динамической подгрузки ресурсов
	 * (например, в IconFont Studio после загрузки и рендера шрифта).
	 */
	cacheLoadedResources(){

		if( !navigator.onLine || typeof performance === 'undefined' ) return;

		setTimeout( () => {

			const origin = window.location.origin;

			const urls = performance.getEntriesByType( 'resource' )
				.map( ( entry ) => entry.name )
				.filter( ( name ) => typeof name === 'string' && name.startsWith( origin ) )
				.map( ( name ) => {
					const u = new URL( name );
					return u.pathname;
				} );

			if( urls.length > 0 ){

				this.sendCacheUrls( urls );

			}

		}, 150 );

	}





	/**

	 * Динамически добавляет или убирает <aside data-side="left|right"> и кнопку toggle-aside в шапке.

	 */

	#syncAsideSlots( aside )
	{

		const needLeft = aside === 'left' || aside === 'both';

		const needRight = aside === 'right' || aside === 'both';

		const barLeft = document.querySelector( '[data-area="bar-left"]' );

		let toggleBtn = barLeft?.querySelector( 'button[name="toggle-aside"]' );

		if( needLeft && !toggleBtn && barLeft ){

			toggleBtn = document.createElement( 'button' );

			toggleBtn.type = 'button';

			toggleBtn.name = 'toggle-aside';

			toggleBtn.className = 'btn btn-icon';

			toggleBtn.dataset.side = 'left';

			toggleBtn.title = 'Разделы / Фильтры';

			toggleBtn.innerHTML = '<i class="bi bi-list"></i>';

			barLeft.prepend( toggleBtn );

		} else if( !needLeft && toggleBtn ){

			toggleBtn.remove();

		}

		const body = document.body;

		const main = body.querySelector( ':scope > main' );

		let asideLeft = body.querySelector( ':scope > aside[data-side="left"]' );

		let asideRight = body.querySelector( ':scope > aside[data-side="right"]' );

		if( needLeft && !asideLeft && main ){

			asideLeft = document.createElement( 'aside' );

			asideLeft.dataset.side = 'left';

			body.insertBefore( asideLeft, main );

		} else if( !needLeft && asideLeft ){

			asideLeft.remove();

		}

		if( needRight && !asideRight && main ){

			asideRight = document.createElement( 'aside' );

			asideRight.dataset.side = 'right';

			main.after( asideRight );

		} else if( !needRight && asideRight ){

			asideRight.remove();

		}

	}

	/**

	 * Подгружает локальное меню раздела /cnt/{section}/_nav.json (с фолбэком на /cnt/index/_nav.json).

	 */

	async syncNav( section = this.currentSection ){

		let items = this.#navCache.get( section );

		if( !items ){

			items = await this.#fetchJson( `/cnt/${section}/_nav.json` );

			if( !Array.isArray( items ) && section !== 'index' ){

				items = this.#navCache.get( 'index' ) || await this.#fetchJson( '/cnt/index/_nav.json' );

				if( Array.isArray( items ) ) this.#navCache.set( 'index', items );

			}

			if( Array.isArray( items ) ){

				this.#navCache.set( section, items );

			}

		}

		if( !Array.isArray( items ) ) return;

		const navInner = document.querySelector( '[data-area="nav-inner"]' );

		if( !navInner ) return;

		navInner.innerHTML = items

		.map( ( item ) => `<a href="${item.href}">${item.title}</a>` )

		.join( '' );

	}

	/**
	 * Подменяет стили раздела и персональный стиль карточки (cnt/{section}/a/{id}/_.css) без HEAD-запросов.
	 */
	async #syncSectionStyles( cntDir, styles = [], itemDir = ''  )
	{

		document.querySelectorAll( 'link[data-section-sheet]' ).forEach( ( el ) => el.remove() );

		const theme = this.#shell.theme.current;

		const pending = [];

		const attachLink = ( href, { themeName = '', media = '' } = {} ) => {

			const link = document.createElement( 'link' );

			link.rel = 'stylesheet';

			link.href = href;

			link.dataset.sectionSheet = '';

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

			document.head.appendChild( link );

		};

		const map = {

			'base':        { href: `${cntDir}/_.css` },

			'theme-light': { href: `${cntDir}/_.theme-light.css`, themeName: 'light' },

			'theme-dark':  { href: `${cntDir}/_.theme-dark.css`,  themeName: 'dark' },

			'mobile':      { href: `${cntDir}/_.mobile.css`,      media: '(max-width: 500px)' },

			'tablet':      { href: `${cntDir}/_.tablet.css`,      media: '(min-width: 501px) and (max-width: 900px)' },

			'desktop':     { href: `${cntDir}/_.desktop.css`,     media: '(min-width: 901px)' }

		};

		for( const key of styles ){

			const item = map[ key ];

			if( item ) attachLink( item.href, item );

		}

		if( itemDir ){

			const itemCssHref = `${itemDir}/_.css`;

			const check = await fetch( itemCssHref ).catch( () => null );

			if( check && check.ok ){

				attachLink( itemCssHref );

			}

		}

		await Promise.all( pending );

	}

	/**
	 * Последовательно загружает скрипты раздела/карточки.
	 * Для ES-модулей добавляем ?t=..., чтобы браузер перезапускал модуль при повторном входе в инструмент
	 * (sw.js ищет в кэше с ignoreSearch: true, поэтому в оффлайне это не мешает).
	 */
	async #syncSectionScripts( libs = [] ){

		document.querySelectorAll( 'script[data-section-script]' ).forEach( ( el ) => el.remove() );

		for( const lib of libs ){
			const src = typeof lib === 'object' ? lib.src : lib;
			const isModule = typeof lib === 'object' && Boolean( lib.module );
			if( !src ) continue;

			await new Promise( ( resolve ) => {
				const script = document.createElement( 'script' );
				script.dataset.sectionScript = '';
				if( isModule ){
					script.type = 'module';
					const sep = src.includes( '?' ) ? '&' : '?';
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

			const res = await fetch( url );

			if( !res.ok ) return null;

			return await res.json();

		} catch {

			return null;

		}

	}

	async #getLogoSvg()
	{

		if( this.#logoSvgCache !== null ) return this.#logoSvgCache;

		try {

			const res = await fetch( '/logo.svg' );

			this.#logoSvgCache = res.ok ? await res.text() : '';

		} catch {

			this.#logoSvgCache = '';

		}

		return this.#logoSvgCache;

	}

	#syncBackLink( backHref )
	{
		const barLeft = document.querySelector( '[data-area="bar-left"]' );
		if( !barLeft ) return;

		let backLink = barLeft.querySelector( 'a[name="nav-back"]' );
		if( backHref ){
			if( !backLink ){
				backLink = document.createElement( 'a' );
				backLink.name = 'nav-back';
				backLink.className = 'btn btn-icon';
				backLink.title = 'Назад';
				backLink.innerHTML = '<i class="bi bi-chevron-left"></i>';
				const brand = barLeft.querySelector( '[data-area="brand"]' );
				barLeft.insertBefore( backLink, brand );
			}
			backLink.href = backHref;
		} else if( backLink ){
			backLink.remove();
		}
	}

}

/**

 * КЛАСС 2: ThemeManager — управление светлой и тёмной темой.

 */

class ThemeManager {

	#storageKey = 'bobber.theme';

	#mediaDark = window.matchMedia( '(prefers-color-scheme: dark)' );

	constructor(){

		this.#mediaDark.addEventListener( 'change', () => {

				if( !localStorage.getItem( this.#storageKey ) ){

					this.syncUI();

				}

		} );

	}

	get current(){

		const saved = localStorage.getItem( this.#storageKey );

		if( saved === 'dark' || saved === 'light' ) return saved;

		return this.#mediaDark.matches ? 'dark' : 'light';

	}

	set( theme ){

		localStorage.setItem( this.#storageKey, theme );

		document.documentElement.dataset.theme = theme;

		document.querySelectorAll( 'link[data-theme-sheet]' ).forEach( ( link ) => {

				link.media = ( link.dataset.themeSheet === theme ) ? 'all' : 'not all';

		} );

		this.syncUI();

	}

	toggle(){

		this.set( this.current === 'dark' ? 'light' : 'dark' );

	}

	syncUI(){

		const isDark = this.current === 'dark';

		document.querySelectorAll( 'button[name="toggle-theme"]' ).forEach( ( btn ) => {

				const icon = btn.querySelector( '.bi' );

				if( icon ){

					icon.className = isDark ? 'bi bi-sun-fill' : 'bi bi-moon-stars';

				}

				btn.title = isDark ? 'Включить светлую тему' : 'Включить тёмную тему';

		} );

	}

}

/**

 * КЛАСС 3: BobberShell — главный контроллер оболочки страницы.

 */

class BobberShell {

	constructor(){

		this.theme = new ThemeManager();

		this.router = new OfflineRouter( this );

		document.documentElement.dataset.screen = MediaEvents.getMediaMode( 'screen' ) || 'desktop';

		MediaEvents.attachConfigEvent( MediaEvents.mediaConfigs.screen, ( name, event, e, { mediaMode } ) => {

				document.documentElement.dataset.screen = mediaMode;

				document.dispatchEvent( new CustomEvent( 'shell:screen-resize', { detail: { mediaMode } } ) );

		} );

		this.#bindEvents();

		this.theme.syncUI();

		this.#registerServiceWorker();

		this.#syncInitialDeclaredCache();

		this.#syncOfflineBootRoute();

	}

	#bindEvents()
	{

		document.addEventListener( 'click', ( e ) => {

				const themeBtn = e.target.closest( 'button[name="toggle-theme"]' );

				if( themeBtn ){

					this.theme.toggle();

					return;

				}

				const navBtn = e.target.closest( 'button[name="toggle-nav"]' );

				if( navBtn ){

					const header = navBtn.closest( 'header' );

					const isOpen = header.classList.toggle( 'is-nav-open' );

					navBtn.setAttribute( 'aria-expanded', String( isOpen ) );

					return;

				}

				const asideBtn = e.target.closest( 'button[name="toggle-aside"]' );

				if( asideBtn ){

					const side = asideBtn.dataset.side || 'left';

					const aside = document.querySelector( `aside[ data-side="${side}" ]` );

					aside?.classList.toggle( 'is-open' );

					return;

				}

				const openHeader = document.querySelector( 'header.is-nav-open' );

				if( openHeader && !e.target.closest( 'header' ) ){

					openHeader.classList.remove( 'is-nav-open' );

					openHeader.querySelector( 'button[name="toggle-nav"]' )?.setAttribute( 'aria-expanded', 'false' );

				}

				const link = e.target.closest( 'a[href]' );

				if( link && this.#isInternalNavLink( link, e ) ){

					e.preventDefault();

					openHeader?.classList.remove( 'is-nav-open' );

					openHeader?.querySelector( 'button[name="toggle-nav"]' )?.setAttribute( 'aria-expanded', 'false' );

					this.router.navigate( link.href, true );

				}




		} );

		window.addEventListener( 'popstate', () => {

				this.router.navigate( window.location.href, false );

		} );

	}

	#isInternalNavLink( link, e )
	{

		if( e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey ) return false;

		if( link.target && link.target !== '_self' ) return false;

		if( link.hasAttribute( 'download' ) ) return false;

		const url = new URL( link.href, window.location.origin );

		if( url.origin !== window.location.origin ) return false;

		if( url.pathname.startsWith( '/admin' ) ) return false;

		return true;

	}

	#registerServiceWorker()
	{

		if( 'serviceWorker' in navigator && window.isSecureContext ){

			navigator.serviceWorker.register( '/sw.js' ).catch( () => {} );

			navigator.serviceWorker.addEventListener( 'controllerchange', () => {

				this.#syncInitialDeclaredCache();

			} );

		}

	}


	/**
	 * При Cold Start (SSR) читает декларативный список ресурсов из <meta name="bobber-cache">
	 * и передаёт его в Service Worker для фонового кэширования.
	 */
	#syncInitialDeclaredCache()
	{

		const meta = document.querySelector( 'meta[name="bobber-cache"]' );

		if( !meta || !meta.content ) return;

		try {

			const urls = JSON.parse( meta.content );

			this.router.sendCacheUrls( urls );

		} catch {

			// Игнорируем некорректный JSON в meta

		}

		if( document.readyState === 'complete' ){

			this.router.cacheLoadedResources();

		} else {

			window.addEventListener( 'load', () => this.router.cacheLoadedResources(), { once: true } );

		}




	}



	#syncOfflineBootRoute()
	{

		if( window.location.pathname === '/' ) return;

		const nav = performance.getEntriesByType( 'navigation' ).at( 0 );

		const isOfflineFallback = nav && nav.responseStatus === 200 && document.querySelector( '[data-area="hero"]' );

		if( isOfflineFallback || !navigator.onLine ){

			this.router.navigate( window.location.href, false );

		}

	}

}


bobber.waitContentLoaded( () => {

	if( !bobber.shell.instance ){

		new BobberShell();

	}

} );

export { BobberShell, ThemeManager, OfflineRouter };



/* Описание, Примеры, Examples

	BobberShell — клиентский дирижёр оболочки страницы (OfflineRouter, ThemeManager, BobberShell).

	Точка входа любого маршрута в OfflineRouter — паспорт страницы (_.page.json):
	- /cnt/{section}/_.page.json        для корня раздела
	- /cnt/{section}/a/{id}/_.page.json для вложенного элемента

	Наследование паспортов и массивов через оператор "...":
	{
		"...": "/cnt/tools/_item.page.json",
		"title": "IconFont Studio",
		"tpl": "/cnt/tools/a/icon-font/_.html",
		"opts": "/cnt/tools/a/icon-font/_.json",
		"libs": [ "...", "/cnt/tools/a/icon-font/js/app.js" ]
	}

*/

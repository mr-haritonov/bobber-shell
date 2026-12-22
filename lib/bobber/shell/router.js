// '/lib/bobber/shell/router.js'

// ( Клиентский SPA / Offline роутер оболочки )

import bobber from '/lib/bobber/bobber.js';

import { renderTemplate } from '/lib/bobber/utils/template.js';

class OfflineRouter {

	#shell;

	#logoSvgCache = null;

	#navCache = new Map();

	constructor( shell ){

		this.#shell = shell;

		bobber.shell.register( this );

	}

	get currentSection(){

		let cleanPath = window.location.pathname.replace( /^\/+|\/+$/g, '' );

		let segments = cleanPath === '' ? [] : cleanPath.split( '/' );

		return ( segments[ 0 ] || 'index' ).replace( /[^a-zA-Z0-9_-]/g, '' );

	}

	async navigate( url, pushState = true ){

		let targetUrl = new URL( url, window.location.origin );

		let cleanPath = targetUrl.pathname.replace( /^\/+|\/+$/g, '' );

		let segments = cleanPath === '' ? [] : cleanPath.split( '/' );

		let section = ( segments[ 0 ] || 'index' ).replace( /[^a-zA-Z0-9_-]/g, '' );

		let subSegments = segments.slice( 1 );

		let resolved = await this.#resolveSection( section, subSegments )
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
	 * Применяет резолвленную страницу к DOM оболочки: сначала дожидается загрузки стилей и меню,
	 * затем атомарно обновляет атрибуты <html>, стили, <main> и запускает скрипты.
	 */
	async #applyPage( { section, cntDir, page, contentHtml } )
	{

		let aside = page.aside || 'none';

		let [ pendingLinks, navItems ] = await Promise.all( [
			this.#preloadSectionStyles( cntDir, page.styles, page._itemDir ),
			this.#loadNavItems( section )
		] );

		let commitDom = () => {

			document.documentElement.dataset.layout = page.layout;

			document.documentElement.dataset.aside = aside;

			document.documentElement.dataset.width = page.width;

			document.title = page.title;

			let barTitle = document.querySelector( '[data-area="bar-title"]' );

			if( barTitle ){

				barTitle.textContent = page.layout === 'landing' ? 'bobber-shell' : page.title;

			}

			this.#commitSectionStyles( pendingLinks );

			this.#syncAsideSlots( aside );

			this.#syncBackLink( page.back );

			this.#renderNavItems( navItems );

			let main = document.querySelector( 'body > main' );

			if( main ){

				main.innerHTML = contentHtml;

			}

			let footerSpan = document.querySelector( 'body > footer > span' );

			if( footerSpan ){

				let asideInfo = aside !== 'none' ? ` • aside: <code>${aside}</code>` : '';

				footerSpan.innerHTML = `Footer • Режим макета: <code>${page.layout}</code>${asideInfo}`;

			}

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
			`/cnt/${section}/_nav.json`,
			...scriptUrls,
			...( page.cache || [] )
		] );

		this.cacheLoadedResources();

	}

	/**
	 * Отправляет в активный Service Worker команду CACHE_URLS для фонового докэширования списка файлов.
	 */
	async sendCacheUrls( urls = [] ){

		if( !Array.isArray( urls ) || urls.length === 0 ) return;

		if( !( 'serviceWorker' in navigator ) || !window.isSecureContext ) return;

		try {

			let reg = await navigator.serviceWorker.ready;

			let sw = navigator.serviceWorker.controller || reg.active;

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

	/**
	 * Динамически добавляет или убирает <aside data-side="left|right"> и кнопку toggle-aside в шапке.
	 */
	#syncAsideSlots( aside )
	{

		let needLeft = aside === 'left' || aside === 'both';

		let needRight = aside === 'right' || aside === 'both';

		let barLeft = document.querySelector( '[data-area="bar-left"]' );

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

		let body = document.body;

		let main = body.querySelector( ':scope > main' );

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
	 * Подгружает и отрисовывает локальное меню раздела /cnt/{section}/_nav.json.
	 */
	async syncNav( section = this.currentSection ){

		let items = await this.#loadNavItems( section );

		this.#renderNavItems( items );

	}

	async #loadNavItems( section = this.currentSection )
	{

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

		return items;

	}

	#renderNavItems( items )
	{

		if( !Array.isArray( items ) ) return;

		let navInner = document.querySelector( '[data-area="nav-inner"]' );

		if( !navInner ) return;

		navInner.innerHTML = items
			.map( ( item ) => `<a href="${item.href}">${item.title}</a>` )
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

	async #getLogoSvg()
	{

		if( this.#logoSvgCache !== null ) return this.#logoSvgCache;

		try {

			let res = await fetch( '/logo.svg' );

			this.#logoSvgCache = res.ok ? await res.text() : '';

		} catch {

			this.#logoSvgCache = '';

		}

		return this.#logoSvgCache;

	}

	#syncBackLink( backHref )
	{

		let barLeft = document.querySelector( '[data-area="bar-left"]' );

		if( !barLeft ) return;

		let backLink = barLeft.querySelector( 'a[name="nav-back"]' );

		if( backHref ){

			if( !backLink ){

				backLink = document.createElement( 'a' );

				backLink.name = 'nav-back';

				backLink.className = 'btn btn-icon';

				backLink.title = 'Назад';

				backLink.innerHTML = '<i class="bi bi-arrow-left"></i>';

				let brand = barLeft.querySelector( '[data-area="brand"]' );

				barLeft.insertBefore( backLink, brand );

			}

			backLink.href = backHref;

		} else if( backLink ){

			backLink.remove();

		}

	}

}

export { OfflineRouter };

/* Описание, Примеры, Examples

OfflineRouter — клиентский SPA / Offline роутер оболочки Bobber Shell.
Резолвит паспорта _.page.json (с наследованием "..."), предзагружает стили
и меню раздела, атомарно обновляет DOM через document.startViewTransition
и передаёт декларативный список ассетов в Service Worker.

Пример использования:

let router = new OfflineRouter( shell );
await router.navigate( '/tools/' );

*/
// '/lib/bobber/shell/shell.js'

// ( Клиентский дирижёр оболочки )

import bobber from '../bobber.js';

import { MediaEvents } from '../utils/mediaEvents.js';

import { ThemeManager } from './theme.js';

import { OfflineRouter } from './router.js';


// Оболочка сама расширяет ядро bobber при подключении (принцип плагина/модификатора)
bobber.shell = {

	instance: null,

	router: null,

	basePath: new URL( '../../../', import.meta.url ).pathname,

	url( path = '' ){

		if( this.router?.resolveUrl ){

			return this.router.resolveUrl( path );

		}

		if( typeof path !== 'string' || path === '' ) return this.basePath;

		if( /^(?:[a-z]+:)?\/\//i.test( path ) || path.startsWith( 'data:' ) || path.startsWith( 'blob:' ) || path.startsWith( '#' ) ) return path;

		if( path.startsWith( this.basePath ) ) return path;

		return this.basePath + path.replace( /^\/+/, '' );

	},

	resolveUrl( path = '' ){

		return this.url( path );

	},

	cacheLoadedResources(){

		this.router?.cacheLoadedResources?.();

	}

};



class BobberShell {

	constructor(){

		this.theme = new ThemeManager();

		this.router = new OfflineRouter( this );

		bobber.shell.instance = this;

		bobber.shell.router = this.router;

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

			let themeBtn = e.target.closest( 'button[name="toggle-theme"]' );

			if( themeBtn ){

				this.theme.toggle();

				return;

			}

			let navBtn = e.target.closest( 'button[name="toggle-nav"]' );

			if( navBtn ){

				let header = navBtn.closest( 'header' );

				let isOpen = header.classList.toggle( 'is-nav-open' );

				navBtn.setAttribute( 'aria-expanded', String( isOpen ) );

				return;

			}

			let asideBtn = e.target.closest( 'button[name="toggle-aside"]' );

			if( asideBtn ){

				let side = asideBtn.dataset.side || 'left';

				let aside = document.querySelector( `aside[ data-side="${side}" ]` );

				aside?.classList.toggle( 'is-open' );

				return;

			}

			let openHeader = document.querySelector( 'header.is-nav-open' );

			if( openHeader && !e.target.closest( 'header' ) ){

				openHeader.classList.remove( 'is-nav-open' );

				openHeader.querySelector( 'button[name="toggle-nav"]' )?.setAttribute( 'aria-expanded', 'false' );

			}

			let link = e.target.closest( 'a[href]' );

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

		let url = new URL( link.href, window.location.origin );

		if( url.origin !== window.location.origin ) return false;

		let cleanPath = this.router.stripBase( url.pathname );

		if( cleanPath.startsWith( 'admin' ) ) return false;

		return true;

	}

	#registerServiceWorker()
	{

		if( 'serviceWorker' in navigator && window.isSecureContext ){

			let swUrl = this.router.resolveUrl( 'sw.js' );

			navigator.serviceWorker.register( swUrl, { scope: this.router.basePath } ).catch( () => {} );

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

		let meta = document.querySelector( 'meta[name="bobber-cache"]' );

		if( !meta || !meta.content ) return;

		try {

			let urls = JSON.parse( meta.content );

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

		if( document.body.children.length === 0 ){

			this.router.navigate( window.location.href, false );
			return;

		}

		let cleanPath = this.router.stripBase( window.location.pathname );

		if( cleanPath === '' ) return;

		let nav = performance.getEntriesByType( 'navigation' ).at( 0 );

		let isOfflineFallback = nav && nav.responseStatus === 200 && document.querySelector( '[data-area="hero"]' );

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

	BobberShell — главный клиентский дирижёр оболочки страницы.
	Объединяет ThemeManager (/lib/bobber/shell/theme.js), OfflineRouter (/lib/bobber/shell/router.js),
	отслеживание брейкпоинтов экрана (MediaEvents), делегированную навигацию и регистрацию Service Worker.

	Автоматически инициализируется после загрузки DOM через bobber.waitContentLoaded().

*/

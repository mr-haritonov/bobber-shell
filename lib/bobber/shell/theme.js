// '/lib/bobber/shell/theme.js'

// ( Управление светлой и тёмной темой оболочки )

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

		let saved = localStorage.getItem( this.#storageKey );

		if( saved === 'dark' || saved === 'light' ) return saved;

		return this.#mediaDark.matches ? 'dark' : 'light';

	}

	set( theme ){

		let applyTheme = () => {

			localStorage.setItem( this.#storageKey, theme );

			document.documentElement.dataset.theme = theme;

			document.querySelectorAll( 'link[data-theme-sheet]' ).forEach( ( link ) => {

				link.media = ( link.dataset.themeSheet === theme ) ? 'all' : 'not all';

			} );

			this.syncUI();

		};

		if( document.startViewTransition ){

			document.startViewTransition( applyTheme );

		} else {

			applyTheme();

		}

	}

	toggle(){

		this.set( this.current === 'dark' ? 'light' : 'dark' );

	}

	syncUI(){

		let isDark = this.current === 'dark';

		document.querySelectorAll( 'button[name="toggle-theme"]' ).forEach( ( btn ) => {

			let icon = btn.querySelector( '.bi' );

			if( icon ){

				icon.className = isDark ? 'bi bi-sun-fill' : 'bi bi-moon-stars';

			}

			btn.title = isDark ? 'Включить светлую тему' : 'Включить тёмную тему';

		} );

	}

}

export { ThemeManager };


/* Описание, Примеры, Examples

	ThemeManager — контроллер светлой и тёмной темы оболочки Bobber Shell.
	Управляет атрибутом data-theme на <html>, медиа-атрибутами таблиц стилей
	link[data-theme-sheet], сохранением в localStorage и плавным переключением
	через document.startViewTransition.

	Пример использования:
	let theme = new ThemeManager();
	theme.toggle();
	theme.set( 'dark' );

*/

// '/cnt/muscles/_.js'

// ( Клиентский контроллер каталога мышц: фильтрация, поиск, пагинация )

import bobber from '../../lib/bobber/bobber.js';

let PAGE_SIZE = 12;

class MusclesCatalog {

	#root;

	#aside;

	#grid;

	#emptyBox;

	#pagination;

	#countBox;

	#searchInput;

	#cards = [];

	#state = {
		groupUid: '',
		query: '',
		page: 1
	};

	constructor(){

		this.#root = document.querySelector( '[data-area="muscles-catalog"]' );

		if( !this.#root ) return;

		this.#aside = document.querySelector( '[data-area="muscles-aside"]' );
		this.#grid = this.#root.querySelector( '[data-area="muscles-grid"]' );
		this.#emptyBox = this.#root.querySelector( '[data-area="catalog-empty"]' );
		this.#pagination = this.#root.querySelector( '[data-area="pagination"]' );
		this.#countBox = this.#root.querySelector( '[data-area="catalog-count"]' );
		this.#searchInput = this.#root.querySelector( 'input[name="muscle-search"]' );

		this.#cards = Array.from( this.#grid.querySelectorAll( '.muscle-card' ) ).map( ( el ) => ( {
			el,
			groupUid: el.dataset.group || '',
			titleLower: ( el.querySelector( '.card-title' )?.textContent || '' ).toLowerCase().trim()
		} ) );

		this.#bindEvents();
		this.#render();

	}

	#bindEvents()
	{

		if( this.#aside ){

			this.#aside.addEventListener( 'change', ( e ) => {

				let input = e.target.closest( 'input[name="muscle-group"]' );

				if( !input ) return;

				this.#state.groupUid = input.value;
				this.#state.page = 1;

				this.#aside.querySelectorAll( '.filter-item' ).forEach( ( label ) => {
					label.classList.toggle( 'is-active', label.contains( input ) );
				} );

				this.#closeAside();
				this.#render();

			} );

			let closeBtn = this.#aside.querySelector( 'button[name="close-aside"]' );

			if( closeBtn ){

				closeBtn.addEventListener( 'click', () => this.#closeAside() );

			}

		}

		if( this.#searchInput ){

			this.#searchInput.addEventListener( 'input', () => {

				this.#state.query = this.#searchInput.value.toLowerCase().trim();
				this.#state.page = 1;
				this.#render();

			} );

		}

		if( this.#pagination ){

			this.#pagination.addEventListener( 'click', ( e ) => {

				let btn = e.target.closest( 'button[data-page]' );

				if( !btn || btn.disabled ) return;

				let nextPage = Number( btn.dataset.page );

				if( !nextPage || nextPage === this.#state.page ) return;

				this.#state.page = nextPage;
				this.#render();

				window.scrollTo( { top: 0, behavior: 'smooth' } );

			} );

		}

	}

	#closeAside()
	{

		if( this.#aside ){

			this.#aside.classList.remove( 'is-open' );

		}

		let toggleBtn = document.querySelector( 'button[name="toggle-aside"]' );

		if( toggleBtn ){

			toggleBtn.setAttribute( 'aria-expanded', 'false' );
			toggleBtn.classList.remove( 'active' );

		}

	}

	#render()
	{

		let { groupUid, query, page } = this.#state;

		let matched = this.#cards.filter( ( item ) => {

			if( groupUid && item.groupUid !== groupUid ) return false;

			if( query && !item.titleLower.includes( query ) ) return false;

			return true;

		} );

		let total = matched.length;
		let totalPages = Math.max( 1, Math.ceil( total / PAGE_SIZE ) );

		if( page > totalPages ){

			page = totalPages;
			this.#state.page = page;

		}

		let startIdx = ( page - 1 ) * PAGE_SIZE;
		let endIdx = startIdx + PAGE_SIZE;
		let visibleSet = new Set( matched.slice( startIdx, endIdx ).map( ( item ) => item.el ) );

		for( let item of this.#cards ){

			item.el.hidden = !visibleSet.has( item.el );

		}

		if( this.#emptyBox ){

			this.#emptyBox.hidden = total > 0;

		}

		if( this.#countBox ){

			let shown = visibleSet.size;
			this.#countBox.textContent = total > 0 ? `Показано ${shown} из ${total}` : 'Ничего не найдено';

		}

		this.#renderPagination( page, totalPages, total );

	}

	#renderPagination( currentPage, totalPages, total )
	{

		if( !this.#pagination ) return;

		if( total === 0 || totalPages <= 1 ){

			this.#pagination.hidden = true;
			this.#pagination.innerHTML = '';

			return;

		}

		this.#pagination.hidden = false;

		let buttons = [];

		buttons.push( `<button type="button" class="page-btn" data-page="${currentPage - 1}" ${currentPage <= 1 ? 'disabled' : ''} title="Назад"><i class="bi bi-chevron-left"></i></button>` );

		for( let p = 1; p <= totalPages; p++ ){

			let activeClass = p === currentPage ? ' is-active' : '';
			buttons.push( `<button type="button" class="page-btn${activeClass}" data-page="${p}">${p}</button>` );

		}

		buttons.push( `<button type="button" class="page-btn" data-page="${currentPage + 1}" ${currentPage >= totalPages ? 'disabled' : ''} title="Вперёд"><i class="bi bi-chevron-right"></i></button>` );

		this.#pagination.innerHTML = buttons.join( '' );

	}

}

bobber.waitContentLoaded( () => {

	new MusclesCatalog();

} );


/* Описание, Примеры, Examples

	MusclesCatalog — клиентский контроллер каталога мышц (/cnt/muscles/_.js).
	Управляет фильтрацией карточек по группам мышц из левого <aside>,
	живым поиском по названию, постраничной пагинацией и закрытием мобильной шторки.

	Пример подключения в паспорте (cnt/muscles/_.page):
	"libs": [
		{ "src": "/cnt/muscles/_.js", "module": true }
	]

*/

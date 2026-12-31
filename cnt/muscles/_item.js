// '/cnt/muscles/_item.js'

// ( Клиентский контроллер карточки мышцы: бейдж группы и блок «Смотрите также» )

import bobber from '../../lib/bobber/bobber.js';

let RELATED_LIMIT = 4;

class MuscleArticle {

	#article;

	#relatedList;

	#groupLabel;

	constructor(){

		this.#article = document.querySelector( '[data-area="muscle-article"]' );

		if( !this.#article ) return;

		this.#relatedList = document.querySelector( '[data-area="related-list"]' );
		this.#groupLabel = this.#article.querySelector( '[data-area="muscle-group-label"]' );

		this.#init();

	}

	async #init()
	{

		let currentUid = this.#article.dataset.uid || '';
		let groupUid = this.#article.dataset.group || '';

		let indexUrl = new URL( './_.json', import.meta.url ).pathname;
		let indexData = await this.#fetchJson( indexUrl );

		if( !indexData || typeof indexData !== 'object' ) return;

		let groups = indexData.enums?.muscleGroups || {};
		let stubs = indexData.stubs || {};

		if( this.#groupLabel && groupUid && groups[ groupUid ] ){

			this.#groupLabel.textContent = groups[ groupUid ].title;
			this.#groupLabel.hidden = false;

		}

		if( !this.#relatedList ) return;

		let allItems = Object.values( stubs ).filter( ( item ) => item.uid !== currentUid );
		let sameGroup = allItems.filter( ( item ) => item.groupUid === groupUid );
		let otherGroup = allItems.filter( ( item ) => item.groupUid !== groupUid );

		let related = [ ...sameGroup, ...otherGroup ].slice( 0, RELATED_LIMIT );

		let enriched = await Promise.all( related.map( async ( item ) => {

			let itemUrl = new URL( `./a/${item.uid}/_.json`, import.meta.url ).pathname;
			let fullData = await this.#fetchJson( itemUrl );
			let rawHtml = fullData?.entities?.[ item.uid ]?.text || '';
			let excerpt = this.#makeExcerpt( rawHtml, 170 );

			return { ...item, excerpt };

		} ) );

		let baseMusclesUrl = new URL( './', import.meta.url );
		let siteRootUrl = new URL( '../../', import.meta.url );

		this.#relatedList.innerHTML = enriched.map( ( item ) => {

			let href = new URL( `${item.uid}/`, baseMusclesUrl ).pathname;
			let imgSrc = new URL( item.apic.replace( /^\/+/, '' ), siteRootUrl ).pathname;
			let descHtml = item.excerpt ? `<span class="related-desc">${this.#escapeHtml( item.excerpt )}</span>` : '';

			return `<a href="${href}" class="related-card">`
				+ `<div class="related-thumb"><img src="${imgSrc}" alt="${this.#escapeHtml( item.title )}" loading="lazy"></div>`
				+ `<div class="related-info"><span class="related-title">${this.#escapeHtml( item.title )}</span>${descHtml}</div>`
				+ `</a>`;

		} ).join( '' );


	}

	#makeExcerpt( html, maxLen )
	{

		let plain = String( html || '' )
			.replace( /<[^>]+>/g, ' ' )
			.replace( /\s+/g, ' ' )
			.trim();

		if( plain.length <= maxLen ) return plain;

		return plain.slice( 0, maxLen ).replace( /\s+\S*$/, '' ) + '…';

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

	#escapeHtml( text )
	{

		return String( text || '' )
			.replace( /&/g, '&amp;' )
			.replace( /</g, '&lt;' )
			.replace( />/g, '&gt;' )
			.replace( /"/g, '&quot;' );

	}

}

bobber.waitContentLoaded( () => {

	new MuscleArticle();

} );


/* Описание, Примеры, Examples

	MuscleArticle — клиентский контроллер карточки мышцы (/cnt/muscles/_item.js).
	Загружает индексный справочник _.json, выводит название группы мышц
	и формирует блок «Смотрите также» из соседних мышц в правом <aside>.

	Пример подключения в паспорте (cnt/muscles/_item.page):
	"libs": [
		{ "src": "/cnt/muscles/_item.js", "module": true }
	]

*/


// import { MediaEvents } from '/lib/bobber/utils/mediaEvents.js';

// MediaEvents.checkMediaMode( 'screen', 'mobile' );


class MediaEvents{

	connected = new Set();

	attachEvent( name, fn ){ // Подключает прослушивание событий

		let { connected } = this; 

		if( connected.has( name ) ) return;

		let config = MediaEvents.mediaConfigs[ name ];

		if( !config ){

			//console.log( '[ MediaEvents ]', 'передано не зарегестрированное имя события:', name );

			return;

		}

		MediaEvents.attachConfigEvent( config, fn );

		connected.add( name );

	}

	static mediaConfigs = {

		pointer: {		// Изменение типа устройства coarse / fine

			name: 'pointer',

			event: "changed",

			eventControl: new AbortController(),

			matchs: [

				[ 'touch', ' ( pointer: coarse ) ', "Мобилка, планшет" ],
				[ 'mouse', ' ( pointer: fine ) ',   "Компьютер" ],

			]

		},

		orientation: {  // Изменение ориентации экрана landscape / portrait

			name: 'orientation',

			event: 'changed',

			eventControl: new AbortController(),

			matchs: [

				[ 'landscape', ' ( orientation: landscape ) ', 'Альбом' ],
				[ 'portrait',  ' ( orientation: portrait ) ',  'Портрет' ],

			]

		},

		screen: {		// Изменение размеров экрана mobile / tablet / desktop

			name: 'screen',

			event: 'resize',

			eventControl: new AbortController(),

			matchs: [

				[ 'mobile',  ' ( max-width: 500px ) ',							"Мобильник" ],
				[ 'tablet',  ' ( min-width: 501px ) and ( max-width: 900px ) ',	'Планшет' ],
				[ 'desktop', ' ( min-width: 901px ) ', 							'Компьютер'  ]

			],

		}

	};

	static checkMediaMode( media, mode ){

		let config = MediaEvents.mediaConfigs[ media ];

		if( !config ) return false;

		let [ s, condition ] = config.matchs.find( ( [ key ] ) => key === mode ) ?? [];

		if( !condition ) return false;

		return window.matchMedia( condition ).matches;

	}

	static getMediaMode( media ){

		let config = MediaEvents.mediaConfigs[ media ];

		if( !config ) return;

		let [ mode ] = config.matchs.find( ( [ s, condition ] ) =>{

			return window.matchMedia( condition ).matches

		}) ?? [];

		return mode;

	}

	static getMatchsMedia( matchs ){

		let matchsMedia = {};

		for( let [ key, condition ] of matchs ){ // Обход элементов массива

			matchsMedia[ key ] = window.matchMedia( condition ) ;

		}

		return matchsMedia;

	}

	static attachConfigEvent( config, fn ){

		let { name, event, matchs, eventControl: { signal } } = config;

		let matchsMedia = MediaEvents.getMatchsMedia( matchs );

		for( let [ mediaMode, mql ] of Object.entries( matchsMedia ) ){

			mql.addEventListener( 'change', e => {
				
				if( !e.matches ) return;

				//console.log( '[ attachConfigEvent ]', config );

				fn( name, event, e, { mediaMode } );

			}, { signal } );

		}

	}

}

{ /* Примеры подписок

	handlers.media( 'pointer', 'changed', ( container, ctx ) => {

		let { mediaMode } = ctx.rootEvent.detail;

		console.log( "Сменился тип устройства на:", mediaMode );

		if ( mediaMode === 'touch' ) {

		} else

		if ( mediaMode === 'mouse' ) {

		}

	}, this );


	handlers.media( 'orientation', 'changed', ( container, ctx ) => {

		let { mediaMode } = ctx.rootEvent.detail;

		console.log("Сменилась ориентация на:", mediaMode);

		if ( mediaMode === 'landscape' ) {

		} else

		if ( mediaMode === 'portrait' ) {

		}

	}, this );




	handlers.media( 'screen', 'resize', ( container, ctx ) => {

		let { mediaMode } = ctx.rootEvent.detail;

		console.log("Сменился экран на:", mediaMode);

		if ( mediaMode === 'mobile' ) {

		} else

		if ( mediaMode === 'tablet' ) {

		} else

		if ( mediaMode === 'desktop' ) {

		}

	}, this );

*/

}

export { MediaEvents };
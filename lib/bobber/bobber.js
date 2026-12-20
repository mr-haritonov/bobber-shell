
// import bobber from '/lib/bobber/bobber.js';


"use strict";

let root = 'lib/bobber'; // Путь к папке bobber.js

let trimSlashes = ( str ) => {

	if( str.startsWith( '/' ) ) str = str.slice( 1 );

	if( str.endsWith( '/' ) )   str = str.slice( 0, -1 );

	return str;

};


const bobber = {

	nodeContexter: new WeakMap(), // Хранит ноды и контекст привязанный к ним

	elementInstances: new WeakMap(), // Хранит ноды и инстансы классов привязанных к ним


	controls: { // Хранит зарегистрированные классы контролов

		registry: new Map(),

		promises: new Map(),


		register( type, ControlClass ){

			this.registry.set( type, ControlClass );

		},

		get( type, callback ){

			let { registry } = this;

			if( registry.has( type ) ){

				return registry.get( type );

			}

			else if( type in fjs.control ){ // Совместимость с контролами fjs

				let ControlClass = fjs.control[ type ];

				this.registry.set( type, ControlClass );

				return ControlClass;

			}

			else if( registry.has( 'skeleton' ) ){ // Выводим контрол Skeleton

				this.import( type, callback );

				return registry.get( 'skeleton' );

			}

			else{

				console.error( `[ boobber.controls ] контрол: ${ type } не подключен!`, { type } );

				return null;

			}

		},


		async import( type, callback ){

			let promise = this.importPromise( type );

			// <<-+ 2026-11-22
			//promise?.then?.( ControlClass => callback?.( ControlClass ) );
			promise?.then?.( ControlClass => {

				// Вызываем колбек только если модуль загрузился
				if( ControlClass ) callback?.( ControlClass );

			});
			// -+>> 2026-11-22

			return promise;

		},

		async importPromise( type ){

			let { promises, registry } = this;

			if( registry.has( type ) ) return registry.get( type );


			let promise = promises.get( type );

			if( promise ) return promise;


			promise = ( async () => {

				let ControlClass = null;

				let name = type.replace( 'bobber.', '' ); 

				let fullPath = `/${root}/control/${name}/index.js`;

				try{

					let module = await import( fullPath );

					if( module.default ){

						ControlClass = module.default;

					} else {

						let lowerCaseName = name.toLowerCase();

						for( let [ key, value ] of Object.entries( module ) ){

							if( lowerCaseName === key.toLowerCase() ){

								ControlClass = value;

								break;

							}

						}

					}

					if( ControlClass ) this.registry.set( type, ControlClass );

				} catch( error ){

					console.error(`[ bobber.controls ] Ошибка загрузки контрола ${type} по пути ${fullPath}`, error );

				}

				this.promises.delete( type );

				return ControlClass;

			})();

			promises.set( type, promise );

			return promise;

		}

	},

	modifiers: { // Хранит и управляет зарегистрированными модификаторами контролов

		registry: new Map(),

		promises: new Map(),

		register( name, ModifierClass ){

			this.registry.set( name, ModifierClass );

		},

		async get( config ){

			let { name, path } = config;

			if( !name ) return null;


			let { promises, registry } = this;

			if( registry.has( name ) ) return registry.get( name );


			let promise = promises.get( name );

			if( promise ) return promise;


			if( !path ) return null;


			promise = ( async () => {

				path = trimSlashes( path );

				let fullPath = `/${path}/modifiers/${name}/index.js`;

				//console.warn( '[ modifiers:import ]' );

				try {

					let module = await import( fullPath );

					let ModifierClass = module.default;

					if ( ModifierClass ) {

						this.register( name, ModifierClass );

						return ModifierClass;

					}

					return null;

				} catch( error ) {

					console.error(`[ boobber.modifiers ] Ошибка при автоматическом подключении модификатора: ${fullPath}`, error );

					return null;

				}

			})();

			promises.set( name, promise );

			return promise;

		},

	},

	strategies: { // Хранит и управляет зарегистрированными стратегиями контролов

		registry: new Map(),

		promises: new Map(),

		getFullName( type, name ){

			return `${type}:${name}`;

		},

		register( fullName, StrategyClass ){

			this.registry.set( fullName, StrategyClass );

		},

		async get( type, config ){

			let { name, path } = config;

			if( !name || !path ) return null;

			let fullName = this.getFullName( type, name );


			let { promises, registry } = this;

			if( registry.has( fullName ) ) return registry.get( fullName );


			let promise = promises.get( fullName );

			if( promise ) return promise;


			promise = ( async () => {

				path = trimSlashes( path );

				let fullPath = `/${path}/strategies/${type}/${name}.js`;

				//console.warn( '[ strategies:import ]', fullName );

				try {

					let module = await import( fullPath );

					let StrategyClass = module.default;

					if ( StrategyClass ) {

						let fullName = this.getFullName( type, name );

						this.register( fullName, StrategyClass );

						return StrategyClass;

					}

					return null;

				} catch( error ) {

					console.error(`[ boobber.strategies ] Ошибка при автоматическом подключении cстратегии: ${fullPath}`, error );

					return null;

				}

			})();

			promises.set( fullName, promise );

			return promise;

		}

	},

	abortController: { // Хранит и управляет зарегистрированными AbortController node

		registry: new WeakMap(), 

		registerNode( node ){

			let eventControl = new AbortController();

			this.registry.set( node, eventControl );

			return eventControl;

		},

		abort( node ){

			let { registry } = this;

			if( !registry.has( node ) ) return;

			registry.get( node )?.abort?.();

			registry.delete( node );

		}

	},

    eventHandlerTypes: { // Хранит имена событий и массив зарегистрированных функций

        registry: new Map(),

        register( type, listener ){

            let { registry } = this;

			if( !registry.has( type ) ) {

				registry.set( type, [] );

			}

			registry.get( type ).push( listener );

		},

        getKeys() {

			return this.registry.keys();

        },

        getListeners( type ){

            return this.registry.get( type ) || [];

        }

    },


	shell: { // Хранит и управляет инстансом оболочки BobberShell

		instance: null,

		register( shellInstance ){

			this.instance = shellInstance;

		},

		cacheLoadedResources(){

			this.instance?.router?.cacheLoadedResources?.();

		}

	},



	untrackNodes( nodes ){ // Очищает кеш и контекст переданных node

		// bobber.untrackNodes( node?.children ); // Очистка детей ноды

		// bobber.untrackNodes( main.querySelectorAll( '[data-entity]' ) ); // очистка результатов поиска

		if( !nodes ) return;

		for( let node of nodes ){

			this.nodeContexter.delete( node );

			this.elementInstances.delete( node );

			this.abortController.abort( node );

		}

	},


	waitContentLoaded( callback ){ // Выполняет колбэк после готовности DOM или возвращает Promise

		if( typeof callback === 'function' ){

			if( document.readyState === 'loading' ){

				document.addEventListener( 'DOMContentLoaded', callback, { once: true } );

			} else {

				callback();

			}

			return;

		}

		return new Promise( ( resolve ) => {

			if( document.readyState === 'loading' ){

				document.addEventListener( 'DOMContentLoaded', resolve, { once: true } );

			} else {

				resolve();

			}

		} );

	},


};


bobber.waitContentLoaded( () => { // MutationObserver - removedNodes

	if( !document.body ) return;

	let mutationObserver = new MutationObserver( ( mutations ) => {

		for( let mutation of mutations ){

			mutation.removedNodes.forEach( ( node ) => {

				if( node.nodeName === '#text' ) return; // Исключить текстовые ноды

				if( node.isConnected ) return; // Нода перемещена, а не удалена

				if( bobber.nodeContexter.has( node ) ){

					let control = bobber.nodeContexter.get( node );

					control?.disconnect?.();

				}

				bobber.untrackNodes( [ node ] );

			} );

		}

	} );

	mutationObserver.observe( document.body, { childList: true, subtree: true } );

} );



window[ 'bobber.js' ] = bobber;

export default bobber;
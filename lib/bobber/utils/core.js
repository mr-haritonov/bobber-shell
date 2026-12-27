
//import core from '/lib/bobber/utils/core.js';

"use strict";

let core = {

    isFunction( val ){

		return typeof val === 'function';

	},

    isObject( val ){

		return val !== null && typeof val === 'object' && !Array.isArray( val );

	},

	isArray( val ){

		return Array.isArray( val );

	},

    isString(val){

		return typeof val === 'string';

    },

    isNumber( val ){

		return typeof val === 'number' && !Number.isNaN( val );

    },

    isBoolean( val ){

		return typeof val === 'boolean';

    },

    isNil( val ){ // null или undefined

		return val === null || val === undefined;

    },

    isEmpty( val ){

        if( this.isNil( val ) ) return true;

        if( val === 0 ) return true;

        if( val === false ) return true;

		if( this.isString( val ) ) return val.trim().length === 0;

		if( this.isArray( val ) ) return val.length === 0;

        if( this.isObject( val ) ) return Object.keys( val ).length === 0;

        return false;

    },

    isFilled( val ){

		return !this.isEmpty( val );

    },

	nodeIsDisplay( node ){

		if( node ){

			return node.offsetParent !== null;

		} else{

			return false;

		}

	},

	forEachReverse( collection, callback ){ // обратный обход коллекции

		if( !collection ) return;

		for( let i = collection.length - 1; i >= 0; i-- ){

			// Для break, вернуть false в callback;

			if( callback( collection[i], i ) === false ) break;

		}

	},

	queueMacrotask( fn, delay = 0 ){

        if( typeof fn === 'function'){

			// ++ 2026-11-02 scheduler.postTask должен уже везде поддерживаться
			//setTimeout( fn );
			scheduler.postTask( fn, { priority: 'user-visible', delay } );

        }

	}

}

export default core;

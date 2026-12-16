<?php

class Core{

	public static function isFunction( $val ){

		return is_callable( $val );

	}

	public static function isObject( $val ){

		// В PHP проверяем либо реальный объект, либо ассоциативный массив (аналог JS {} )
		if( is_object( $val ) ) return true;

		if( !is_array( $val ) || empty( $val ) ) return false;

		return array_keys( $val ) !== range( 0, count( $val ) - 1 );

	}

	public static function isArray( $val ){

		// Аналог Array.isArray() — true только для индексных списков
		if( !is_array( $val ) ) return false;

		if( empty( $val ) ) return true;

		return array_keys( $val ) === range( 0, count( $val ) - 1 );

	}

	public static function isString( $val ){

		return is_string( $val );

	}

	public static function isNumber( $val ){

		return ( is_int( $val ) || is_float( $val ) ) && !is_nan( $val );

	}

	public static function isBoolean( $val ){

		return is_bool( $val );

	}

	public static function isNil( $val ){

		return $val === null;

	}

	public static function isEmpty( $val ){

		if( self::isNil( $val ) ) return true;

		if( $val === 0 || $val === 0.0 ) return true;

		if( $val === false ) return true;

		if( self::isString( $val ) ) return trim( $val ) === '';

		if( is_array( $val ) ) return count( $val ) === 0;

		if( is_object( $val ) ) return count( get_object_vars( $val ) ) === 0;

		return false;

	}

	public static function isFilled( $val ){

		return !self::isEmpty( $val );

	}

}

/*
Описание и примеры:
Core — базовый набор утилит проверки типов и значений, зеркалящий lib/bobber/utils/core.js.

Примеры:
Core::isFilled( $section );      // true для непустых строк, чисел != 0, непустых массивов
Core::isEmpty( '   ' );          // true (строка из пробелов считается пустой, как в JS)
Core::isArray( [1, 2, 3] );      // true (индексный массив)
Core::isObject( ['a' => 1] );    // true (ассоциативный массив или stdClass)
*/

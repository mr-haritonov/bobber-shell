<?php

class Router{

	public function dispatch( $rawUrl ){

		$cleanUrl = trim( (string)$rawUrl, '/' );

		$segments = $cleanUrl === '' ? [] : explode( '/', $cleanUrl );

		$section = isset( $segments[0] ) ? $this->sanitizeSegment( $segments[0] ) : 'index';

		$subSegments = array_slice( $segments, 1 );

		if( Core::isFilled( $section ) ){

			$controller = $this->createController( $section );

			if( $controller && $controller->run( $subSegments ) !== false ){

				return;

			}

		}

		$notFoundController = $this->createController( SECTION_NOT_FOUND );

		if( $notFoundController ){

			$notFoundController->run();

		}

	}

	private function createController( $section ){
		$ctrlFile = APP_ROOT . '/sections/' . $section . '/_.php';
		if( is_file( $ctrlFile ) ){
			require_once $ctrlFile;
			$className = $this->resolveControllerClass( $section );
			if( class_exists( $className ) ){
				return new $className( $section );
			}
		}

		$cntPath = PUBLIC_ROOT . '/cnt/' . $section;
		if( is_dir( $cntPath ) || $section === SECTION_NOT_FOUND ){
			return new SectionController( $section );
		}

		return null;
	}

	private function sanitizeSegment( $seg ){

		return preg_replace( '/[^a-zA-Z0-9_-]/', '', (string)$seg );

	}

	private function resolveControllerClass( $section ){

		$parts = explode( '-', str_replace( '_', '-', $section ) );

		$camel = '';

		foreach( $parts as $part ){

			$camel .= ucfirst( $part );

		}

		return $camel . 'SectionController';

	}

}

<?php

class IndexSectionController extends SectionController{

	protected function beforeRender( &$opts, &$page, $segments ){

		$logoPath = PUBLIC_ROOT . '/logo.svg';

		if( !isset( $opts['hero'] ) || !is_array( $opts['hero'] ) ){
			$opts['hero'] = [];
		}

		$opts['hero']['logoSvg'] = is_file( $logoPath ) ? file_get_contents( $logoPath ) : '';

	}

}

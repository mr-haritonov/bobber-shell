<?php

class IndexSectionController extends SectionController{

	protected function beforeRender( &$data, &$page, $segments ){
		$logoPath = PUBLIC_ROOT . '/logo.svg';
		if( !isset( $data['hero'] ) || !is_array( $data['hero'] ) ){
			$data['hero'] = [];
		}
		$data['hero']['logoSvg'] = is_file( $logoPath ) ? file_get_contents( $logoPath ) : '';
	}

}
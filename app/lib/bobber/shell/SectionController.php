<?php

class SectionController{

	protected $section;
	protected $cntDir;
	protected $page = [];
	protected $data = [];

	public function __construct( $section ){
		$this->section = $section;
		$this->cntDir = '/cnt/' . $section;
	}

	public function run( $segments = [] ){

		if( $_SERVER['REQUEST_METHOD'] === 'POST' && isset( $_POST['c'] ) ){

			$this->handleAction( $_POST['c'], $segments );

			return true;

		}

		if( !$this->loadContent( $segments ) ){

			if( $this->section === SECTION_NOT_FOUND ){

				$this->page = $this->defaultPageConfig();

				$this->beforeRender( $this->data, $this->page, $segments );

				$this->renderShell();

				return true;

			}

			return false;

		}

		$this->beforeRender( $this->data, $this->page, $segments );

		$this->renderShell();

		return true;

	}

	protected function loadContent( $segments ){

		$cntPath = PUBLIC_ROOT . $this->cntDir;
		$dataFile = '';
		$fallbackPassport = '';

		if( count( $segments ) === 0 ){

			$dataFile = $cntPath . '/_.json';

			$fallbackPassport = $this->cntDir . '/_.page.json';

		} else if( count( $segments ) === 1 ){

			$itemId = preg_replace( '/[^a-zA-Z0-9_-]/', '', (string)$segments[0] );

			$dataFile = $cntPath . '/a/' . $itemId . '/_.json';

			$fallbackPassport = $this->cntDir . '/_item.page.json';

		}

		if( $dataFile === '' || !is_file( $dataFile ) ){
			return false;
		}

		$this->data = $this->readJson( $dataFile );
		$passportRel = $fallbackPassport;
		if( isset( $this->data['_page'] ) && is_string( $this->data['_page'] ) && $this->data['_page'] !== '' ){
			$passportRel = $this->data['_page'] . '.page.json';
		}

		$passportData = is_file( PUBLIC_ROOT . $passportRel ) ? $this->readJson( PUBLIC_ROOT . $passportRel ) : [];
		$this->page = array_merge( $this->defaultPageConfig(), $passportData );
		if( isset( $this->data['title'] ) && is_string( $this->data['title'] ) && $this->data['title'] !== '' ){
			$this->page['title'] = $this->data['title'];
		}
		if( isset( $this->data['_libs'] ) && is_array( $this->data['_libs'] ) ){
			$this->page['libs'] = array_merge( $this->page['libs'], $this->data['_libs'] );
		}
		$this->page['_itemDir'] = ( count( $segments ) === 1 ) ? $this->cntDir . '/a/' . $itemId : '';
		return true;

	}

	protected function defaultPageConfig(){

		$isNotFound = ( $this->section === SECTION_NOT_FOUND );

		$title = $isNotFound ? '404 — Страница не найдена' : 'bobber-shell';
		$tpl = $this->cntDir . '/_.html';

		return [
			'layout' => 'page',		// 'landing' | 'page'
			'aside' => 'none',		// 'none' | 'left' | 'right' | 'both'
			'width' => 'boxed',		// 'boxed' | 'fluid'
			'back' => '',			// Кнопка назад, будет выведена в шапке страницы если тут будет адрес
			'title' => $title,
			'description' => '',
			'tpl' => $tpl,
			'libs' => []
		];

	}

	protected function loadNav(){
		$sectionNavFile = PUBLIC_ROOT . $this->cntDir . '/_nav.json';
		if( is_file( $sectionNavFile ) ){
			return $this->readJson( $sectionNavFile );
		}

		$builtNav = $this->buildSectionNav();
		if( is_array( $builtNav ) && count( $builtNav ) > 0 ){
			$dir = dirname( $sectionNavFile );
			if( is_dir( $dir ) ){
				file_put_contents( $sectionNavFile, json_encode( $builtNav, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT ) );
			}
			return $builtNav;
		}

		$rootNavFile = PUBLIC_ROOT . '/cnt/index/_nav.json';
		if( is_file( $rootNavFile ) ){
			return $this->readJson( $rootNavFile );
		}

		return [ [ 'href' => '/', 'title' => 'Главная' ] ];
	}

	protected function buildSectionNav(){
		return [];
	}

	protected function handleAction( $cmd, $segments ){
		header( 'Content-Type: application/json; charset=utf-8' );
		echo json_encode( [ 'ok' => false, 'error' => 'Unknown command: ' . $cmd ], JSON_UNESCAPED_UNICODE );
	}

	protected function beforeRender( &$data, &$page, $segments ){

	}

	protected function renderShell(){
		if( $this->section === SECTION_NOT_FOUND && !headers_sent() ){
			http_response_code( 404 );
		}

		$logoPath = PUBLIC_ROOT . '/logo.svg';
		$logoSvg = is_file( $logoPath ) ? file_get_contents( $logoPath ) : '';

		$navItems = $this->loadNav();

		$layout = $this->page['layout'];
		$aside = isset( $this->page['aside'] ) ? $this->page['aside'] : 'none';
		$width = $this->page['width'];
		$title = $this->page['title'];
		$cntDir = $this->cntDir;
		$cntPath = is_dir( PUBLIC_ROOT . $cntDir ) ? PUBLIC_ROOT . $cntDir : '';

		$contentHtml = '';

		if( !empty( $this->page['tpl'] ) && is_file( PUBLIC_ROOT . $this->page['tpl'] ) ){

			$tplSource = file_get_contents( PUBLIC_ROOT . $this->page['tpl'] );

			$contentHtml = \Bobber\Shell\Template::render( $tplSource, $this->data );

		}

		require APP_ROOT . '/views/shell.php';
	}

	protected function readJson( $filePath ){
		$raw = file_get_contents( $filePath );
		$decoded = json_decode( $raw, true );
		return is_array( $decoded ) ? $decoded : [];
	}

}

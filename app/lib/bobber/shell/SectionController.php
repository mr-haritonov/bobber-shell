<?php

class SectionController{

	protected $section;
	protected $cntDir;
	protected $page = [];
	protected $opts = [];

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

				$this->beforeRender( $this->opts, $this->page, $segments );

				$this->renderShell();

				return true;

			}

			return false;

		}

		$this->beforeRender( $this->opts, $this->page, $segments );

		$this->renderShell();

		return true;

	}

	protected function loadContent( $segments ){

		$passportRel = '';
		$itemDir = '';

		if( count( $segments ) === 0 ){

			$passportRel = $this->cntDir . '/_.page';

		} else

		if( count( $segments ) === 1 ){

			$itemId = preg_replace( '/[^a-zA-Z0-9_-]/', '', (string)$segments[0] );

			$itemDir = $this->cntDir . '/a/' . $itemId;

			$passportRel = $itemDir . '/_.page';

		}

		if( $passportRel === '' || !is_file( PUBLIC_ROOT . $passportRel ) ){

			return false;

		}

		$visited = [];
		$passportChain = [];
		$resolvedPassport = $this->resolvePage( $passportRel, $visited, $passportChain );

		$this->page = array_merge( $this->defaultPageConfig(), $resolvedPassport );
		$this->page['_itemDir'] = $itemDir;

		$baseDir = $itemDir !== '' ? $itemDir : $this->cntDir;
		$htmlMap = ( isset( $this->page['html'] ) && is_array( $this->page['html'] ) ) ? $this->page['html'] : [];

		if( empty( $htmlMap['content'] ) && is_file( PUBLIC_ROOT . $baseDir . '/_.html' ) ){
			$htmlMap['content'] = $baseDir . '/_.html';
		}

		$this->page['html'] = $htmlMap;

		$this->opts = [];

		if( isset( $this->page['opts'] ) && is_string( $this->page['opts'] ) && $this->page['opts'] !== '' ){

			$optsFile = PUBLIC_ROOT . $this->page['opts'];

			if( is_file( $optsFile ) ){
				$this->opts = $this->readJson( $optsFile );
			}

		}

		$baseCache = array_merge(
			$passportChain,
			[
				$this->cntDir . '/_nav.json',
				$this->page['tpl']
			],
			array_values( array_filter( $htmlMap, 'is_string' ) )
		);

		if( !empty( $this->page['opts'] ) ){
			$baseCache[] = $this->page['opts'];
		}

		$this->page['cache'] = array_values( array_unique( array_merge( $baseCache, $this->page['cache'] ) ) );

		return true;

	}

	protected function resolvePage( $passportRel, &$visited = [], &$chain = [] ){

		if( !is_string( $passportRel ) || $passportRel === '' ){

			return [];

		}

		if( isset( $visited[ $passportRel ] ) ){
			return [];
		}

		$filePath = PUBLIC_ROOT . $passportRel;

		if( !is_file( $filePath ) ){
			return [];
		}

		$visited[ $passportRel ] = true;
		$chain[] = $passportRel;

		$raw = $this->readJson( $filePath );
		$result = [];

		foreach( $raw as $key => $val ){

			if( $key === '...' && is_string( $val ) && $val !== '' ){

				$parent = $this->resolvePage( $val, $visited, $chain );

				foreach( $parent as $pKey => $pVal ){

					if( isset( $result[ $pKey ] ) && is_array( $result[ $pKey ] ) && is_array( $pVal ) ){
						$result[ $pKey ] = $this->mergeSpreadArray( $pVal, $result[ $pKey ] );
					} else {
						$result[ $pKey ] = $pVal;
					}

				}

			} else if( isset( $result[ $key ] ) && is_array( $result[ $key ] ) && is_array( $val ) ){

				$result[ $key ] = $this->mergeSpreadArray( $result[ $key ], $val );

			} else {

				$result[ $key ] = $val;

			}

		}

		return $result;

	}

	protected function mergeSpreadArray( $parentArr, $childArr ){

		$spreadIndex = array_search( '...', $childArr, true );

		if( $spreadIndex === false ){

			return $childArr;

		}

		$merged = [];

		foreach( $childArr as $idx => $item ){

			if( $idx === $spreadIndex ){

				foreach( $parentArr as $pItem ){

					$merged[] = $pItem;

				}

			} else {

				$merged[] = $item;

			}

		}

		return $merged;

	}

	protected function defaultPageConfig(){

		$isNotFound = ( $this->section === SECTION_NOT_FOUND );

		$title = $isNotFound ? '404 — Страница не найдена' : 'bobber-shell';
		
		$template = '/stc/layout/root/default.html';

		return [
			'layout' => 'page',		// 'landing' | 'page'
			'aside' => 'none',		// 'none' | 'left' | 'right' | 'both'
			'width' => 'boxed',		// 'boxed' | 'fluid'
			'back' => '',			// Кнопка назад, будет выведена в шапке страницы если тут будет адрес
			'title' => $title,
			'description' => '',
			'tpl' => $template,
			'html' => [],			// Карта внутренних шаблонов: [ 'content' => '/cnt/.../_.html', 'asideLeft' => '...' ]
			'opts' => '',			// Путь к JSON с состоянием страницы (opts)
			'libs' => [],
			'cache' => []			// Декларативный список URL для фонового кэширования в Service Worker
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

	protected function beforeRender( &$opts, &$page, $segments ){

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

		$cacheUrls = isset( $this->page['cache'] ) && is_array( $this->page['cache'] ) ? $this->page['cache'] : [];
		if( !empty( $this->page['_itemDir'] ) && is_file( PUBLIC_ROOT . $this->page['_itemDir'] . '/_.css' ) ){
			$cacheUrls[] = $this->page['_itemDir'] . '/_.css';
		}
		if( !empty( $this->page['libs'] ) ){
			foreach( $this->page['libs'] as $lib ){
				$src = is_array( $lib ) ? $lib['src'] : $lib;
				if( is_string( $src ) && $src !== '' ){
					$cacheUrls[] = $src;
				}
			}
		}
		$cacheUrls = array_values( array_unique( $cacheUrls ) );

		if( empty( $this->page['html']['content'] ) && is_file( PUBLIC_ROOT . $this->cntDir . '/_.html' ) ){
			$this->page['html']['content'] = $this->cntDir . '/_.html';
		}

		$renderData = array_merge(
			$this->opts,
			[
				'page' => $this->page,
				'html' => $this->page['html'],
				'nav' => $navItems,
				'logoSvg' => $logoSvg
			]
		);

		$bodyHtml = '';

		if( !empty( $this->page['tpl'] ) && is_file( PUBLIC_ROOT . $this->page['tpl'] ) ){

			$tplSource = file_get_contents( PUBLIC_ROOT . $this->page['tpl'] );

			$bodyHtml = \Bobber\Shell\Template::render( $tplSource, $renderData );

		}

		require APP_ROOT . '/views/shell.php';


	}


	protected function readJson( $filePath ){
		$raw = file_get_contents( $filePath );
		$decoded = json_decode( $raw, true );
		return is_array( $decoded ) ? $decoded : [];
	}

}

/* Описание, Примеры, Examples

	SectionController — базовый контроллер раздела в Bobber Shell (PHP 5.6).

	Точка входа любого маршрута — паспорт страницы (_.page):
	- /cnt/{section}/_.page        для корня раздела
	- /cnt/{section}/a/{id}/_.page		 для вложенного элемента

	Наследование паспортов и массивов через оператор "...":
	{
		"...": "/cnt/tools/_item.page",
		"title": "IconFont Studio",
		"tpl": "/cnt/tools/a/icon-font/_.html",
		"opts": "/cnt/tools/a/icon-font/_.json",
		"libs": [ "...", "/cnt/tools/a/icon-font/js/app.js" ]
	}

*/

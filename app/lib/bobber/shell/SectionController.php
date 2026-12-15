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

		} else

		if( count( $segments ) === 1 ){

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
		return true;
	}

	protected function defaultPageConfig(){ //++

		$isNotFound = ( $this->section === SECTION_NOT_FOUND );

		$title = $isNotFound ? '404 — Страница не найдена' : 'bobber-shell';
		
		$tpl = $this->cntDir . '/_.html';

		return [
			'layout' => 'landing',	// 'landing' | 'aside-left' | 'aside-right' | 'aside-both' -> Шаблон страницы, лендинг, с одной боковой панелью или с двумя боковыми панелями
			'width' => 'boxed',		// boxed | fluid -> Фиксировать или нет максимальную ширину секции
			'title' => $title,		// Заголовок страницы
			'description' => '',	// Описание страницы
			'tpl' => $tpl,			// Путь к шаблону страницы
			'libs' => []			// Подключаемые библиотеки
		];

	}

	protected function handleAction( $cmd, $segments ){
		header( 'Content-Type: application/json; charset=utf-8' );
		echo json_encode( [ 'ok' => false, 'error' => 'Unknown command: ' . $cmd ], JSON_UNESCAPED_UNICODE );
	}

	protected function beforeRender( &$data, &$page, $segments ){ //++
	
		

	}

	protected function renderShell(){
		if( $this->section === SECTION_NOT_FOUND && !headers_sent() ){
			http_response_code( 404 );
		}

		$logoPath = PUBLIC_ROOT . '/logo.svg';
		$logoSvg = is_file( $logoPath ) ? file_get_contents( $logoPath ) : '';

		$layout = $this->page['layout'];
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
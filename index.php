<?php
ini_set( 'display_errors', '1' );
ini_set( 'display_startup_errors', '1' );
error_reporting( E_ALL );

define( 'PUBLIC_ROOT', __DIR__ );
define( 'APP_ROOT', __DIR__ . '/app' );
define( 'SECTION_NOT_FOUND', 'notFound' );


require_once APP_ROOT . '/lib/bobber/utils/Core.php';

require_once APP_ROOT . '/lib/bobber/shell/Template.php';

require_once APP_ROOT . '/lib/bobber/shell/Router.php';

require_once APP_ROOT . '/lib/bobber/shell/SectionController.php';


$url = isset( $_GET['url'] ) ? $_GET['url'] : '';

$router = new Router();

$router->dispatch( $url );

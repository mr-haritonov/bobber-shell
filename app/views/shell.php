<!DOCTYPE html>
<html lang="ru" data-layout="<?= htmlspecialchars( $layout ) ?>" data-width="<?= htmlspecialchars( $width ) ?>">
	<head>
		<meta charset="UTF-8">
		<meta name="viewport" content="width=device-width, initial-scale=1.0">
		<title><?= htmlspecialchars( $title ) ?></title>
		<?php if( !empty( $this->page['description'] ) ): ?>
			<meta name="description" content="<?= htmlspecialchars( $this->page['description'] ) ?>">
		<?php endif; ?>

		<link rel="icon" href="/favicon.ico" sizes="32x32">
		<link rel="icon" href="/favicon.svg" type="image/svg+xml">
		<link rel="apple-touch-icon" href="/apple-touch-icon.png">
		<link rel="manifest" href="/manifest.webmanifest">

		<!-- 1. Базовая геометрия, иконки и стили контента -->
		<link rel="stylesheet" href="/lib/bobber/shell/css/base.css">
		<link rel="stylesheet" href="/lib/bootstrap/bootstrap-icons.css">
		
		<!--
		Чтобы при переходе между разделами на клиенте (index <-> notFound <-> любой раздел)
		JS мог чисто заменить CSS-файлы предыдущего раздела на CSS нового, добавим атрибут data-section-sheet на те <link>,
		которые подключают cnt/{section}/_.*.css
		-->
		
		
		
		
		<?php if( $cntPath && is_file( $cntPath . '/_.css' ) ): ?>
			<link rel="stylesheet" href="<?= $cntDir ?>/_.css" data-section-sheet>
		<?php endif; ?>

		<!-- 2. Светлая и тёмная темы (оболочка + контент) -->
		<link rel="stylesheet" href="/lib/bobber/shell/css/theme-light.css" id="theme-light" data-theme-sheet="light" media="(prefers-color-scheme: light), (prefers-color-scheme: no-preference)">
		<link rel="stylesheet" href="/lib/bobber/shell/css/theme-dark.css"  id="theme-dark"  data-theme-sheet="dark"  media="(prefers-color-scheme: dark)">
		<?php if( $cntPath && is_file( $cntPath . '/_.theme-light.css' ) ): ?>
			<link rel="stylesheet" href="<?= $cntDir ?>/_.theme-light.css" data-section-sheet data-theme-sheet="light" media="(prefers-color-scheme: light), (prefers-color-scheme: no-preference)">
		<?php endif; ?>
		<?php if( $cntPath && is_file( $cntPath . '/_.theme-dark.css' ) ): ?>
			<link rel="stylesheet" href="<?= $cntDir ?>/_.theme-dark.css" data-section-sheet  data-theme-sheet="dark"  media="(prefers-color-scheme: dark)">
		<?php endif; ?>

		<!-- Мгновенное применение сохранённой темы до рендера body -->
		<script>
			(function(){
				var saved = localStorage.getItem('bobber.theme');
				if (saved === 'dark' || saved === 'light'){
					document.documentElement.dataset.theme = saved;
					document.querySelectorAll('link[data-theme-sheet]').forEach(function(link){
						link.media = (link.dataset.themeSheet === saved) ? 'all' : 'not all';
					});
				}
			})();
		</script>

		<!-- 3. Триада сеток строго под брейкпоинты (оболочка + контент) -->
		<link rel="stylesheet" href="/lib/bobber/shell/css/mobile.css"  media="(max-width: 500px)">
		<link rel="stylesheet" href="/lib/bobber/shell/css/tablet.css"  media="(min-width: 501px) and (max-width: 900px)">
		<link rel="stylesheet" href="/lib/bobber/shell/css/desktop.css" media="(min-width: 901px)">
		<?php if( $cntPath && is_file( $cntPath . '/_.mobile.css' ) ): ?>
			<link rel="stylesheet" href="<?= $cntDir ?>/_.mobile.css" data-section-sheet  media="(max-width: 500px)">
		<?php endif; ?>
		<?php if( $cntPath && is_file( $cntPath . '/_.tablet.css' ) ): ?>
			<link rel="stylesheet" href="<?= $cntDir ?>/_.tablet.css" data-section-sheet  media="(min-width: 501px) and (max-width: 900px)">
		<?php endif; ?>
		<?php if( $cntPath && is_file( $cntPath . '/_.desktop.css' ) ): ?>
			<link rel="stylesheet" href="<?= $cntDir ?>/_.desktop.css" data-section-sheet media="(min-width: 901px)">
		<?php endif; ?>

		<!-- 4. Ранний модуль каркаса -->
		<script type="module" src="/lib/bobber/shell/shell.js"></script>
	</head>
	<body>

		<header>
			<div data-area="bar">
				<div data-area="bar-left">
					<?php if( $layout === 'aside-left' || $layout === 'aside-both' ): ?>
						<button type="button" name="toggle-aside" class="btn btn-icon" data-side="left" title="Разделы / Фильтры">
							<i class="bi bi-list"></i>
						</button>
					<?php endif; ?>
					<a href="/" data-area="brand" title="На главную">
						<?= $logoSvg ?>
					</a>
				</div>

				<div data-area="bar-title">
					<?= $layout === 'landing' ? 'bobber-shell' : htmlspecialchars( $title ) ?>
				</div>

				<div data-area="bar-right">
					<button type="button" name="search" class="btn btn-icon" title="Поиск">
						<i class="bi bi-search"></i>
					</button>
					<button type="button" name="toggle-theme" class="btn btn-icon" title="Переключить тему">
						<i class="bi bi-moon-stars"></i>
					</button>
					<a href="/admin/" class="btn btn-icon" title="Вход в админку">
						<i class="bi bi-person-circle"></i>
					</a>
					<button type="button" name="toggle-nav" class="btn btn-icon" aria-expanded="false" title="Меню раздела">
						<i class="bi bi-dots-vertical"></i>
					</button>
				</div>
			</div>

			<nav data-area="nav">
				<div data-area="nav-inner">
					<a href="/">Главная</a>
				</div>
			</nav>
		</header>

		<?php if( $layout === 'aside-left' || $layout === 'aside-both' ): ?>
			<aside data-side="left"></aside>
		<?php endif; ?>

		<main><?= $contentHtml ?></main>

		<?php if( $layout === 'aside-right' || $layout === 'aside-both' ): ?>
			<aside data-side="right"></aside>
		<?php endif; ?>

		<footer>
			<span>Footer • Режим макета: <code><?= htmlspecialchars( $layout ) ?></code></span>
		</footer>

	</body>

</html>

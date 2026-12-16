// '/lib/bobber/shell/shell.js'

// ( Клиентский дирижёр оболочки )

import { MediaEvents } from '/lib/bobber/utils/mediaEvents.js';
import { renderTemplate } from '/lib/bobber/utils/template.js';

/**
 * КЛАСС 1: OfflineRouter — клиентский роутер (зеркало PHP-шного Router + SectionController).
 * Зачем: когда мы в оффлайне (или просто кликаем по ссылкам внутри сайта), PHP недоступен.
 * Этот класс сам читает _.json, паспорт *.page.json, шаблон _.html и собирает страницу в браузере.
 */
class OfflineRouter {

    #shell;               // Ссылка на главный экземпляр BobberShell (нужна, чтобы узнать текущую тему)
    #logoSvgCache = null; // Кэш текста файла logo.svg в памяти, чтобы не качать его заново при каждом переходе

    constructor(shell) {
        this.#shell = shell;
    }

    /**
     * Главный метод перехода на новый URL (например, '/about/' или '/9999/').
     * pushState = true означает «записать новый адрес в историю браузера» (при кнопке Назад передаём false).
     */
    async navigate(url, pushState = true) {
        // 1. Разбираем URL на кусочки: '/catalog/item-1/' -> section = 'catalog', subSegments = ['item-1']
        const targetUrl = new URL(url, window.location.origin);
        const cleanPath = targetUrl.pathname.replace(/^\/+|\/+$/g, '');
        const segments = cleanPath === '' ? [] : cleanPath.split('/');
        const section = (segments[0] || 'index').replace(/[^a-zA-Z0-9_-]/g, '');
        const subSegments = segments.slice(1);

        // 2. Пытаемся собрать запрошенный раздел. Если его нет — собираем раздел 'notFound' (404)
        const resolved = await this.#resolveSection(section, subSegments)
            || await this.#resolveSection('notFound', []);

        if (!resolved) return false;

        // 3. Меняем адрес в адресной строке браузера без перезагрузки вкладки
        if (pushState) {
            window.history.pushState({}, '', targetUrl.pathname + targetUrl.search + targetUrl.hash);
        }

        // 4. Подставляем собранный HTML, заголовок и стили на экран
        await this.#applyPage(resolved);
        return true;
    }

    /**
     * Загружает и собирает конкретный раздел (полная копия логики PHP SectionController).
     * Возвращает готовый объект { section, cntDir, page, contentHtml } или null, если раздел не найден.
     */
    async #resolveSection(section, subSegments)
    {
        const cntDir = `/cnt/${section}`;
        let dataUrl = '';
        let fallbackPassport = '';

        // Определяем пути по твоему двухфайловому контракту:
        // 0 сегментов -> корень раздела (cnt/index/_.json)
        // 1 сегмент -> карточка внутри раздела (cnt/news/a/123/_.json)
        if (subSegments.length === 0) {
            dataUrl = `${cntDir}/_.json`;
            fallbackPassport = `${cntDir}/_.page.json`;
        } else if (subSegments.length === 1) {
            const itemId = subSegments[0].replace(/[^a-zA-Z0-9_-]/g, '');
            dataUrl = `${cntDir}/a/${itemId}/_.json`;
            fallbackPassport = `${cntDir}/_item.page.json`;
        } else {
            return null;
        }

        // Читаем данные сущности (_.json). Если файла нет ни в сети, ни в закромах — раздела не существует
        const data = await this.#fetchJson(dataUrl);
        if (!data) return null;

        // Смотрим, указан ли в _.json кастомный паспорт "_page", иначе берём стандартный
        const passportUrl = (typeof data._page === 'string' && data._page !== '')
            ? `${data._page}.page.json`
            : fallbackPassport;

        // Склеиваем настройки по умолчанию с паспортом страницы (*.page.json)
        const passport = (await this.#fetchJson(passportUrl)) || {};
        const page = {
            layout: 'landing',
            width: 'boxed',
            title: section === 'notFound' ? '404 — Страница не найдена' : 'bobber-shell',
            description: '',
            tpl: `${cntDir}/_.html`,
            libs: [],
            ...passport
        };

        // Повторяем работу IndexSectionController: на главной подкладываем SVG логотипа в данные
        if (section === 'index') {
            data.hero = data.hero || {};
            data.hero.logoSvg = await this.#getLogoSvg();
        }

        // Скачиваем HTML-шаблон и прогоняем через твой изоморфный шаблонизатор renderTemplate
        const tplRes = await fetch(page.tpl).catch(() => null);
        const tplSource = (tplRes && tplRes.ok) ? await tplRes.text() : '';
        const contentHtml = tplSource ? renderTemplate(tplSource, data) : '';

        return { section, cntDir, page, contentHtml };
    }

    /**
     * Применяет собранную страницу к живому DOM-дереву.
     * Зачем: меняет атрибуты на <html>, заголовок вкладки, CSS раздела и содержимое <main>.
     */
    async #applyPage({ cntDir, page, contentHtml })
    {
        document.documentElement.dataset.layout = page.layout;
        document.documentElement.dataset.width = page.width;
        document.title = page.title;

        const barTitle = document.querySelector('[data-area="bar-title"]');
        if (barTitle) {
            barTitle.textContent = page.layout === 'landing' ? 'bobber-shell' : page.title;
        }

        // Удаляем CSS старого раздела и подключаем CSS нового
        this.#syncSectionStyles(cntDir, page.styles);

        // Вставляем отрендеренный HTML внутрь <main>
        const main = document.querySelector('body > main');
        if (main) {
            main.innerHTML = contentHtml;
        }

        // Прокручиваем страницу в самый верх, как при обычном переходе
        window.scrollTo({ top: 0, behavior: 'instant' });
    }

    /**
     * Подменяет <link rel="stylesheet" data-section-sheet> в <head>.
     * Зачем: чтобы стили от 404 не оставались висеть при возврате на главную, и наоборот.
     * Подключает только те файлы, которые перечислены в поле "styles" паспорта *.page.json.
     */
    #syncSectionStyles(cntDir, styles = [])
    {
        document.querySelectorAll('link[data-section-sheet]').forEach((el) => el.remove());

        const theme = this.#shell.theme.current;
        const map = {
            'base':        { href: `${cntDir}/_.css` },
            'theme-light': { href: `${cntDir}/_.theme-light.css`, theme: 'light' },
            'theme-dark':  { href: `${cntDir}/_.theme-dark.css`,  theme: 'dark' },
            'mobile':      { href: `${cntDir}/_.mobile.css`,      media: '(max-width: 500px)' },
            'tablet':      { href: `${cntDir}/_.tablet.css`,      media: '(min-width: 501px) and (max-width: 900px)' },
            'desktop':     { href: `${cntDir}/_.desktop.css`,     media: '(min-width: 901px)' }
        };

        for (const key of styles) {
            const item = map[key];
            if (!item) continue;

            const link = document.createElement('link');
            link.rel = 'stylesheet';
            link.href = item.href;
            link.dataset.sectionSheet = '';
            if (item.theme) {
                link.dataset.themeSheet = item.theme;
                link.media = (item.theme === theme) ? 'all' : 'not all';
            } else if (item.media) {
                link.media = item.media;
            }
            document.head.appendChild(link);
        }
    }

    /**
     * Безопасная скачивалка JSON: если сервер вернул 404 или упал — не кидает ошибку, а возвращает null.
     */
    async #fetchJson(url)
    {
        try {
            const res = await fetch(url);
            if (!res.ok) return null;
            return await res.json();
        } catch {
            return null;
        }
    }

    /**
     * Читает /logo.svg один раз и запоминает строку в #logoSvgCache.
     */
    async #getLogoSvg()
    {
        if (this.#logoSvgCache !== null) return this.#logoSvgCache;
        try {
            const res = await fetch('/logo.svg');
            this.#logoSvgCache = res.ok ? await res.text() : '';
        } catch {
            this.#logoSvgCache = '';
        }
        return this.#logoSvgCache;
    }

}

/**
 * КЛАСС 2: ThemeManager — управление светлой и тёмной темой.
 */
class ThemeManager {

    #storageKey = 'bobber.theme';
    #mediaDark = window.matchMedia('(prefers-color-scheme: dark)');

    constructor() {
        // Если юзер не выбирал тему руками, следим за переключением темы в самой Windows/macOS
        this.#mediaDark.addEventListener('change', () => {
            if (!localStorage.getItem(this.#storageKey)) {
                this.syncUI();
            }
        });
    }

    // Возвращает 'dark' или 'light': сначала смотрит в localStorage, иначе — в настройки ОС
    get current() {
        const saved = localStorage.getItem(this.#storageKey);
        if (saved === 'dark' || saved === 'light') return saved;
        return this.#mediaDark.matches ? 'dark' : 'light';
    }

    // Принудительно включает нужную тему: сохраняет в localStorage и переключает media у <link>
    set(theme) {
        localStorage.setItem(this.#storageKey, theme);
        document.documentElement.dataset.theme = theme;

        document.querySelectorAll('link[data-theme-sheet]').forEach((link) => {
            link.media = (link.dataset.themeSheet === theme) ? 'all' : 'not all';
        });

        this.syncUI();
    }

    // Переключает тему на противоположную (кнопка солнышко/луна в шапке)
    toggle() {
        this.set(this.current === 'dark' ? 'light' : 'dark');
    }

    // Меняет иконку и подсказку (title) на кнопке переключения темы
    syncUI() {
        const isDark = this.current === 'dark';
        document.querySelectorAll('button[name="toggle-theme"]').forEach((btn) => {
            const icon = btn.querySelector('.bi');
            if (icon) {
                icon.className = isDark ? 'bi bi-sun-fill' : 'bi bi-moon-stars';
            }
            btn.title = isDark ? 'Включить светлую тему' : 'Включить тёмную тему';
        });
    }

}

/**
 * КЛАСС 3: BobberShell — главный контроллер оболочки страницы.
 */
class BobberShell {

    constructor() {
        this.theme = new ThemeManager();
        this.router = new OfflineRouter(this);

        // Выставляем на <html> текущий режим экрана: mobile / tablet / desktop
        document.documentElement.dataset.screen = MediaEvents.getMediaMode('screen') || 'desktop';

        // Подписываемся на изменение размера окна и рассылаем кастомное событие 'shell:screen-resize'
        MediaEvents.attachConfigEvent(MediaEvents.mediaConfigs.screen, (name, event, e, { mediaMode }) => {
            document.documentElement.dataset.screen = mediaMode;
            document.dispatchEvent(new CustomEvent('shell:screen-resize', { detail: { mediaMode } }));
        });

        this.#bindEvents();
        this.theme.syncUI();
        this.#registerServiceWorker();
        this.#syncOfflineBootRoute();
    }

    /**
     * Единый обработчик кликов по всей странице (делегирование событий) + кнопки Назад/Вперёд.
     */
    #bindEvents()
    {
        document.addEventListener('click', (e) => {
            // 1. Кнопка смены темы
            const themeBtn = e.target.closest('button[name="toggle-theme"]');
            if (themeBtn) {
                this.theme.toggle();
                return;
            }

            // 2. Кнопка открытия/закрытия выдвижного меню в шапке
            const navBtn = e.target.closest('button[name="toggle-nav"]');
            if (navBtn) {
                const header = navBtn.closest('header');
                const isOpen = header.classList.toggle('is-nav-open');
                navBtn.setAttribute('aria-expanded', String(isOpen));
                return;
            }

            // 3. Кнопка открытия/закрытия боковой панели (aside) на мобилке/планшете
            const asideBtn = e.target.closest('button[name="toggle-aside"]');
            if (asideBtn) {
                const side = asideBtn.dataset.side || 'left';
                const aside = document.querySelector(`aside[data-side="${side}"]`);
                aside?.classList.toggle('is-open');
                return;
            }

            // 4. Клик мимо шапки — автоматически закрываем открытую шторку меню
            const openHeader = document.querySelector('header.is-nav-open');
            if (openHeader && !e.target.closest('header')) {
                openHeader.classList.remove('is-nav-open');
                openHeader.querySelector('button[name="toggle-nav"]')?.setAttribute('aria-expanded', 'false');
            }

            // 5. Клик по обычной внутренней ссылке — перехватываем и переходим через OfflineRouter
            const link = e.target.closest('a[href]');
            if (link && this.#isInternalNavLink(link, e)) {
                e.preventDefault();
                openHeader?.classList.remove('is-nav-open');
                openHeader?.querySelector('button[name="toggle-nav"]')?.setAttribute('aria-expanded', 'false');
                this.router.navigate(link.href, true);
            }
        });

        // Когда юзер нажимает стрелки «Назад» или «Вперёд» в браузере — отрисовываем страницу из истории
        window.addEventListener('popstate', () => {
            this.router.navigate(window.location.href, false);
        });
    }

    /**
     * Проверяет, нужно ли перехватывать клик по ссылке нашим роутером.
     * Не трогает: клик колёсиком/с Ctrl, внешние сайты, target="_blank", скачивание файлов и /admin.
     */
    #isInternalNavLink(link, e)
    {
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return false;
        if (link.target && link.target !== '_self') return false;
        if (link.hasAttribute('download')) return false;
        const url = new URL(link.href, window.location.origin);
        if (url.origin !== window.location.origin) return false;
        if (url.pathname.startsWith('/admin')) return false;
        return true;
    }

    /**
     * Регистрирует файл /sw.js в браузере (работает только по HTTPS или на localhost).
     */
    #registerServiceWorker()
    {
        if ('serviceWorker' in navigator && window.isSecureContext) {
            navigator.serviceWorker.register('/sw.js').catch(() => {});
        }
    }

    /**
     * Срабатывает один раз при загрузке страницы.
     * Зачем: если юзер открыл /9999/ в оффлайне, sw.js подсунул ему HTML от главной страницы ('/').
     * Этот метод замечает подмену (адрес не '/', а внутри нарисован hero главной) и тут же
     * перерисовывает реальный URL из адресной строки.
     */
    #syncOfflineBootRoute()
    {
        if (window.location.pathname === '/') return;
        const nav = performance.getEntriesByType('navigation').at(0);
        const isOfflineFallback = nav && nav.responseStatus === 200 && document.querySelector('[data-area="hero"]');
        if (isOfflineFallback || !navigator.onLine) {
            this.router.navigate(window.location.href, false);
        }
    }

}

window.bobberShell = new BobberShell();

export { BobberShell, ThemeManager, OfflineRouter };

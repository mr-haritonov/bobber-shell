import { MediaEvents } from '/lib/bobber/utils/mediaEvents.js';

class ThemeManager {

    #storageKey = 'bobber.theme';
    #mediaDark = window.matchMedia('(prefers-color-scheme: dark)');

    constructor() {
        this.#mediaDark.addEventListener('change', () => {
            if (!localStorage.getItem(this.#storageKey)) {
                this.syncUI();
            }
        });
    }

    get current() {
        const saved = localStorage.getItem(this.#storageKey);
        if (saved === 'dark' || saved === 'light') return saved;
        return this.#mediaDark.matches ? 'dark' : 'light';
    }

    set(theme) {
        localStorage.setItem(this.#storageKey, theme);
        document.documentElement.dataset.theme = theme;

        document.querySelectorAll('link[data-theme-sheet]').forEach((link) => {
            link.media = (link.dataset.themeSheet === theme) ? 'all' : 'not all';
        });

        this.syncUI();
    }

    toggle() {
        this.set(this.current === 'dark' ? 'light' : 'dark');
    }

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

class BobberShell {

    constructor() {
        this.theme = new ThemeManager();

        document.documentElement.dataset.screen = MediaEvents.getMediaMode('screen') || 'desktop';

        MediaEvents.attachConfigEvent(MediaEvents.mediaConfigs.screen, (name, event, e, { mediaMode }) => {
            document.documentElement.dataset.screen = mediaMode;
            document.dispatchEvent(new CustomEvent('shell:screen-resize', { detail: { mediaMode } }));
        });

        this.#bindEvents();
        this.theme.syncUI();
    }

    #bindEvents()
    {
        document.addEventListener('click', (e) => {
            const themeBtn = e.target.closest('button[name="toggle-theme"]');
            if (themeBtn) {
                this.theme.toggle();
                return;
            }

            const navBtn = e.target.closest('button[name="toggle-nav"]');
            if (navBtn) {
                const header = navBtn.closest('header');
                const isOpen = header.classList.toggle('is-nav-open');
                navBtn.setAttribute('aria-expanded', String(isOpen));
                return;
            }

            const asideBtn = e.target.closest('button[name="toggle-aside"]');
            if (asideBtn) {
                const side = asideBtn.dataset.side || 'left';
                const aside = document.querySelector(`aside[data-side="${side}"]`);
                aside?.classList.toggle('is-open');
                return;
            }

            const openHeader = document.querySelector('header.is-nav-open');
            if (openHeader && !e.target.closest('header')) {
                openHeader.classList.remove('is-nav-open');
                openHeader.querySelector('button[name="toggle-nav"]')?.setAttribute('aria-expanded', 'false');
            }
        });
    }

}

window.bobberShell = new BobberShell();

export { BobberShell, ThemeManager };

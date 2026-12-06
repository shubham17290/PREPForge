// Server-safe pre-hydration init scripts.
// Must live outside `"use client"` modules so Server Components (app/layout.tsx)
// receive the literal script strings rather than client-reference proxies.

export const THEME_STORAGE_KEY = "prepforge-theme";
export const SIDEBAR_COLLAPSE_KEY = "prepforge-sidebar-collapsed";

/** Browser UI colour (address bar / PWA chrome) per theme. */
export const THEME_COLORS = { dark: "#000000", light: "#FFFFFF" } as const;

export const THEME_INIT_SCRIPT = `(function(){var t="dark";try{t=localStorage.getItem("${THEME_STORAGE_KEY}");if(t!=="light"&&t!=="dark"){t="dark";}}catch(e){t="dark";}document.documentElement.dataset.theme=t;var c=t==="light"?"${THEME_COLORS.light}":"${THEME_COLORS.dark}";function s(){var m=document.querySelector('meta[name="theme-color"]');if(m){m.setAttribute("content",c);}}s();document.addEventListener("DOMContentLoaded",s);})();`;

export const SIDEBAR_INIT_SCRIPT = `(function(){try{if(localStorage.getItem("${SIDEBAR_COLLAPSE_KEY}")==="1"){document.documentElement.dataset.sidebar="collapsed";}}catch(e){}})();`;

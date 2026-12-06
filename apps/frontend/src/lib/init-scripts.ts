// Server-safe pre-hydration init scripts.
// Must live outside `"use client"` modules so Server Components (app/layout.tsx)
// receive the literal script strings rather than client-reference proxies.

export const THEME_STORAGE_KEY = "prepforge-theme";
export const SIDEBAR_COLLAPSE_KEY = "prepforge-sidebar-collapsed";

export const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_STORAGE_KEY}");if(t!=="light"&&t!=="dark"){t="dark";}document.documentElement.dataset.theme=t;}catch(e){document.documentElement.dataset.theme="dark";}})();`;

export const SIDEBAR_INIT_SCRIPT = `(function(){try{if(localStorage.getItem("${SIDEBAR_COLLAPSE_KEY}")==="1"){document.documentElement.dataset.sidebar="collapsed";}}catch(e){}})();`;

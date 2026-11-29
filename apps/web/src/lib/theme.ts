export type Theme = "light" | "dark";

export const THEME_KEY = "tv-theme";

/** Buyers check on the dark counter; the seller app is light paper. A stored choice beats both. */
export function defaultTheme(pathname: string): Theme {
  return pathname === "/sell" || pathname.startsWith("/sell/") ? "light" : "dark";
}

/** Runs before paint, so the page never flashes the wrong theme. Keep in step with `defaultTheme`. */
export const themeScript = `(function(){try{var t=localStorage.getItem('${THEME_KEY}');var p=location.pathname;if(t!=='light'&&t!=='dark'){t=(p==='/sell'||p.indexOf('/sell/')===0)?'light':'dark';}document.documentElement.setAttribute('data-theme',t);}catch(e){}})();`;

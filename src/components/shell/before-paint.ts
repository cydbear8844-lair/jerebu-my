import { LANGUAGE_KEY, MOTION_KEY, PLACE_KEY, THEME_KEY, WIND_KEY } from "@/lib/storage-keys";

const quote = (value: string) => JSON.stringify(value);

/**
 * Runs in <head> before the first paint, so it is plain JavaScript and cannot throw.
 * It sets data-theme (always light or dark) and color-scheme, and marks a place that
 * looks stored with data-place. Strict checking of the place stays in parseStoredPlace.
 * The page arrives in English, so for Malay it sets data-language, which hides the text until
 * the page is in Malay. Without the page's own code, the English page comes after five seconds.
 * It marks a page whose movement was paused with data-motion, as useMotion does.
 * It sets data-loaded once the page has loaded, for a scroll that must not be smooth before that.
 */
export const BEFORE_PAINT = [
  "(function(){",
  "var d=document.documentElement,c=null,p=null,l=null,m=false;",
  `try{c=localStorage.getItem(${quote(THEME_KEY)});p=localStorage.getItem(${quote(PLACE_KEY)});l=localStorage.getItem(${quote(LANGUAGE_KEY)})}catch(e){}`,
  'try{m=window.matchMedia("(prefers-color-scheme: dark)").matches}catch(e){}',
  'var t=c==="light"||c==="dark"?c:m?"dark":"light";',
  'try{d.setAttribute("data-theme",t);d.style.colorScheme=t}catch(e){}',
  'try{var v=JSON.parse(p);if(v&&typeof v.regionId==="string"&&(v.kind==="region"||v.kind==="near-me"||v.kind==="station"))d.setAttribute("data-place","stored")}catch(e){}',
  'if(l==="bm"){d.lang="ms";d.setAttribute("data-language","unread");setTimeout(function(){if(d.getAttribute("data-language")==="unread"){d.removeAttribute("data-language");d.lang="en"}},5000)}',
  `try{var s=localStorage,k=s.getItem(${quote(MOTION_KEY)});if(k?k==="paused":JSON.parse(s.getItem(${quote(WIND_KEY)})).paused===true)d.setAttribute("data-motion","still")}catch(e){}`,
  'addEventListener("load",function(){d.setAttribute("data-loaded","")});',
  "})();",
].join("");

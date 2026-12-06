// Who is looking at the site, for the public pages (which are cached and the same for everyone).
// Sign-in sets a small readable cookie with the owner's handle; a script in <head> turns it into CSS
// that picks out "your" rows, lines and squads on every page before the first paint. It only changes how
// the page looks to that person; anything that matters is still checked by the database.
//
// The admin can switch between their own view (highlights) and the admin view (no highlights, admin
// reminders instead). The choice is a second cookie, set in the browser.

export const WHO = "sic_who";     // {"h":"Firi","a":1}: set at sign-in, cleared at sign-out
export const VIEW = "sic_view";   // "admin" | "owner": the admin's choice (default "admin")

export type Viewer = { handle: string; admin: boolean; mode: "owner" | "admin" };

const SAFE = /^[A-Za-z0-9 _-]{1,30}$/;

export function parseViewer(who: string | undefined, view: string | undefined): Viewer | null {
  if (!who) return null;
  try {
    const v = JSON.parse(decodeURIComponent(who)) as { h?: string; a?: number };
    if (!v.h || !SAFE.test(v.h)) return null;
    const admin = v.a === 1;
    return { handle: v.h, admin, mode: admin && view !== "owner" ? "admin" : "owner" };
  } catch {
    return null;
  }
}

/** The cookie's value as the server sets it. Next.js URL-encodes cookie values itself, so this stays plain JSON. */
export const whoValue = (handle: string, admin: boolean) => JSON.stringify({ h: handle, a: admin ? 1 : 0 });

/** "Your" styles. ME is replaced with the handle. Kept here so the head script and the view switch share them. */
const MINE_CSS = `
.standings .row[data-owner="ME"]{background:color-mix(in srgb,var(--field) 7%,var(--surface))}
.standings .row[data-owner="ME"]::before{width:6px}
.standings .row[data-owner="ME"] .owner-name::after,.squad[data-owner="ME"] .owner-name::after{content:"You";margin-left:8px;padding:1px 7px;border-radius:999px;font-size:11px;font-weight:700;vertical-align:2px;color:#fff;background:var(--field)}
.race-line[data-owner="ME"]{stroke-width:3.5}
svg:has(.race-line[data-owner="ME"]) .race-line:not([data-owner="ME"]){opacity:.5}
.end-label[data-owner="ME"]{fill:var(--ink);font-weight:700}
.squad[data-owner="ME"]{order:-1;border-color:var(--owner);box-shadow:inset 0 0 0 1px var(--owner)}
tr[data-owner="ME"]>th:first-child{box-shadow:inset 4px 0 var(--owner);font-weight:700}
.table.compare th[data-owner="ME"]{box-shadow:inset 0 -3px var(--owner)}
.sc-owner[data-owner="ME"]{border-color:var(--owner);box-shadow:inset 0 0 0 1px var(--owner)}
`;

export function mineCss(handle: string): string {
  return SAFE.test(handle) ? MINE_CSS.replaceAll("ME", handle) : "";
}

/** Runs in <head> before paint, and again (window.__sicViewer) when the admin switches view. */
export const HEAD_SCRIPT = `(function(){
var SAFE=${SAFE.toString()},CSS=${JSON.stringify(MINE_CSS)};
function get(n){var m=document.cookie.match(new RegExp("(?:^|; )"+n+"=([^;]*)"));return m?m[1]:undefined}
window.__sicViewer=function(){
  var v=null;try{var w=get("${WHO}");if(w){v=JSON.parse(decodeURIComponent(w));}}catch(e){}
  var el=document.getElementById("sic-mine");
  var on=v&&v.h&&SAFE.test(v.h)&&!(v.a===1&&get("${VIEW}")!=="owner");
  if(!on){if(el)el.remove();document.documentElement.removeAttribute("data-me");return}
  if(!el){el=document.createElement("style");el.id="sic-mine";document.head.appendChild(el)}
  el.textContent=CSS.split("ME").join(v.h);document.documentElement.setAttribute("data-me",v.h);
};
window.__sicViewer();
})();`;

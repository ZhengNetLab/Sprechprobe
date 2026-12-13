// Visitor statistics with GoatCounter (https://www.goatcounter.com): no
// cookies, nothing stored on the phone, no personal data. Each screen the app
// shows counts as one page view, under its route (e.g. /p/nicos-weg-a1).
//
// Only the published site counts (not npm run dev / npm run preview), and
// nothing is sent while GOATCOUNTER_CODE is empty.

/** The site code from goatcounter.com: the "xyz" in https://xyz.goatcounter.com. */
const GOATCOUNTER_CODE: string = 'sprechprobe';

const enabled =
  GOATCOUNTER_CODE !== '' && import.meta.env.PROD && location.hostname === 'zhengnetlab.github.io';

let lastPath = '';
let referrer = document.referrer; // only the first view of a visit has one

/** Counts a view of `route` (the URL hash without '#'). Offline views are simply not counted. */
export function countView(route: string): void {
  if (!enabled || route === lastPath) return;
  lastPath = route;
  const params = new URLSearchParams({
    p: route,
    t: document.title,
    r: referrer,
    s: String(window.screen.width),
    rnd: Math.random().toString(36).slice(2, 7),
  });
  referrer = '';
  if (navigator.webdriver) params.set('b', '150'); // automated browser: GoatCounter skips it
  const url = `https://${GOATCOUNTER_CODE}.goatcounter.com/count?${params}`;
  if (!navigator.sendBeacon?.(url)) new Image().src = url;
}

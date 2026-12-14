/**
 * Google AdSense for videomaker.codelove.in — same publisher as codelove.in. Leave empty to turn ads off.
 * Only the site-wide tag + verification meta are added (what AdSense review needs); no ad units are placed
 * by hand, and the tag is not loaded on the editor page so it can never get in the way of the canvas.
 */
// Off while this site runs AdMaven (lib/admaven.ts): Google doesn't allow AdSense on pages with a popunder, and a violation
// would count against codelove.in's account. To go back, switch AdMaven off first, then put "ca-pub-1282068947061740" here.
export const ADSENSE_CLIENT: string = "";

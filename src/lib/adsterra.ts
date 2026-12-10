/**
 * Adsterra banner ads (publisher account "gowthamcodelove", website id 6262404).
 *
 * Only banners we place by hand: no popunder, social bar or smartlink, so nothing opens on a click
 * and nothing floats over the page. Each ad runs inside its own frame (see components/AdSlot.tsx),
 * which keeps it in its box and stops it from redirecting the page.
 *
 * To turn every ad off, set `enabled` to false. To take ads off one spot, delete that <AdSlot />.
 * Ads show inside UTubeFlow's Video Maker page too (?embed=utubeflow); never in other sites' frames or with ?ads=off.
 */
export const ADSTERRA = {
  enabled: true,
  /** Ad unit keys from Adsterra → Websites → videomaker.codelove.in → GET CODE. */
  banners: {
    "300x250": "5aeca521985ee5bf3bc1bbf872099ee8", // unit 32729454
    "728x90": "224a1cbd0bcb00e08816d880765f0548", // unit 32729455
    "320x50": "f3ee5fb908a6c0121939d6851f42ae8f", // unit 32729456
    /** Tall banner for the editor's narrow side column. Empty until the unit is made in Adsterra. */
    "160x600": "",
  },
  bannerHost: "https://bauval.org/22/",
  /** Native Banner, unit 32729453. */
  native: "b9a81cd82978c4db2a408525f1b4659f",
  nativeHost: "https://bauval.org/21/",
} as const;

export type BannerSize = keyof typeof ADSTERRA.banners;

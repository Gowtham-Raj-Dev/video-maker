import type { LanguageId } from "./types";
import type { LineVoice } from "./voice";

interface DemoManifest {
  languages?: LanguageId[];
}

interface DemoSliceMeta {
  rate: number;
  slices: Array<{ offset: number; length: number }>;
}

const voiceCache = new Map<LanguageId, LineVoice[]>();
let manifestCache: LanguageId[] | null = null;

function wavBytesToInt16(buf: ArrayBuffer): Int16Array {
  const bytes = new Uint8Array(buf);
  const view = new DataView(buf);
  const tag = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));
  let from = 44;
  let end = bytes.length;
  if (bytes.length > 44 && tag(0) === "RIFF") {
    for (let at = 12; at + 8 <= bytes.length; ) {
      const size = view.getUint32(at + 4, true);
      if (tag(at) === "data") {
        from = at + 8;
        end = Math.min(bytes.length, from + size);
        break;
      }
      at += 8 + size + (size & 1);
    }
  }
  const out = new Int16Array(Math.floor((end - from) / 2));
  for (let i = 0; i < out.length; i++) out[i] = view.getInt16(from + i * 2, true);
  return out;
}

export async function fetchDemoManifest(): Promise<LanguageId[]> {
  if (manifestCache) return manifestCache;
  try {
    const res = await fetch("/demos/manifest.json");
    if (!res.ok) return [];
    const data = (await res.json()) as DemoManifest;
    manifestCache = Array.isArray(data.languages) ? data.languages : [];
    return manifestCache;
  } catch {
    return [];
  }
}

export async function fetchDemoVoices(lang: LanguageId): Promise<LineVoice[] | null> {
  const hit = voiceCache.get(lang);
  if (hit) return hit;
  try {
    const [metaRes, wavRes] = await Promise.all([
      fetch(`/demos/${lang}.json`),
      fetch(`/demos/${lang}.wav`),
    ]);
    if (!metaRes.ok || !wavRes.ok) return null;
    const meta = (await metaRes.json()) as DemoSliceMeta;
    const pcm = wavBytesToInt16(await wavRes.arrayBuffer());
    const parts = meta.slices.map((s) => {
      const slice = new Float32Array(s.length);
      for (let i = 0; i < s.length; i++) slice[i] = (pcm[s.offset + i] ?? 0) / 32768;
      return { samples: slice, rate: meta.rate || 24000 };
    });
    voiceCache.set(lang, parts);
    return parts;
  } catch {
    return null;
  }
}

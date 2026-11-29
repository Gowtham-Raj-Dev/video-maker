import { defaultProject, parseScript, syncCast } from "./script";
import type { Project } from "./types";

/**
 * What stays in this browser between visits:
 * - All created/made video projects in `localStorage` (`videomaker.projects.v1`)
 * - The active project id (`videomaker.activeId.v1`)
 * - Gemini API keys (`videomaker.keys.v1`)
 * - Recorded voices, custom media, timeline clips, and exported MP4 blobs in IndexedDB.
 */

const LEGACY_PROJECT_KEY = "videomaker.project.v1";
const PROJECTS_KEY = "videomaker.projects.v1";
const ACTIVE_ID_KEY = "videomaker.activeId.v1";
const KEYS_KEY = "videomaker.keys.v1";

export interface SavedVideoProject {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  project: Project;
  duration: number;
  /** Compact JPEG preview thumbnail stored in localStorage. */
  thumbnail?: string;
  lastExport?: {
    exportedAt: number;
    ext: string;
    size: number;
    quality: number;
    fps: number;
    silent: boolean;
  };
}

export function newProjectId(): string {
  return `vid_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function normalizeProject(raw: Partial<Project> | null | undefined): Project {
  const base = defaultProject();
  if (!raw || typeof raw.script !== "string") return base;
  const merged: Project = { ...base, ...raw };
  return {
    ...merged,
    singleCamera: merged.singleCamera ?? true,
    filter: merged.filter ?? "none",
    badge: merged.badge ?? "",
    clips: merged.clips ?? {},
    cast: syncCast(parseScript(merged.script).lines, merged.cast ?? []),
  };
}

function writeProjectsStorage(list: SavedVideoProject[]) {
  try {
    localStorage.setItem(PROJECTS_KEY, JSON.stringify(list));
  } catch {
    // If localStorage quota is tight because of thumbnails, drop thumbnails from older projects first.
    const trimmed = list.map((item, idx) => (idx > 0 ? { ...item, thumbnail: undefined } : item));
    try {
      localStorage.setItem(PROJECTS_KEY, JSON.stringify(trimmed));
    } catch {
      const bare = list.map((item) => ({ ...item, thumbnail: undefined }));
      try {
        localStorage.setItem(PROJECTS_KEY, JSON.stringify(bare));
      } catch {
        // Storage completely full or blocked.
      }
    }
  }
}

export function loadProjectsList(): SavedVideoProject[] {
  try {
    const raw = JSON.parse(localStorage.getItem(PROJECTS_KEY) ?? "null") as SavedVideoProject[] | null;
    if (Array.isArray(raw) && raw.length > 0) {
      return raw.map((item) => ({
        ...item,
        id: item.id || newProjectId(),
        title: item.title || item.project?.title || "Untitled video",
        createdAt: item.createdAt || Date.now(),
        updatedAt: item.updatedAt || Date.now(),
        duration: item.duration || 0,
        project: normalizeProject(item.project),
      }));
    }
    // Migrate legacy single-project save if present.
    const legacy = JSON.parse(localStorage.getItem(LEGACY_PROJECT_KEY) ?? "null") as Partial<Project> | null;
    if (legacy && typeof legacy.script === "string") {
      const proj = normalizeProject(legacy);
      const migrated: SavedVideoProject = {
        id: newProjectId(),
        title: proj.title || "My first video",
        createdAt: Date.now(),
        updatedAt: Date.now(),
        duration: 12,
        project: proj,
      };
      writeProjectsStorage([migrated]);
      localStorage.setItem(ACTIVE_ID_KEY, migrated.id);
      return [migrated];
    }
  } catch {
    // Broken save: start fresh.
  }
  const initialProj = defaultProject();
  const initial: SavedVideoProject = {
    id: newProjectId(),
    title: initialProj.title || "Untitled video",
    createdAt: Date.now(),
    updatedAt: Date.now(),
    duration: 12,
    project: initialProj,
  };
  writeProjectsStorage([initial]);
  setActiveProjectId(initial.id);
  return [initial];
}

export function getActiveProjectId(): string {
  try {
    return localStorage.getItem(ACTIVE_ID_KEY) ?? "";
  } catch {
    return "";
  }
}

export function setActiveProjectId(id: string) {
  try {
    localStorage.setItem(ACTIVE_ID_KEY, id);
  } catch {
    // Ignored.
  }
}

export function upsertProjectRecord(record: SavedVideoProject): SavedVideoProject[] {
  const list = loadProjectsList();
  const idx = list.findIndex((p) => p.id === record.id);
  // Update existing projects in-place so clicking or editing never jumps cards around in My Videos.
  const next = idx >= 0 ? list.map((p, i) => (i === idx ? record : p)) : [record, ...list];
  writeProjectsStorage(next);
  try {
    localStorage.setItem(LEGACY_PROJECT_KEY, JSON.stringify(record.project));
  } catch {
    // Optional legacy mirror.
  }
  return next;
}

export function createNewProjectRecord(project: Project, duration = 0): { record: SavedVideoProject; list: SavedVideoProject[] } {
  const now = Date.now();
  const record: SavedVideoProject = {
    id: newProjectId(),
    title: project.title || "Untitled video",
    createdAt: now,
    updatedAt: now,
    duration,
    project: normalizeProject(project),
  };
  const list = upsertProjectRecord(record);
  setActiveProjectId(record.id);
  return { record, list };
}

export function deleteProjectRecord(id: string): SavedVideoProject[] {
  const list = loadProjectsList().filter((p) => p.id !== id);
  void deleteExportedVideo(id);
  if (list.length === 0) {
    const fresh = defaultProject();
    const record: SavedVideoProject = {
      id: newProjectId(),
      title: fresh.title || "Untitled video",
      createdAt: Date.now(),
      updatedAt: Date.now(),
      duration: 12,
      project: fresh,
    };
    writeProjectsStorage([record]);
    setActiveProjectId(record.id);
    return [record];
  }
  writeProjectsStorage(list);
  if (getActiveProjectId() === id) setActiveProjectId(list[0].id);
  return list;
}

export function loadProject(): Project {
  const list = loadProjectsList();
  const activeId = getActiveProjectId();
  return (list.find((p) => p.id === activeId) ?? list[0]).project;
}

export function saveProject(project: Project, projectId?: string, duration?: number, thumbnail?: string) {
  const list = loadProjectsList();
  const id = projectId || getActiveProjectId() || list[0]?.id || newProjectId();
  const existing = list.find((p) => p.id === id);
  upsertProjectRecord({
    id,
    title: project.title || existing?.title || "Untitled video",
    createdAt: existing?.createdAt ?? Date.now(),
    updatedAt: Date.now(),
    duration: duration ?? existing?.duration ?? 0,
    thumbnail: thumbnail ?? existing?.thumbnail,
    lastExport: existing?.lastExport,
    project,
  });
}

export function loadKeys(): string {
  try {
    return localStorage.getItem(KEYS_KEY) ?? "";
  } catch {
    return "";
  }
}

export function saveKeys(keys: string) {
  try {
    if (keys.trim()) localStorage.setItem(KEYS_KEY, keys);
    else localStorage.removeItem(KEYS_KEY);
  } catch {
    // Not remembered.
  }
}

// ─── IndexedDB (voices, user media, timeline clips, and rendered MP4 exports) ─

export interface SavedVoice {
  rate: number;
  parts: Float32Array[];
}

let dbPromise: Promise<IDBDatabase> | null = null;

function db(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const open = indexedDB.open("videomaker", 3);
    open.onupgradeneeded = () => {
      const names = open.result.objectStoreNames;
      if (!names.contains("voice")) open.result.createObjectStore("voice");
      if (!names.contains("media")) open.result.createObjectStore("media");
      if (!names.contains("clips")) open.result.createObjectStore("clips");
      if (!names.contains("exports")) open.result.createObjectStore("exports");
    };
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  return dbPromise;
}

export async function voiceKey(parts: string[]): Promise<string> {
  const data = new TextEncoder().encode(parts.join("\u0001"));
  if (!crypto.subtle) {
    let h = 5381;
    for (const b of data) h = ((h << 5) + h + b) | 0;
    return `h${h}-${data.length}`;
  }
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function getVoice(key: string): Promise<SavedVoice | null> {
  try {
    const store = (await db()).transaction("voice").objectStore("voice");
    return await new Promise((resolve) => {
      const req = store.get(key);
      req.onsuccess = () => resolve((req.result as SavedVoice | undefined) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function putVoice(key: string, voice: SavedVoice) {
  try {
    const tx = (await db()).transaction("voice", "readwrite");
    tx.objectStore("voice").put(voice, key);
  } catch {
    // Not saved.
  }
}

export type MediaKind = "picture" | "music" | "video";
export interface SavedMedia {
  name: string;
  blob: Blob;
}

export async function putMedia(kind: MediaKind, media: SavedMedia | null, projectId?: string) {
  const key = projectId ? `${projectId}:${kind}` : kind;
  try {
    const store = (await db()).transaction("media", "readwrite").objectStore("media");
    if (media) store.put(media, key);
    else store.delete(key);
  } catch {
    // Not kept.
  }
}

export async function getMedia(kind: MediaKind, projectId?: string): Promise<SavedMedia | null> {
  try {
    const store = (await db()).transaction("media").objectStore("media");
    if (projectId) {
      const scoped = await new Promise<SavedMedia | null>((resolve) => {
        const req = store.get(`${projectId}:${kind}`);
        req.onsuccess = () => resolve((req.result as SavedMedia | undefined) ?? null);
        req.onerror = () => resolve(null);
      });
      if (scoped) return scoped;
    }
    return await new Promise((resolve) => {
      const req = store.get(kind);
      req.onsuccess = () => resolve((req.result as SavedMedia | undefined) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function putClipMedia(clipId: string, media: SavedMedia | null) {
  try {
    const store = (await db()).transaction("clips", "readwrite").objectStore("clips");
    if (media) store.put(media, clipId);
    else store.delete(clipId);
  } catch {
    // Ignored.
  }
}

export async function getClipMedia(clipId: string): Promise<SavedMedia | null> {
  try {
    const store = (await db()).transaction("clips").objectStore("clips");
    return await new Promise((resolve) => {
      const req = store.get(clipId);
      req.onsuccess = () => resolve((req.result as SavedMedia | undefined) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export interface SavedExport {
  blob: Blob;
  ext: string;
  exportedAt: number;
}

export async function putExportedVideo(projectId: string, data: SavedExport) {
  try {
    const store = (await db()).transaction("exports", "readwrite").objectStore("exports");
    store.put(data, projectId);
  } catch {
    // Ignored.
  }
}

export async function getExportedVideo(projectId: string): Promise<SavedExport | null> {
  try {
    const store = (await db()).transaction("exports").objectStore("exports");
    return await new Promise((resolve) => {
      const req = store.get(projectId);
      req.onsuccess = () => resolve((req.result as SavedExport | undefined) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function deleteExportedVideo(projectId: string) {
  try {
    const store = (await db()).transaction("exports", "readwrite").objectStore("exports");
    store.delete(projectId);
  } catch {
    // Ignored.
  }
}

export async function clearVoices() {
  try {
    (await db()).transaction("voice", "readwrite").objectStore("voice").clear();
  } catch {
    // Nothing to clear.
  }
}

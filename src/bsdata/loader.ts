/**
 * Fetches army data in the BattleScribe format (as used by BattleScribe and
 * New Recruit) from GitHub repositories, caches the files in IndexedDB and
 * turns them into `RawDataFile`s.
 */
import { createStore, get, set, del, keys } from 'idb-keyval';
import type { RawDataFile } from './types';
import { xmlToBsJson } from './xml';

export interface DataSource {
  /** GitHub "owner/repo" */
  repo: string;
  branch: string;
  /** Folder within the repository that holds the data files (default: the top level). */
  path?: string;
  label: string;
  /** Attribution the data's licence asks for, shown wherever the source is named. */
  credit?: string;
  /** Short note shown under the source, e.g. that it is no longer available. */
  note?: string;
}

export const KNOWN_SOURCES: DataSource[] = [
  {
    repo: 'wn-mitch/40kdc-data',
    branch: 'main',
    path: 'bsdata/json',
    label: 'Warhammer 40,000 — 11th Edition (40kdc-data, community)',
    credit: 'Army data from 40kdc-data by Alpaca Software (github.com/wn-mitch/40kdc-data), licensed CC BY 4.0. Ability text is the project’s own wording, not official rules text.',
  },
  {
    repo: 'BSData/wh40k-11e',
    branch: 'main',
    label: 'Warhammer 40,000 — 11th Edition (BSData)',
    note: 'Removed from GitHub in November 2026. Only files already on this device can be used.',
  },
  {
    repo: 'BSData/wh40k-10e',
    branch: 'main',
    label: 'Warhammer 40,000 — 10th Edition (BSData, legacy)',
    note: 'Removed from GitHub in November 2026. Only files already on this device can be used.',
  },
];

/** The same source? (repository, branch and folder all match) */
export function sameSource(a: Pick<DataSource, 'repo' | 'branch' | 'path'>, b: Pick<DataSource, 'repo' | 'branch' | 'path'>) {
  return a.repo === b.repo && a.branch === b.branch && (a.path ?? '') === (b.path ?? '');
}

/** Full details for a source a roster was built from (label and credit for known sources). */
export function resolveSource(ref: { repo: string; branch: string; path?: string }, custom: DataSource[] = []): DataSource {
  return [...KNOWN_SOURCES, ...custom].find((s) => sameSource(s, ref)) ?? { ...ref, label: ref.path ? `${ref.repo}/${ref.path}` : ref.repo };
}

/** Display form, e.g. "wn-mitch/40kdc-data/bsdata/json (main)". */
export function sourceLocation(src: DataSource) {
  return `github.com/${src.repo}${src.path ? `/${src.path}` : ''} (${src.branch})`;
}

export interface RepoFile {
  name: string;
  /** Size in bytes, when known. */
  size?: number;
  /** Git blob SHA, used to detect updates. */
  sha?: string;
}

export interface CatalogueSummary {
  file: string;
  id: string;
  name: string;
  library: boolean;
  revision?: string | number;
}

const store = typeof indexedDB !== 'undefined' ? createStore('muster-bsdata', 'files') : undefined;

const DATA_EXT = /\.(json|gst|cat)$/i;

function sourceKey(src: DataSource) {
  // Sources without a folder keep their original key, so existing caches still match.
  return `${src.repo}@${src.branch}${src.path ? `:${src.path}` : ''}`;
}

/** The repository could not be found (deleted, renamed, made private or taken down). */
export class SourceUnavailableError extends Error {
  constructor(readonly repo: string) {
    super(
      `The data source "${repo}" is no longer available on GitHub. It may have been removed, renamed or made private. ` +
        'Lists and games saved on this device are safe, and factions you have opened before on this device still work offline.',
    );
    this.name = 'SourceUnavailableError';
  }
}

/** The device could not reach the internet at all. */
export class OfflineError extends Error {
  constructor(repo: string) {
    super(`Could not reach GitHub to load "${repo}". Check your internet connection. Factions you have opened before on this device still work offline.`);
    this.name = 'OfflineError';
  }
}

/** List the data files in a repo. Tries the GitHub API, then jsDelivr. */
export async function listRepoFiles(src: DataSource): Promise<RepoFile[]> {
  const errors: string[] = [];
  const statuses: number[] = [];
  let networkFailures = 0;
  const get = async (url: string, init?: RequestInit) => {
    try {
      return await fetch(url, init);
    } catch (e) {
      networkFailures++;
      throw e;
    }
  };
  try {
    const folder = src.path ? `/${src.path.split('/').map(encodeURIComponent).join('/')}` : '';
    const res = await get(`https://api.github.com/repos/${src.repo}/contents${folder}?ref=${encodeURIComponent(src.branch)}`, {
      headers: { Accept: 'application/vnd.github+json' },
    });
    if (!res.ok) {
      statuses.push(res.status);
      throw new Error(`GitHub API ${res.status}`);
    }
    const json = (await res.json()) as { name: string; type: string; size: number; sha: string }[];
    return json
      .filter((f) => f.type === 'file' && DATA_EXT.test(f.name))
      .map((f) => ({ name: f.name, size: f.size, sha: f.sha }));
  } catch (e) {
    errors.push(String(e));
  }
  try {
    const res = await get(`https://data.jsdelivr.com/v1/packages/gh/${src.repo}@${src.branch}?structure=flat`);
    if (!res.ok) {
      statuses.push(res.status);
      throw new Error(`jsDelivr ${res.status}`);
    }
    const json = (await res.json()) as { files: { name: string; size: number; hash?: string }[] };
    const prefix = src.path ? `${src.path.replace(/^\/+|\/+$/g, '')}/` : '';
    return json.files
      .map((f) => ({ name: f.name.replace(/^\//, ''), size: f.size, sha: f.hash }))
      .filter((f) => f.name.startsWith(prefix))
      .map((f) => ({ ...f, name: f.name.slice(prefix.length) }))
      .filter((f) => !f.name.includes('/') && DATA_EXT.test(f.name));
  } catch (e) {
    errors.push(String(e));
  }
  if (networkFailures === 2) throw new OfflineError(src.repo);
  // GitHub answers 404 for repositories that no longer exist (or are private).
  if (statuses[0] === 404) throw new SourceUnavailableError(src.repo);
  throw new Error(`Could not list files for ${src.repo}: ${errors.join('; ')}`);
}

function rawUrl(src: DataSource, file: string) {
  const parts = [...(src.path ? src.path.split('/') : []), ...file.split('/')].filter(Boolean);
  return `https://raw.githubusercontent.com/${src.repo}/${src.branch}/${parts.map(encodeURIComponent).join('/')}`;
}

/** Parse a data file's text (JSON or XML) into a RawDataFile. */
export function parseDataFile(text: string): RawDataFile {
  const trimmed = text.trimStart();
  const wrapper = (trimmed.startsWith('{') ? JSON.parse(trimmed) : xmlToBsJson(trimmed)) as Record<string, RawDataFile>;
  const kind = wrapper.gameSystem ? 'gameSystem' : wrapper.catalogue ? 'catalogue' : undefined;
  if (!kind) throw new Error('File is not a BattleScribe game system or catalogue');
  const data = wrapper[kind];
  data.type = kind;
  return data;
}

interface CachedFile {
  text: string;
  sha?: string;
  fetchedAt: number;
}

async function cacheGet(key: string): Promise<CachedFile | undefined> {
  if (!store) return undefined;
  try {
    return await get<CachedFile>(key, store);
  } catch {
    return undefined;
  }
}

async function cacheSet(key: string, value: CachedFile) {
  if (!store) return;
  try {
    await set(key, value, store);
  } catch {
    /* quota or private mode: run uncached */
  }
}

/** Download (or read from cache) one file of a source. */
export async function fetchDataFileText(src: DataSource, file: RepoFile | string, opts: { refresh?: boolean } = {}) {
  const name = typeof file === 'string' ? file : file.name;
  const sha = typeof file === 'string' ? undefined : file.sha;
  const key = `${sourceKey(src)}/${name}`;
  const cached = await cacheGet(key);
  if (cached && !opts.refresh && (!sha || !cached.sha || cached.sha === sha)) return cached.text;
  try {
    const res = await fetch(rawUrl(src, name));
    if (!res.ok) throw new Error(`Download failed (${res.status}) for ${name}`);
    const text = await res.text();
    await cacheSet(key, { text, sha, fetchedAt: Date.now() });
    return text;
  } catch (e) {
    if (cached) return cached.text; // offline: fall back to whatever we have
    throw e;
  }
}

/** Store a user-supplied file (e.g. picked from the device) under a source. */
const GAME_SYSTEM_FILES_KEY = 'muster.gameSystemFiles';

/** Remember which file of a source is the game system, whatever it is called. */
function rememberGameSystemFile(src: DataSource, name: string) {
  try {
    const map = JSON.parse(localStorage.getItem(GAME_SYSTEM_FILES_KEY) ?? '{}') as Record<string, string>;
    map[sourceKey(src)] = name;
    localStorage.setItem(GAME_SYSTEM_FILES_KEY, JSON.stringify(map));
  } catch {
    /* ignore */
  }
}

function rememberedGameSystemFile(src: DataSource): string | undefined {
  try {
    return (JSON.parse(localStorage.getItem(GAME_SYSTEM_FILES_KEY) ?? '{}') as Record<string, string>)[sourceKey(src)];
  } catch {
    return undefined;
  }
}

/**
 * Store a user-supplied file (e.g. picked from the device) under a source.
 * Returns what kind of file it was. Throws if it isn't a BattleScribe data file.
 */
export async function storeLocalFile(src: DataSource, name: string, text: string): Promise<{ kind: 'gameSystem' | 'catalogue'; name: string }> {
  const data = parseDataFile(text); // validate
  await cacheSet(`${sourceKey(src)}/${name}`, { text, fetchedAt: Date.now() });
  const kind = data.type === 'gameSystem' ? 'gameSystem' : 'catalogue';
  if (kind === 'gameSystem') rememberGameSystemFile(src, name);
  return { kind, name: data.name };
}

export async function listCachedFiles(src: DataSource): Promise<string[]> {
  if (!store) return [];
  const prefix = `${sourceKey(src)}/`;
  const all = (await keys(store)) as string[];
  return all.filter((k) => typeof k === 'string' && k.startsWith(prefix)).map((k) => k.slice(prefix.length));
}

// ---- moving cached data between your own devices --------------------------

export const DATA_BUNDLE_FORMAT = 'muster-data-bundle';

/** All data files cached for a source, in one file, so they can be moved to another of your devices. */
export interface DataBundle {
  format: typeof DATA_BUNDLE_FORMAT;
  version: 1;
  exportedAt: number;
  source: { repo: string; branch: string; path?: string };
  note: string;
  files: { name: string; text: string }[];
}

export async function exportCachedFiles(src: DataSource): Promise<DataBundle> {
  const files: DataBundle['files'] = [];
  for (const name of (await listCachedFiles(src)).sort()) {
    const cached = await cacheGet(`${sourceKey(src)}/${name}`);
    if (cached) files.push({ name, text: cached.text });
  }
  return {
    format: DATA_BUNDLE_FORMAT,
    version: 1,
    exportedAt: Date.now(),
    source: { repo: src.repo, branch: src.branch, path: src.path },
    note: 'Personal copy of cached army data, for moving to your own devices. Please do not share or upload it.',
    files,
  };
}

/** Returns the bundle if `text` is a data bundle exported by this app. */
export function parseDataBundle(text: string): DataBundle | undefined {
  if (!text.trimStart().startsWith('{') || !text.includes(DATA_BUNDLE_FORMAT)) return undefined;
  try {
    const b = JSON.parse(text) as Partial<DataBundle>;
    if (b.format !== DATA_BUNDLE_FORMAT || !Array.isArray(b.files)) return undefined;
    return b as DataBundle;
  } catch {
    return undefined;
  }
}

export async function clearCache(src: DataSource) {
  if (!store) return;
  for (const f of await listCachedFiles(src)) await del(`${sourceKey(src)}/${f}`, store);
}

/** Friendly name for a catalogue file, e.g. "Imperium - Space Marines.json" → "Imperium - Space Marines". */
export function fileLabel(name: string) {
  return name.replace(DATA_EXT, '');
}

export function isLibraryFile(name: string) {
  return /library/i.test(name);
}

const ID_MAP_KEY = 'muster.catalogueIdToFile';

function readIdMap(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(ID_MAP_KEY) ?? '{}');
  } catch {
    return {};
  }
}

function writeIdMap(map: Record<string, string>) {
  try {
    localStorage.setItem(ID_MAP_KEY, JSON.stringify(map));
  } catch {
    /* ignore */
  }
}

function normalise(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export type ProgressFn = (message: string) => void;

const NAME_NOISE = new Set(['the', 'of']);

function nameTokens(s: string) {
  return new Set(normalise(s).split(' ').filter((t) => t && !NAME_NOISE.has(t)));
}

/**
 * Files whose names share words with a catalogue name, best match first. A
 * catalogue link names the catalogue (e.g. "Imperium - Adeptus Astartes -
 * Space Marines"), which need not match its file name ("Imperium - Space
 * Marines.json"), so we rank by how much of each file name the link covers.
 */
export function rankFilesByName<T extends { name: string }>(files: T[], catalogueName: string): T[] {
  const want = nameTokens(catalogueName);
  return files
    .map((f) => {
      const have = nameTokens(fileLabel(f.name));
      const common = [...have].filter((t) => want.has(t)).length;
      return { f, score: have.size ? common / have.size : 0, common };
    })
    .filter((x) => x.common > 0)
    .sort((a, b) => b.score - a.score || b.common - a.common)
    .map((x) => x.f);
}

/**
 * A loaded source. Only the game system is loaded up front; catalogues (which
 * can be several MB each) are loaded on demand together with the library
 * catalogues they link to.
 */
export class LoadedSource {
  readonly files = new Map<string, RawDataFile>();
  /** Files whose catalogue links have been loaded. */
  private linksLoaded = new Set<string>();
  gameSystem!: RawDataFile;
  private fileById = new Map<string, string>();

  constructor(
    readonly source: DataSource,
    readonly repoFiles: RepoFile[],
    /** Re-download files even if cached (the cached copy is kept if a download fails). */
    readonly refresh = false,
  ) {}

  get gameSystemFile() {
    const remembered = rememberedGameSystemFile(this.source);
    return (
      (remembered ? this.repoFiles.find((f) => f.name === remembered) : undefined) ??
      this.repoFiles.find((f) => /\.gst$/i.test(f.name)) ??
      this.repoFiles.find((f) => /warhammer 40,000.*\.json$/i.test(f.name))
    );
  }

  /** Catalogue files that can be chosen as an army (i.e. not libraries). */
  get armyFiles(): RepoFile[] {
    const gst = this.gameSystemFile;
    return this.repoFiles
      .filter((f) => f !== gst && !isLibraryFile(f.name))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async init(onProgress?: ProgressFn) {
    const gst = this.gameSystemFile;
    if (!gst) throw new Error('No game system file found in this source');
    onProgress?.(`Loading ${fileLabel(gst.name)}…`);
    this.gameSystem = await this.loadFile(gst);
  }

  private async loadFile(file: RepoFile): Promise<RawDataFile> {
    const existing = this.files.get(file.name);
    if (existing) return existing;
    const text = await fetchDataFileText(this.source, file, { refresh: this.refresh });
    const data = parseDataFile(text);
    this.files.set(file.name, data);
    this.fileById.set(data.id, file.name);
    const map = readIdMap();
    if (map[data.id] !== file.name) {
      map[data.id] = file.name;
      writeIdMap(map);
    }
    return data;
  }

  /** Load a catalogue plus (recursively) every catalogue it links to. */
  async loadCatalogue(fileName: string, onProgress?: ProgressFn): Promise<RawDataFile> {
    const file = this.repoFiles.find((f) => f.name === fileName) ?? { name: fileName };
    onProgress?.(`Loading ${fileLabel(fileName)}…`);
    const cat = await this.loadFile(file);
    // Load what it links to (once per file, so circular links don't loop).
    if (this.linksLoaded.has(fileName)) return cat;
    this.linksLoaded.add(fileName);
    for (const link of cat.catalogueLinks ?? []) await this.loadCatalogueById(link.targetId, link.name, onProgress);
    return cat;
  }

  async loadCatalogueById(id: string, nameHint?: string, onProgress?: ProgressFn): Promise<RawDataFile | undefined> {
    const knownFile = this.fileById.get(id);
    if (knownFile) return this.loadCatalogue(knownFile, onProgress);
    const remembered = readIdMap()[id];
    const candidates: RepoFile[] = [];
    if (remembered) {
      const f = this.repoFiles.find((r) => r.name === remembered);
      if (f) candidates.push(f);
    }
    if (nameHint) candidates.push(...rankFilesByName(this.repoFiles, nameHint).filter((f) => !candidates.includes(f)));
    // Fall back to libraries, then everything else.
    candidates.push(...this.repoFiles.filter((f) => isLibraryFile(f.name) && !candidates.includes(f)));
    candidates.push(...this.repoFiles.filter((f) => !candidates.includes(f)));
    // Open candidates one by one, but only follow the links of the one that matches.
    for (const f of candidates) {
      if (this.files.has(f.name)) continue;
      onProgress?.(`Looking for ${nameHint ?? 'a linked catalogue'}…`);
      const data = await this.loadFile(f);
      if (data.id === id) return this.loadCatalogue(f.name, onProgress);
    }
    return undefined;
  }

  catalogueById(id: string): RawDataFile | undefined {
    const name = this.fileById.get(id);
    return name ? this.files.get(name) : undefined;
  }
}

const loaded = new Map<string, Promise<LoadedSource>>();

/** Forget a loaded source so it is read again (e.g. after files were added from the device). */
export function forgetSource(src: DataSource) {
  loaded.delete(sourceKey(src));
}

/** Load (once per session) a source's file list and game system. */
export function loadSource(src: DataSource, onProgress?: ProgressFn, opts: { refresh?: boolean } = {}): Promise<LoadedSource> {
  const key = sourceKey(src);
  if (!opts.refresh && loaded.has(key)) return loaded.get(key)!;
  const p = (async () => {
    let files: RepoFile[];
    onProgress?.('Fetching file list…');
    const cached = await listCachedFiles(src);
    try {
      files = await listRepoFiles(src);
      // Include files the user loaded from their device.
      for (const name of cached) if (!files.some((f) => f.name === name)) files.push({ name });
    } catch (e) {
      // Offline: use whatever is cached.
      if (!cached.length) throw e;
      files = cached.map((name) => ({ name }));
    }
    // Never clear the cache up front: if the source has gone away, cached files are all that is left.
    const ls = new LoadedSource(src, files, !!opts.refresh);
    await ls.init(onProgress);
    return ls;
  })();
  loaded.set(key, p);
  p.catch(() => loaded.delete(key));
  return p;
}

import { afterEach, describe, expect, it, vi } from 'vitest';
import { OfflineError, SourceUnavailableError, listRepoFiles } from './loader';

const src = { repo: 'BSData/gone', branch: 'main', label: 'Gone' };

afterEach(() => vi.unstubAllGlobals());

describe('listing a data source', () => {
  it('reports a removed repository clearly', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response('{}', { status: url.includes('api.github.com') ? 404 : 403 })));
    await expect(listRepoFiles(src)).rejects.toBeInstanceOf(SourceUnavailableError);
    await expect(listRepoFiles(src)).rejects.toThrow(/no longer available.*saved on this device are safe/);
  });

  it('reports being offline', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    await expect(listRepoFiles(src)).rejects.toBeInstanceOf(OfflineError);
  });

  it('falls back to jsDelivr when the GitHub API is rate limited', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      url.includes('api.github.com')
        ? new Response('{}', { status: 403 })
        : new Response(JSON.stringify({ files: [{ name: '/Army.json', size: 1 }, { name: '/README.md', size: 1 }] }), { status: 200 }),
    ));
    expect((await listRepoFiles(src)).map((f) => f.name)).toEqual(['Army.json']);
  });
});

describe('data bundles', () => {
  it('recognises bundles exported by the app and ignores other files', async () => {
    const { parseDataBundle, DATA_BUNDLE_FORMAT } = await import('./loader');
    const bundle = { format: DATA_BUNDLE_FORMAT, version: 1, exportedAt: 1, source: { repo: 'a/b', branch: 'main' }, note: '', files: [{ name: 'X.json', text: '{}' }] };
    expect(parseDataBundle(JSON.stringify(bundle))?.files).toHaveLength(1);
    expect(parseDataBundle('{"catalogue":{"id":"c"}}')).toBeUndefined();
    expect(parseDataBundle('<catalogue/>')).toBeUndefined();
  });
});

describe('sources in a folder of a repository', () => {
  const src = { repo: 'wn-mitch/40kdc-data', branch: 'main', path: 'bsdata/json', label: '40kdc' };

  it('lists the folder through the GitHub API', async () => {
    const calls: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      calls.push(url);
      return new Response(JSON.stringify([{ name: 'Necrons.json', type: 'file', size: 1, sha: 'a' }, { name: 'notes.md', type: 'file', size: 1, sha: 'b' }]), { status: 200 });
    }));
    expect((await listRepoFiles(src)).map((f) => f.name)).toEqual(['Necrons.json']);
    expect(calls[0]).toBe('https://api.github.com/repos/wn-mitch/40kdc-data/contents/bsdata/json?ref=main');
  });

  it('filters the jsDelivr listing to the folder', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      url.includes('api.github.com')
        ? new Response('{}', { status: 403 })
        : new Response(JSON.stringify({ files: [{ name: '/bsdata/json/Orks.json', size: 1 }, { name: '/bsdata/xml/Orks.cat', size: 1 }, { name: '/package.json', size: 1 }] }), { status: 200 }),
    ));
    expect((await listRepoFiles(src)).map((f) => f.name)).toEqual(['Orks.json']);
  });

  it('downloads files from inside the folder', async () => {
    const { fetchDataFileText } = await import('./loader');
    const calls: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (calls.push(url), new Response('{}', { status: 200 }))));
    await fetchDataFileText(src, "T'au Empire.json");
    expect(calls[0]).toBe("https://raw.githubusercontent.com/wn-mitch/40kdc-data/main/bsdata/json/T'au%20Empire.json");
  });
});

describe('finding linked catalogue files by name', () => {
  it('ranks the best-matching file first even when names differ', async () => {
    const { rankFilesByName } = await import('./loader');
    const files = ['Aeldari - Aeldari Library.json', 'Imperium - Blood Angels.json', 'Imperium - Space Marines.json', 'Imperium - Space Wolves.json', 'Library - Titans.json', 'Tyranids.json'].map((name) => ({ name }));
    expect(rankFilesByName(files, 'Imperium - Adeptus Astartes - Space Marines')[0].name).toBe('Imperium - Space Marines.json');
    expect(rankFilesByName(files, 'Xenos - Tyranids')[0].name).toBe('Tyranids.json');
    expect(rankFilesByName(files, 'Library - Titans')[0].name).toBe('Library - Titans.json');
  });
});

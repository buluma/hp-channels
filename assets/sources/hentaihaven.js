/* HentaiHaven: public item API; the detail page extracts the current item's episode HLS. */
Park.register({
  key: 'hentaihaven', name: 'HentaiHaven', version: '0.0.8', minAppVersion: '0.13.6', type: 'video', category: 'anime', language: 'en', color: '#9c4dcc',
  homepage: 'https://hentaihaven.xxx/', description: 'Anime catalog, search and HLS playback', domains: ['hentaihaven.xxx'], network: {mode: 'browser', origin: 'https://hentaihaven.xxx', vpnHint: true},
  media: {mode: 'native', origin: 'https://hentaihaven.xxx', scope: 'session'},
  imageHeaders: {Referer: 'https://hentaihaven.xxx/'}, idPattern: '^[a-z0-9-]{1,240}$', defaultFeed: 'trending', feeds: [{key: 'trending', label: 'Popular'}], API: 'https://hentaihaven.xxx/api/manga/',
  validId(v) { const id = String(v || ''); if (!/^[a-z0-9-]{1,240}$/.test(id)) throw Park.error('NOT_FOUND', 'Invalid work ID'); return id; },
  async api(params) { const r = await this.http.get(this.API, {params, timeout: 30000}); if (!r.ok) throw Park.error(r.status === 403 ? 'CONFIRM_REQUIRED' : 'HTTP', 'HentaiHaven request failed', {status: r.status}); try { const d = r.json(); if (!Array.isArray(d?.data)) throw 0; return d.data; } catch (_) { throw Park.error('PARSE', 'HentaiHaven returned invalid data'); } },
  item(v) { const slug = this.validId(v?.slug), title = Park.html.unescape(String(v?.title?.rendered || v?.title || '')).trim(), path = String(v?.meta?.vraven_remote_thumbnail || ''); if (!title) return null; return {id: slug, title, cover: path ? 'https://img.hentaihaven.xxx/' + path.replace(/^\/+/, '') : '', coverAspect: 16 / 9, url: 'https://hentaihaven.xxx/watch/' + slug + '/', description: '', chapters: null, mediaKind: 'video'}; },
  async listing(req = {}, query) { const page = Math.max(1, Number(req.page) || 1), rows = query === undefined ? await this.api({trending_period: 'monthly', per_page: 20, page}) : await this.api({search: String(query).slice(0, 100), per_page: 20, page}); return {items: rows.map(x => this.item(x)).filter(Boolean), page, hasNext: rows.length >= 20}; },
  async feed(key, req) { if (key !== 'trending') throw Park.error('CONFIG', 'Unknown popular list'); return this.listing(req); }, async search(req) { const q = String(req?.keyword || '').trim(); return q ? this.listing(req, q) : {items: [], page: 1, hasNext: false}; },
  async detail(value) { const id = this.validId(value), url = 'https://hentaihaven.xxx/watch/' + id + '/', r = this.http.ensureOk(await this.http.get(url)); const doc = Park.html.parse(r.body), title = Park.html.text(doc.querySelector('h1,.entry-title')) || id, cover = doc.querySelector('meta[property="og:image"]')?.getAttribute('content') || ''; const chapters = [], seen = new Set(); for (const a of doc.querySelectorAll('a[href*="/watch/' + id + '/episode-"]')) { const u = new URL(a.getAttribute('href'), url); const m = u.pathname.match(/episode-(\d+)/); if (!m || seen.has(m[1])) continue; seen.add(m[1]); chapters.push({id: m[1], title: 'Episode ' + m[1], url: u.href}); } chapters.sort((a, b) => Number(a.id) - Number(b.id)); return {id, title, cover: cover || '', url, chapters: chapters.length ? chapters : null, tags: []}; },
  async videos(value, episodeId) {
    const detail = await this.detail(value);
    const episode = episodeId && episodeId !== '_'
      ? detail.chapters?.find(row => String(row.id) === String(episodeId))
      : detail.chapters?.[0];
    if (!episode) throw Park.error('NOT_FOUND', 'Episode not found');
    const response = this.http.ensureOk(await this.http.get(episode.url));
    const doc = Park.html.parse(response.body), candidates = [];
    function visit(value) {
      if (!value || typeof value !== 'object') return;
      if (value['@type'] === 'VideoObject' && typeof value.contentUrl === 'string') candidates.push(value.contentUrl);
      if (Array.isArray(value)) value.forEach(visit);
      if (Array.isArray(value['@graph'])) value['@graph'].forEach(visit);
    }
    for (const script of doc.querySelectorAll('script[type="application/ld+json"]')) {
      try { visit(JSON.parse(script.textContent)); } catch (_) {}
    }
    // The playlist CDN changes hosts, so authorize per session and only validate public HTTPS and the HLS path.
    const url = candidates.map(value => { try { const u = new URL(String(value).trim(), episode.url); return Park.url.parse(u.href, episode.url, [u.hostname]); } catch (_) { return null; } })
      .find(url => url?.protocol === 'https:' && /\.m3u8$/i.test(url.pathname));
    if (!url) throw Park.error('UNSUPPORTED', 'This episode has no available HLS stream');
    return [{url: url.href, format: 'hls', label: episode.title, preferred: true,
      headers: {Referer: episode.url}}];
  },
});

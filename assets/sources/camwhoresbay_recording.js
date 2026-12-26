Park.register({
  key: 'camwhoresbay_recording', name: 'CamwhoresBay Asian Recordings', version: '0.0.8', minAppVersion: '0.13.6', type: 'video', category: 'recording',
  color: '#c93443', description: 'Recorded streams from Korean, Japanese and Chinese broadcasters, with search and MP4 playback', language: 'en',
  homepage: 'https://www.camwhoresbay.com/', domains: ['camwhoresbay.com'],
  network: {mode: 'native', origin: 'https://www.camwhoresbay.com', vpnHint: true},
  imageHeaders: {Referer: 'https://www.camwhoresbay.com/'},
  media: {mode: 'native', scope: 'session', origin: 'https://www.camwhoresbay.com'},
  idPattern: '^[1-9]\\d{0,8}/[a-z0-9-]+$', linkPatterns: ['camwhoresbay\\.com/videos/(([1-9]\\d{0,8})/[a-z0-9-]+)/'],
  defaultFeed: 'korean', feeds: [{key: 'korean', label: 'Korea'}, {key: 'japanese', label: 'Japan'}, {key: 'chinese', label: 'China'}],
  BASE: 'https://www.camwhoresbay.com',
  async text(path) {
    const r = await this.http.get(this.BASE + path, {timeout: 15000, headers: {'User-Agent': 'Mozilla/5.0', Referer: this.BASE + '/'}});
    if (!r.ok) throw Park.error('HTTP', 'Recording request failed', {status: r.status});
    return r.body;
  },
  document(html) { return Park.html.parse(html); },
  publicUrl(value, base = this.BASE) {
    // CDN hosts change, so only require a public HTTPS address; work identity is still validated by the site domain.
    try { const url = new URL(String(value).trim(), base); return Park.url.parse(url.href, base, [url.hostname]); } catch (_) { return null; }
  },
  card(a) {
    const img = a?.querySelector('img');
    if (!a || !img) return null;
    let url;
    try { url = new URL(a.getAttribute('href'), this.BASE); } catch (_) { return null; }
    const cover = this.publicUrl(img.getAttribute('data-original') || img.getAttribute('data-src') || img.getAttribute('src'));
    const match = url.pathname.match(/^\/videos\/([1-9]\d{0,8})\/([a-z0-9-]+)\/$/);
    if (url.hostname !== 'www.camwhoresbay.com' || !match) return null;
    const id = match[1] + '/' + match[2], title = String(a.getAttribute('title') || img.getAttribute('alt') || '').trim();
    if (!title) return null;
    return {id, title, cover: cover?.href || '', coverAspect: 16/9, url: url.href, mediaKind: 'video'};
  },
  async feed(key, req = {}) {
    if (!this.feeds.some(x => x.key === key)) throw Park.error('CONFIG', 'Invalid recording data');
    const page = Math.max(1, Math.floor(Number(req.page) || 1));
    return this.list('/search/' + key + '/', key, page);
  },
  async search(req = {}) {
    const keyword = String(req.keyword || '').trim().slice(0, 80);
    if (!keyword) return {items: [], page: 1, hasNext: false};
    const page = Math.max(1, Math.floor(Number(req.page) || 1));
    return this.list('/search/' + encodeURIComponent(keyword).replace(/%20/g, '+') + '/', keyword, page);
  },
  async list(path, keyword, page) {
    let requestPath = path;
    if (page > 1) {
      const params = new URLSearchParams({
        mode: 'async', function: 'get_block', block_id: 'list_videos_videos_list_search_result',
        q: keyword, category_ids: '', sort_by: '',
        from_videos: String(page).padStart(2, '0'), from_albums: String(page).padStart(2, '0'),
      });
      requestPath += '?' + params.toString();
    }
    const doc = this.document(await this.text(requestPath));
    const items = [...doc.querySelectorAll('a.thumb[href*="/videos/"]')].map(a => this.card(a)).filter(Boolean);
    if (!items.length && !doc.querySelector('.pagination')) throw Park.error('PARSE', 'Invalid recording data');
    const hasNext = !![...doc.querySelectorAll('.pagination a')].find(a => /next/i.test(a.textContent));
    return {items, page, hasNext};
  },
  path(value) {
    const id = String(value || '');
    if (!/^[1-9]\d{0,8}\/[a-z0-9-]+$/.test(id)) throw Park.error('NOT_FOUND', 'Recording not found');
    return '/videos/' + id + '/';
  },
  async detail(value) {
    const path = this.path(value);
    const doc = this.document(await this.text(path));
    const title = String(doc.querySelector('h1')?.textContent || '').trim();
    const poster = doc.querySelector('meta[property="og:image"]')?.getAttribute('content') ||
      doc.querySelector('meta[itemprop="thumbnailUrl"]')?.getAttribute('content');
    const cover = this.publicUrl(poster);
    if (!title) throw Park.error('NOT_FOUND', 'Recording not found');
    return {id: value, title, cover: cover?.href || '', coverAspect: 16/9, url: this.BASE + path, mediaKind: 'video', chapters: null};
  },
  async videos(value) {
    const path = this.path(value);
    const html = await this.text(path);
    const match = html.match(/video_url:\s*'([^']+)'/);
    if (!match) throw Park.error('UNSUPPORTED', 'Recording is currently unavailable');
    const url = this.publicUrl(match[1]);
    if (!url || !/\.mp4\/?$/i.test(url.pathname)) {
      throw Park.error('UNSUPPORTED', 'Recording is currently unavailable');
    }
    return [{url: url.href, format: 'mp4', label: 'Original quality', preferred: true, headers: {Referer: this.BASE + '/'}}];
  },
});

/* The WordPress ID entry parses the current page; the playback signature is re-fetched every time. */
Park.register({
  key: 'fyptt', name: 'Fyptt', version: '0.0.10', minAppVersion: '0.13.6', type: 'video', category: 'shortvideo',
  color: '#F34468', description: 'Vertical videos with continuous playback and search', language: 'en',
  homepage: 'https://fyptt.to/', domains: ['fyptt.to'], network: {mode: 'native', vpnHint: true},
  imageHeaders: {Referer: 'https://fyptt.to/'},
  media: {mode: 'native', scope: 'session', origin: 'https://fyptt.to'},
  idPattern: '^[1-9]\\d{0,11}$', linkPatterns: ['fyptt\\.to/([1-9]\\d{0,11})/'],
  defaultFeed: 'latest', feeds: [{key: 'latest', label: 'Latest'}, {key: 'categories', label: 'Categories', options: [{key: 'category', label: 'Categories', default: '', dynamic: true, values: []}]}], searchHint: 'Search titles or tags',
  BASE: 'https://fyptt.to',
  async filterOptions(req) {
    if (req.scope !== 'feed' || req.feed !== 'categories' || req.filter !== 'category') return [];
    const {doc} = await this.document(this.BASE + '/'), values = [{value: '', label: 'All'}], seen = new Set();
    for (const a of doc.querySelectorAll('nav a[href],#menu-menu-1 a[href]')) {
      const u = Park.url.site(this, a.getAttribute('href')), label = Park.html.text(a);
      if (!u || !/^\/(?:tiktok-[a-z-]+|instagram-porn|nsfw-tiktok|sexy-tiktok)\/$/.test(u.pathname) || !label || seen.has(u.pathname)) continue;
      seen.add(u.pathname); values.push({value: u.pathname, label});
    }
    if (!seen.size) throw Park.error('PARSE', 'No categories found'); return values;
  },
  validId(value) {
    const id = String(value);
    if (!/^[1-9]\d{0,11}$/.test(id)) throw Park.error('NOT_FOUND', 'Invalid video code');
    return id;
  },
  siteUrl(value) { return !!Park.url.site(this, value); },
  listUrl(value, keyword = '', category = '') {
    let u;
    try { u = new URL(value, this.BASE); } catch (_) { throw Park.error('CONFIG', 'Invalid short video pagination'); }
    const path = category || '/';
    if (!this.siteUrl(u) || !(u.pathname === path || u.pathname.startsWith(path + 'page/') && /^[1-9]\d*\/$/.test(u.pathname.slice((path + 'page/').length)))
      || (u.searchParams.get('s') || '') !== keyword) throw Park.error('CONFIG', 'Invalid short video pagination');
    return u.href;
  },
  async document(url) {
    const r = await this.http.get(url, {headers: {Referer: this.BASE + '/'}, timeout: 30000});
    if (r.status === 404) throw Park.error('NOT_FOUND', 'Video not found');
    if (!r.ok) throw Park.error('HTTP', 'Short video request failed');
    const finalUrl = Park.url.response(this, r, url);
    if (r.body.length > 4 * 1024 * 1024) throw Park.error('PARSE', 'Could not parse short video data');
    return {doc: Park.html.parse(r.body), url: finalUrl.href};
  },
  cards(doc) {
    const items = [], seen = new Set();
    for (const c of doc.querySelectorAll('.fl-post-grid-post')) {
      const a = c.querySelector('.fl-post-grid-image a'), img = c.querySelector('.fl-post-grid-image img');
      if (!a || !img) continue;
      const u = new URL(a.getAttribute('href') || '', this.BASE), id = /^\/([1-9]\d{0,11})\//.exec(u.pathname)?.[1];
      const title = Park.html.text(c.querySelector('.fl-post-grid-title a')) || a.getAttribute('title');
      const cover = img.getAttribute('data-src') || img.getAttribute('src');
      if (!this.siteUrl(u) || !id || !title || !/^https:\/\//.test(cover || '') || seen.has(id)) continue;
      seen.add(id);
      items.push({id, title, cover, coverAspect: Number(img.getAttribute('width')) / Number(img.getAttribute('height')) || 9/16,
        url: u.href, uploaded: Park.html.text(c.querySelector('.fl-post-grid-date'))});
    }
    return items;
  },
  async listing(req, keyword = '', category = '') {
    const page = Math.max(1, Math.floor(Number(req.page) || 1));
    const path = (category || '/') + (page > 1 ? 'page/' + page + '/' : '');
    const url = this.listUrl(req.cursor || this.BASE + path + (keyword ? '?s=' + encodeURIComponent(keyword) : ''), keyword, category);
    const {doc} = await this.document(url), next = doc.querySelector('a.page-numbers.next');
    const cursor = next ? this.listUrl(next.getAttribute('href'), keyword, category) : undefined;
    const items = this.cards(doc);
    if (!items.length && !doc.querySelector('.fl-post-grid, .fl-post-grid-empty')) throw Park.error('PARSE', 'Could not parse short video data');
    return {items, page, hasNext: !!cursor, cursor};
  },
  async feed(key, req = {}) {
    if (key === 'categories') {
      const category = String(req.options?.category || '');
      if (category && !/^\/(?:tiktok-[a-z-]+|instagram-porn|nsfw-tiktok|sexy-tiktok)\/$/.test(category)) throw Park.error('CONFIG', 'Invalid category');
      return this.listing(req, '', category);
    }
    if (key !== 'latest') throw Park.error('CONFIG', 'Unknown video list');
    return this.listing(req);
  },
  async search(req = {}) {
    const keyword = String(req.keyword || '').trim();
    return keyword ? this.listing(req, keyword) : {items: [], page: 1, hasNext: false};
  },
  async detailDocument(id) {
    id = this.validId(id);
    const result = await this.document(this.BASE + '/?p=' + id), u = new URL(result.url);
    if (!(u.pathname.startsWith('/' + id + '/') || u.pathname === '/' && u.searchParams.get('p') === id)) throw Park.error('NOT_FOUND', 'Video not found');
    return result;
  },
  async detail(id) {
    id = this.validId(id);
    const {doc, url} = await this.detailDocument(id);
    const title = Park.html.text(doc.querySelector('h1.fl-post-title, h1.entry-title')) || doc.querySelector('meta[property="og:title"]')?.getAttribute('content');
    const cover = doc.querySelector('meta[property="og:image"]')?.getAttribute('content');
    if (!title || !cover) throw Park.error('PARSE', 'Could not parse short video data');
    return {id, title, cover, coverAspect: 9/16, url, tags: [], chapters: null};
  },
  mediaUrl(value) {
    try {
      // The video CDN changes hosts; authorize per session and only validate public HTTPS and the media path.
      const u = new URL(String(value).trim());
      return Park.url.parse(u.href, u.href, [u.hostname]) && /\.(mp4|m3u8)$/i.test(u.pathname) ? u.href : null;
    } catch (_) { return null; }
  },
  async videos(id) {
    const {doc} = await this.detailDocument(id);
    let embed;
    for (const node of doc.querySelectorAll('iframe[src]')) {
      const u = new URL(node.getAttribute('src'), this.BASE);
      if (this.siteUrl(u) && ['/fypttstr.php', '/fypttjwstrhls.php'].includes(u.pathname)) { embed = u.href; break; }
    }
    if (!embed) throw Park.error('UNSUPPORTED', 'No playable URL is available for this video');
    const {doc: player} = await this.document(embed), videos = [];
    for (const s of player.querySelectorAll('video source[src], video-js source[src]')) {
      const url = this.mediaUrl(s.getAttribute('src'));
      if (url && !videos.some(v => v.url === url)) videos.push({url, quality: 0, label: 'Original quality',
        format: /\.m3u8$/i.test(new URL(url).pathname) ? 'hls' : 'mp4', headers: {Referer: embed}});
    }
    if (!videos.length) throw Park.error('UNSUPPORTED', 'No playable URL is available for this video');
    videos[0].preferred = true;
    return videos;
  },
});

// This plugin declares its own update subscription dimensions and keeps the existing browse entries.
Park.enableUpdateSubscriptions(Park.__pending, {"dimensions":[{"key":"search","label":"Search keyword","hint":"Enter a work, author or topic keyword"},{"key":"filter","label":"Tag or author filter","hint":"Add from the detail page tag menu"}]});

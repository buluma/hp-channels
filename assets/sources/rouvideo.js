/* rou.video adult video source: video library, categories, search and native PNG-HLS playback. */
Park.register({
  i18n: {
    "en": {
      "自拍流出": "Amateur",
      "探花": "Dating videos",
    },
  },
  key: 'rouvideo', name: 'RouVideo', version: '0.0.6', minAppVersion: '0.9.2', type: 'video', category: 'adult', color: '#E85D75',
  description: 'Adult video library with categories, search and native HLS playback', homepage: 'https://rou.video', domains: ['rou.video'], language: 'zh',
  linkPatterns: ['rou\\.video/v/([a-z0-9]+)(?:[/?#]|$)'], idPattern: '^[a-z0-9]{10,40}$',
  imageNetwork: {mode: 'browser', origin: 'https://rou.video', domains: ['v.rn252.xyz']},
  imageHeaders: {Referer: 'https://rou.video/'},
  media: {mode: 'native', scope: 'session', origin: 'https://rou.video'},
  network: {mode: 'native', vpnHint: true}, defaultFeed: 'recommend', searchHint: 'Search titles or tags',
  feeds: [
    {key: 'recommend', label: 'Recommended'},
    {key: 'latest', label: 'Latest'},
    {key: 'category', label: 'Categories', options: [{key: 'category', label: 'Categories', type: 'select', default: 'all', values: [
      {value: 'all', label: 'All'}, {value: '自拍流出', label: 'Amateur'}, {value: '國產AV', label: 'Chinese AV'}, {value: '探花', label: 'Dating videos'}, {value: '日本', label: 'Japan'}, {value: '麻豆傳媒', label: 'Madou Media'}, {value: 'OnlyFans', label: 'OnlyFans'},
    ]}]},
  ],
  BASE: 'https://rou.video',
  id(value) { const id = String(value || ''); if (!/^[a-z0-9]{10,40}$/.test(id)) throw Park.error('NOT_FOUND', 'Invalid video code'); return id; },
  page(value) { const page = value == null ? 1 : Number(value); if (!Number.isSafeInteger(page) || page < 1 || page > 100000) throw Park.error('CONFIG', 'Invalid video list URL'); return page; },
  // The image CDN changes hosts, so only require a public HTTPS address.
  absolute(value) { if (typeof value !== 'string' || !value) return ''; try { const u = new URL(value.trim(), this.BASE); return Park.url.parse(u.href, this.BASE, [u.hostname])?.href || ''; } catch (_) { return ''; } },
  async data(path, params) {
    const r = await this.http.get(this.BASE + path, {params, headers: {Referer: this.BASE + '/'}});
    if (r.status === 404) throw Park.error('NOT_FOUND', 'Video not found');
    if (!r.ok) throw Park.error('HTTP', 'Adult video request failed', {status: r.status});
    Park.url.response(this, r, this.BASE + path);
    return this.routeData(r.body, 'Could not parse adult video details');
  },
  // The site ships each page's data as a script expression. Read only its literals and back references; never run it.
  routeData(html, message) {
    const fail = () => { throw Park.error('PARSE', message); }, marker = '$_TSR.router=($R=>', refs = new Map();
    let i = html.indexOf(marker);
    if (i < 0) fail();
    i += marker.length;
    const token = pattern => { pattern.lastIndex = i; const m = pattern.exec(html); if (m) i += m[0].length; return m; };
    const string = () => {
      const m = token(/"(?:[^"\\]|\\.)*"/y);
      if (!m) fail();
      try { return JSON.parse(m[0].replace(/\\(?:x([0-9a-fA-F]{2})|.)/g, (all, hex) => hex ? '\\u00' + hex : all)); } catch (_) { return fail(); }
    };
    const value = depth => {
      if (depth > 40) fail();
      if (html[i] === '"') return string();
      if (html[i] === '[') {
        const out = [];
        for (i++; html[i] !== ']';) { out.push(value(depth + 1)); if (html[i] === ',') i++; else if (html[i] !== ']') fail(); }
        i++; return out;
      }
      if (html[i] === '{') {
        const out = Object.create(null);
        for (i++; html[i] !== '}';) {
          const key = html[i] === '"' ? string() : token(/[\w$]+/y)?.[0];
          if (key == null || html[i++] !== ':') fail();
          out[key] = value(depth + 1);
          if (html[i] === ',') i++; else if (html[i] !== '}') fail();
        }
        i++; return out;
      }
      const ref = token(/\$R\[(\d+)\](=?)/y);
      if (ref) { if (ref[2]) refs.set(ref[1], value(depth + 1)); return refs.get(ref[1]); }
      const literal = token(/!0|!1|null|void 0|-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/yi)?.[0];
      if (literal === undefined) fail();
      return literal === '!0' ? true : literal === '!1' ? false : literal === 'null' ? null : literal === 'void 0' ? undefined : Number(literal);
    };
    const matches = value(0)?.matches, route = Array.isArray(matches) ? matches.at(-1) : null;
    if (route?.s !== 'success' || !route.l || typeof route.l !== 'object') fail();
    return route.l;
  },
  duration(value) {
    const total = Math.round(Number(value));
    if (!(total > 0)) return '';
    const hours = Math.floor(total / 3600), minutes = Math.floor(total / 60) % 60, pad = n => String(n).padStart(2, '0');
    return (hours ? hours + ':' + pad(minutes) : minutes) + ':' + pad(total % 60);
  },
  cards(rows) {
    if (!Array.isArray(rows)) throw Park.error('PARSE', 'Could not parse adult video details');
    const out = [], seen = new Set();
    for (const row of rows) {
      const id = String(row?.id || ''), title = String(row?.name || '').trim(), tags = Array.isArray(row?.tags) ? row.tags : [];
      // AI drama episodes belong to the separate drama plugin.
      if (!/^[a-z0-9]{10,40}$/.test(id) || !title || seen.has(id) || tags.includes('AI短劇')) continue;
      seen.add(id); out.push({id, title, cover: this.absolute(row.coverImageUrl), coverAspect: 16 / 10,
        duration: this.duration(row.duration), views: Number(row.viewCount) || 0, url: this.BASE + '/v/' + id});
    }
    return out;
  },
  pageInfo(data, page) {
    const totalPages = Number(data.totalPage);
    if (!Number.isSafeInteger(totalPages) || totalPages < 0) throw Park.error('PARSE', 'Could not parse adult video details');
    return {page, totalPages, hasNext: totalPages > page};
  },
  async feed(key, req = {}) {
    const page = this.page(req.page), options = req.options || {};
    let path;
    if (key === 'recommend') { if (page > 1) return {items: [], page, totalPages: 1, hasNext: false}; path = '/home'; }
    else if (key === 'latest') path = '/v?order=createdAt&page=' + page;
    else if (key === 'category') { const tag = String(options.category || 'all'); if (!this.feeds[2].options[0].values.some(v => v.value === tag)) throw Park.error('CONFIG', 'Invalid video list URL'); path = tag === 'all' ? '/v?page=' + page : '/t/' + encodeURIComponent(tag) + '?page=' + page; }
    else throw Park.error('CONFIG', 'Unknown video list');
    const data = await this.data(path);
    // Home mixes video rows with drama series; only videos have a duration.
    const rows = key === 'recommend' ? Object.values(data).filter(Array.isArray).flat().filter(row => Number(row?.duration) > 0) : data.videos;
    const items = this.cards(rows);
    if (!items.length && page === 1) throw Park.error('PARSE', 'Could not parse adult video details');
    return {...(key === 'recommend' ? {page, totalPages: 1, hasNext: false} : this.pageInfo(data, page)), items};
  },
  async search(req = {}) {
    const keyword = String(req.keyword || '').trim(), page = this.page(req.page);
    if (!keyword) return {items: [], page, totalPages: 0, hasNext: false};
    const data = await this.data('/search', {q: keyword, page});
    return {...this.pageInfo(data, page), items: this.cards(data.videos)};
  },
  async detail(value) {
    const id = this.id(value), {video} = await this.data('/v/' + id);
    const title = String(video?.name || '').trim(), cover = this.absolute(video?.coverImageUrl);
    if (video?.id !== id || !title || !cover) throw Park.error('PARSE', 'Could not parse adult video details');
    const tags = [...new Set((Array.isArray(video.tags) ? video.tags : []).map(t => String(t).trim()).filter(Boolean))].map(name => ({name, keyword: name}));
    return {id, title, url: this.BASE + '/v/' + id, cover, coverAspect: 16 / 10, duration: this.duration(video.duration), views: Number(video.viewCount) || 0,
      description: String(video.description || ''), uploaded: String(video.createdAt || ''), tags: tags.length ? [{namespace: 'tag', label: 'Tags', tags}] : []};
  },
  async videos(value) { const id = this.id(value); return [{quality: 0, label: 'Original quality', url: this.BASE + '/api/hls/' + id, headers: {Referer: this.BASE + '/v/' + id}, preferred: true, format: 'hls'}]; },
});

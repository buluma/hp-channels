/* rou.video AI short drama source: the series list is split out to the AI short drama domain, and episodes map to separate video IDs. */
Park.register({
  i18n: {
    "en": {
      "都市": "Urban",
      "熟女": "Mature"
    },
  },
  key: 'rouvideo-drama', name: 'RouVideo Shorts', version: '0.0.6', minAppVersion: '0.9.2', type: 'video', category: 'aiDrama', color: '#B58CFF',
  description: 'AI short dramas with recommendations, search and episode playback', homepage: 'https://rou.video/series', domains: ['rou.video'], language: 'zh',
  linkPatterns: ['rou\\.video/s/([a-z0-9]+)(?:[/?#]|$)'], idPattern: '^[a-z0-9]{10,40}$',
  imageNetwork: {mode: 'browser', origin: 'https://rou.video', domains: ['v.rn252.xyz']}, imageHeaders: {Referer: 'https://rou.video/'},
  media: {mode: 'native', scope: 'session', origin: 'https://rou.video'}, network: {mode: 'native', vpnHint: true},
  defaultFeed: 'recommend', searchHint: 'Search titles or tags', feeds: [
    {key: 'recommend', label: 'Recommended'}, {key: 'latest', label: 'Latest'},
    {key: 'category', label: 'Categories', options: [{key: 'category', label: 'Tags', type: 'select', default: 'AI短劇', values: [{value: 'AI短劇', label: 'AI short dramas'}, {value: '現代', label: 'Modern'}, {value: '都市', label: 'Urban'}, {value: '熟女', label: 'Mature'}]}]},
  ],
  BASE: 'https://rou.video',
  id(value) { const id = String(value || ''); if (!/^[a-z0-9]{10,40}$/.test(id)) throw Park.error('NOT_FOUND', 'AI short drama or episode not found'); return id; },
  page(value) { const page = value == null ? 1 : Number(value); if (!Number.isSafeInteger(page) || page < 1 || page > 100000) throw Park.error('CONFIG', 'Invalid AI short drama list option'); return page; },
  // The image CDN changes hosts; only require a public HTTPS URL.
  absolute(value) { if (typeof value !== 'string' || !value) return ''; try { const u = new URL(value.trim(), this.BASE); return Park.url.parse(u.href, this.BASE, [u.hostname])?.href || ''; } catch (_) { return ''; } },
  async data(path, params, message = 'Could not parse the AI short drama list') {
    const r = await this.http.get(this.BASE + path, {params, headers: {Referer: this.BASE + '/'}});
    if (r.status === 404) throw Park.error('NOT_FOUND', 'AI short drama or episode not found');
    if (!r.ok) throw Park.error('HTTP', 'AI short drama request failed', {status: r.status});
    Park.url.response(this, r, this.BASE + path);
    return this.routeData(r.body, message);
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
  cards(rows) {
    if (!Array.isArray(rows)) throw Park.error('PARSE', 'Could not parse the AI short drama list');
    const out = [], seen = new Set();
    for (const row of rows) {
      const id = String(row?.id || ''), title = String(row?.name || '').trim(), cover = this.absolute(row?.coverImageUrl);
      if (!/^[a-z0-9]{10,40}$/.test(id) || !title || !cover || !row.tags?.includes?.('AI短劇') || seen.has(id)) continue;
      seen.add(id); out.push({id, title, cover, coverAspect: 3 / 4, views: Number(row.viewCount) || 0, url: this.BASE + '/s/' + id});
    }
    return out;
  },
  pageInfo(data, page) {
    const totalPages = Number(data.totalPage);
    if (!Number.isSafeInteger(totalPages) || totalPages < 0) throw Park.error('PARSE', 'Could not parse the AI short drama list');
    return {page, totalPages, hasNext: totalPages > page};
  },
  async feed(key, req = {}) {
    const page = this.page(req.page), options = req.options || {};
    if (key === 'recommend' && page > 1) return {items: [], page, totalPages: 1, hasNext: false};
    if (!['recommend', 'latest', 'category'].includes(key)) throw Park.error('CONFIG', 'Invalid AI short drama list option');
    const params = {tag: 'AI短劇', page};
    if (key === 'category') { const tag = String(options.category || 'AI短劇'); if (!this.feeds[2].options[0].values.some(v => v.value === tag)) throw Park.error('CONFIG', 'Invalid AI short drama list option'); params.tag = tag; }
    const data = await this.data(key === 'recommend' ? '/home' : '/series', key === 'recommend' ? undefined : params);
    const items = this.cards(key === 'recommend' ? [data.rankedSeries, data.freshSeries].filter(Array.isArray).flat() : data.list);
    if (!items.length && page === 1) throw Park.error('PARSE', 'Could not parse the AI short drama list');
    return {...(key === 'recommend' ? {page, totalPages: 1, hasNext: false} : this.pageInfo(data, page)), items};
  },
  async search(req = {}) {
    const keyword = String(req.keyword || '').trim(), page = this.page(req.page);
    if (!keyword) return {items: [], page, totalPages: 0, hasNext: false};
    const data = await this.data('/search', {q: keyword, tab: 'series', page});
    return {...this.pageInfo(data, page), items: this.cards(data.seriesList)};
  },
  async detail(value) {
    const id = this.id(value), {series, episodes} = await this.data('/s/' + id, undefined, 'Could not parse AI short drama details');
    const title = String(series?.name || '').trim(), cover = this.absolute(series?.coverImageUrl);
    if (series?.id !== id || !title || !cover || !Array.isArray(episodes)) throw Park.error('PARSE', 'Could not parse AI short drama details');
    const chapters = [], seen = new Set();
    for (const row of episodes) {
      const episode = String(row?.id || ''), order = Number(row?.episode);
      if (!/^[a-z0-9]{10,40}$/.test(episode) || seen.has(episode)) throw Park.error('PARSE', 'Could not parse AI short drama details');
      seen.add(episode); chapters.push({id: episode, title: 'Episode ' + order, order});
    }
    chapters.sort((a, b) => a.order - b.order);
    if (!chapters.length || chapters.some((c, i) => c.order !== i + 1)) throw Park.error('PARSE', 'Could not parse AI short drama details');
    return {id, title, url: this.BASE + '/s/' + id, cover, coverAspect: 3 / 4, description: String(series.description || ''), chapters: chapters.map(({id, title}) => ({id, title}))};
  },
  async videos(value, episodeId = '_') {
    const detail = await this.detail(value), chapter = episodeId === '_' ? detail.chapters[0] : detail.chapters.find(c => c.id === String(episodeId));
    if (!chapter) throw Park.error('NOT_FOUND', 'AI short drama or episode not found');
    const id = chapter.id;
    return [{quality: 0, label: 'Original quality', url: this.BASE + '/api/hls/' + id, headers: {Referer: this.BASE + '/v/' + id}, preferred: true, format: 'hls'}];
  },
});

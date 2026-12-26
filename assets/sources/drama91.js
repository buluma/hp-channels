/* 91 Shorts: the stable ID is category/work ID; the detail page provides the current canonical link and the full episode list. */
Park.register({
  key: 'drama91', name: '91 Shorts', version: '0.0.15', minAppVersion: '0.13.6',
  type: 'video', category: 'aiDrama', color: '#E6C87A',
  description: 'AI short dramas, animated comics and videos with recommendations, categories, search and episode playback',
  homepage: 'https://91crdjai.com', domains: ['91crdjai.com'], language: 'zh',
  linkPatterns: ['91crdjai\\.com/((?:duanju|manju|zhenrenju|shipin)/[1-9]\\d*)(?:-[^/?#]+)?(?:/|[?#]|$)'],
  idPattern: '^((?:duanju|manju|zhenrenju|shipin)/[1-9]\\d*)$',
  imageHeaders: { Referer: 'https://91crdjai.com/' },
  imageDecrypt: { type: 'aes-cbc', key: 'f5d965df75336270', iv: '97b60394abc2fbe1' },
  network: { mode: 'native', vpnHint: true },
  media: {mode: 'native', scope: 'session', origin: 'https://91crdjai.com',
    requestHeaders: {'x-cdn-auth': {scope: 'playback-origin'}, 'x-cdn-app': {scope: 'playback-origin'}}},
  defaultFeed: 'recommend',
  feeds: [
    { key: 'recommend', label: 'Recommended' }, { key: 'ranking', label: 'Rankings' },
    { key: 'category', label: 'Categories', options: [
      { key: 'category', label: 'Type', type: 'select', default: 'duanju', values: [
        { value: 'duanju', label: 'Adult short dramas' }, { value: 'manju', label: 'Adult animated comics' },
        { value: 'zhenrenju', label: 'Live-action dramas' }, { value: 'shipin', label: 'Adult videos' },
      ] },
      { key: 'sort', label: 'Sort', type: 'select', default: 'hot', values: [
        { value: 'hot', label: 'Popular' }, { value: 'new', label: 'Latest' },
      ] },
    ] },
  ],
  searchHint: 'Search titles, tags or authors',
  BASE: 'https://91crdjai.com', COVER_ASPECT: 360 / 640,
  absolute(value) {
    if (typeof value !== 'string' || !value) return '';
    try { const u = new URL(value, this.BASE); return /^https?:$/.test(u.protocol) ? u.href : ''; }
    catch (_) { return ''; }
  },
  text(node) { return node ? Park.html.text(node) : ''; },
  image(img) { return img ? this.absolute(img.getAttribute('data-src') || img.getAttribute('src')) : ''; },
  pageNumber(value) { const n = Number(value); return Number.isSafeInteger(n) && n > 0 ? n : 1; },
  workId(value) {
    const id = String(value || '');
    if (!/^(?:duanju|manju|zhenrenju|shipin)\/[1-9]\d*$/.test(id)) throw Park.error('NOT_FOUND', 'AI short drama or episode not found');
    return id;
  },
  linkId(value) {
    const url = this.absolute(value);
    if (!url) return '';
    const u = new URL(url);
    const m = /^\/((?:duanju|manju|zhenrenju|shipin)\/[1-9]\d*)(?:-[^/]+)?\/(?:[1-9]\d*\/)?$/.exec(u.pathname);
    return u.origin === this.BASE && m ? m[1] : '';
  },
  async document(path, params) {
    const res = await this.http.get(this.BASE + path, {
      params, headers: { Referer: this.BASE + '/', 'Cache-Control': 'no-cache' },
    });
    if (res.status === 401) throw Park.error('LOGIN_REQUIRED', 'Sign in to access the AI short drama');
    if (res.status === 403) throw Park.error('BLOCKED', 'Access restricted');
    if (res.status === 404) throw Park.error('NOT_FOUND', 'AI short drama or episode not found');
    if (!res.ok) throw Park.error('HTTP', 'AI short drama request failed', { status: res.status });
    return Park.html.parse(res.body);
  },
  cards(root, recommend = false) {
    const items = [], seen = new Set();
    if (!root) return items;
    for (const card of root.querySelectorAll(recommend ? '.sh-slide' : 'a.card')) {
      const a = recommend ? card.querySelector('.sh-more, .sh-btn') : card;
      const id = a && this.linkId(a.getAttribute('href'));
      const title = this.text(card.querySelector(recommend ? '.sh-title' : 'h3'));
      const img = card.querySelector(recommend ? '.sh-poster' : '.p-img');
      if (!id || !title || !img || seen.has(id)) continue;
      seen.add(id);
      const score = this.text(card.querySelector(recommend ? '.sh-meta strong' : '.score')).replace('★', '');
      items.push({ id, title, cover: this.image(img), coverAspect: this.COVER_ASPECT,
        subtitle: this.text(card.querySelector('.eps-flag')), rating: parseFloat(score) || null,
      });
    }
    return items;
  },
  list(doc, page, fragment = false, search = false) {
    const root = fragment ? doc : doc.querySelector('main');
    const body = root && root.querySelector(search ? '.grid[data-search-result-count]' : '.grid');
    if (!body) throw Park.error('PARSE', 'Could not parse the AI short drama list');
    const pager = root.querySelector('.pager[data-pages]');
    const totalPages = pager ? Number(pager.getAttribute('data-pages')) : 1;
    if (!Number.isSafeInteger(totalPages) || totalPages < 1) throw Park.error('PARSE', 'Could not parse the AI short drama list');
    const current = pager && (pager.getAttribute('data-page') || this.text(pager.querySelector('.pg.cur')));
    if (current && Number(current) !== page) throw Park.error('PARSE', 'Could not parse the AI short drama list');
    const items = this.cards(body);
    // Search and rankings mix in comics, novels and other videos; when a whole page is excluded, use a cursor to keep the next page reachable.
    return { items, page, totalPages, hasNext: page < totalPages,
      ...(page < totalPages ? { cursor: String(page + 1) } : {}),
    };
  },
  async feed(key, req = {}) {
    const page = this.pageNumber(req.cursor || req.page), options = req.options || {};
    if (key === 'category') {
      const category = options.category || 'duanju', sort = options.sort || 'hot';
      if (!['duanju', 'manju', 'zhenrenju', 'shipin'].includes(category) || !['hot', 'new'].includes(sort)) throw Park.error('CONFIG', 'Invalid AI short drama list option');
      const channel = { duanju: 'duanju', manju: 'dongman-sm', zhenrenju: 'zhibo-huifang', shipin: 'videos' }[category];
      return this.list(await this.document('/api/list/fragment', { scope: 'category', key: channel, sort, page }), page, true);
    }
    if (key === 'ranking') return this.list(await this.document('/paihang/' + (page > 1 ? 'page/' + page + '/' : '')), page);
    if (key !== 'recommend') throw Park.error('CONFIG', 'Invalid AI short drama list option');
    if (page > 1) return { items: [], page, totalPages: 1, hasNext: false };
    const doc = await this.document('/'), hero = doc.querySelector('main .shelf-hero');
    const items = this.cards(hero, true);
    if (!hero || !items.length) throw Park.error('PARSE', 'Could not parse the AI short drama list');
    return { items, page, totalPages: 1, hasNext: false };
  },
  async search(req = {}) {
    const keyword = String(req.keyword || '').trim(), page = this.pageNumber(req.cursor || req.page);
    if (!keyword) return { items: [], page, totalPages: 0, hasNext: false };
    return this.list(await this.document('/search/' + encodeURIComponent(keyword) + '/' + (page > 1 ? page + '/' : '')), page, false, true);
  },
  async detailDocument(id) {
    const doc = await this.document('/' + id + '/'), node = doc.querySelector('#videoInitialData');
    let data;
    try { data = JSON.parse(node ? node.textContent : ''); } catch (_) { throw Park.error('PARSE', 'Could not parse AI short drama details'); }
    if (!data || String(data.id) !== id.split('/')[1] || this.linkId(data.playBase) !== id) throw Park.error('PARSE', 'Could not parse AI short drama details');
    const base = this.absolute(data.playBase), path = new URL(base).pathname;
    if (!/^\/(?:duanju|manju|zhenrenju|shipin)\/[1-9]\d*(?:-[^/]+)?\/$/.test(path)) throw Park.error('PARSE', 'Could not parse AI short drama details');
    return { doc, data, path };
  },
  episodes(doc, id, path) {
    const chapters = [], seen = new Set();
    for (const a of doc.querySelectorAll('.ep-grid a[href]')) {
      const u = new URL(a.getAttribute('href'), this.BASE);
      const ep = u.pathname.startsWith(path) && /^([1-9]\d*)\/$/.exec(u.pathname.slice(path.length));
      if (this.linkId(u.href) !== id || !ep) throw Park.error('PARSE', 'Could not parse AI short drama details');
      if (!seen.has(ep[1])) { seen.add(ep[1]); chapters.push({ id: ep[1], title: 'Episode ' + ep[1] }); }
    }
    chapters.sort((a, b) => Number(a.id) - Number(b.id));
    const count = /共\s*(\d+)\s*集/.exec(this.text(doc.querySelector('.ep-panel .sec-head')));
    if (!count || chapters.length !== Number(count[1]) || !chapters.length || chapters.some((c, i) => Number(c.id) !== i + 1)) {
      throw Park.error('PARSE', 'Could not parse AI short drama details');
    }
    return chapters;
  },
  async detail(value) {
    const id = this.workId(value), { doc, data, path } = await this.detailDocument(id);
    const main = doc.querySelector('main'), title = this.text(main && main.querySelector('.detail-title'));
    if (!title) throw Park.error('PARSE', 'Could not parse AI short drama details');
    const names = [...main.querySelectorAll('.d-tags a')].map(a => this.text(a)).filter(Boolean);
    const meta = new Map([...main.querySelectorAll('.work-meta > div')].map(row => [this.text(row.querySelector('dt')), this.text(row.querySelector('dd'))]));
    return {
      id, title, url: this.BASE + path, cover: this.image(main.querySelector('.d-poster img')), coverAspect: this.COVER_ASPECT,
      description: this.text(main.querySelector('#viBody')), authors: [],
      rating: parseFloat(this.text(main.querySelector('.rv'))) || null,
      views: Park.utils.parseCount(meta.get('热度') || ''), likes: Number(data.likesNum) || null,
      uploaded: meta.get('发布') || '',
      tags: [{ namespace: 'tag', label: 'Tags', tags: [...new Set(names)].map(name => ({ name, keyword: name })) }],
      chapters: this.episodes(doc, id, path), related: this.cards(main.querySelector('.section')).filter(item => item.id !== id),
    };
  },
  async videos(value, episodeId = '_') {
    const id = this.workId(value), numericId = id.split('/')[1];
    const ep = episodeId === '_' ? '1' : String(episodeId);
    if (!/^[1-9]\d*$/.test(ep)) throw Park.error('NOT_FOUND', 'AI short drama or episode not found');
    const response = await this.http.post(this.BASE + '/api/videos/' + numericId + '/episodes/' + ep + '/playback', {
      json: {}, readOnly: true, headers: {Referer: this.BASE + '/', Origin: this.BASE},
    });
    if (!response.ok) throw Park.error('HTTP', 'HTTP {status}', {status: response.status, params: {status: response.status}});
    const result = response.json(), data = result?.data;
    if (result?.status !== 1 || !data) throw Park.error('NOT_FOUND', 'No playable URL is available for this AI short drama episode');
    if (String(data.id) !== numericId || String(data.n ?? data.ep) !== ep || data.manifest_method !== 'GET') throw Park.error('PARSE', 'Invalid media data');
    const raw = data.streams?.main;
    let target;
    try { target = new URL(raw); } catch (_) {}
    if (!target) throw Park.error('PARSE', 'Invalid media data');
    const headers = {Referer: this.BASE + '/'};
    if (data.cdn?.m3u8Enabled) {
      if (data.cdn.authKey !== 'x-cdn-auth' || typeof data.cdn.authValue !== 'string' || !data.cdn.authValue ||
          !/^[0-9]{1,12}$/.test(String(data.cdn.app))) throw Park.error('PARSE', 'Invalid media data');
      headers['x-cdn-auth'] = data.cdn.authValue;
      headers['x-cdn-app'] = String(data.cdn.app);
    }
    return [{quality: 0, label: 'Original quality', url: target.href, headers, preferred: true, format: 'hls', fallbackHosts: {'mts.hhjd.mobi': ['ts.zhixunkeji.xyz', 'tx.doudou520.online']}}];
  },
});

// This plugin declares its own update subscription dimensions and keeps the existing browse entries.
Park.enableUpdateSubscriptions(Park.__pending, {"dimensions":[{"key":"search","label":"Search keyword","hint":"Enter a work, author or topic keyword"},{"key":"filter","label":"Tag or author filter","hint":"Add from the detail page tag menu"},{"key":"work","label":"Serial work","hint":"Work ID or detail link"}]});

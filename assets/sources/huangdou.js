/* Huangdou: only parse the site's current public pages; on playback, re-read the signed URL for the given episode. */
Park.register({
  key: 'huangdou', name: 'Huangdou Shorts', version: '0.0.15', minAppVersion: '0.13.6',
  type: 'video', category: 'aiDrama', color: '#FFC857',
  description: 'AI short dramas and motion comics with categories, rankings, search, and episode playback',
  homepage: 'https://aihuangdou.com', domains: ['aihuangdou.com'], language: 'zh',
  linkPatterns: ['aihuangdou\\.com/(?:drama|video)/(\\d+)(?:/|[?#]|$)'],
  idPattern: '^([1-9]\\d*)$',
  imageHeaders: { Referer: 'https://aihuangdou.com/' },
  imageDecrypt: {
    type: 'aes-cbc', key: 'f5d965df75336270', iv: '97b60394abc2fbe1'
  },
  network: { mode: 'native', vpnHint: true },
  media: {mode: 'native', scope: 'session', origin: 'https://aihuangdou.com',
    requestHeaders: {'x-cdn-auth': {scope: 'playback-origin'}, 'x-cdn-app': {scope: 'playback-origin'}}},
  defaultFeed: 'recommend',
  feeds: [
    { key: 'recommend', label: 'Recommended' },
    { key: 'ranking', label: 'Rankings', options: [
      { key: 'ranking', label: 'Chart', type: 'select', default: 'hot', values: [
        { value: 'hot', label: 'Popular chart' }, { value: 'week', label: 'Recommended chart' },
        { value: 'rising', label: 'Rising chart' },
      ] },
    ] },
    { key: 'category', label: 'Categories', options: [
      { key: 'category', label: 'Type', type: 'select', default: 'duanju', values: [
        { value: 'duanju', label: 'AI short dramas' }, { value: 'manju', label: 'AI motion comics' },
        { value: 'mogai', label: 'AI remixes' },
      ] },
      { key: 'sort', label: 'Sort', type: 'select', default: 'hot', values: [
        { value: 'hot', label: 'Popular' }, { value: 'new', label: 'Latest' },
        { value: 'score', label: 'Top rated' }, { value: 'collect', label: 'Favorites' },
      ] },
    ] },
  ],
  searchHint: 'Search titles, tags or authors',
  BASE: 'https://aihuangdou.com', COVER_ASPECT: 360 / 640,

  absolute(value) {
    if (typeof value !== 'string' || !value) return '';
    try { const u = new URL(value, this.BASE); return /^https?:$/.test(u.protocol) ? u.href : ''; }
    catch (_) { return ''; }
  },
  pageNumber(value) { const n = Number(value); return Number.isSafeInteger(n) && n > 0 ? n : 1; },
  workId(value) {
    const id = String(value || '');
    if (!/^[1-9]\d*$/.test(id)) throw Park.error('NOT_FOUND', 'AI short drama or episode not found');
    return id;
  },
  text(node) { return node ? Park.html.text(node) : ''; },
  image(img) {
    return img ? this.absolute(img.getAttribute('data-src') || img.getAttribute('src')) : '';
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
  cards(root, ranking = false) {
    const items = [], seen = new Set();
    if (!root) return items;
    for (const card of root.querySelectorAll(ranking ? '.rank-lead, .rank-runner, .rank-row' : '.drama-card')) {
      const a = card.querySelector('a[href*="/drama/"]');
      const u = a && this.absolute(a.getAttribute('href'));
      const match = u && new URL(u).origin === this.BASE && /\/drama\/([1-9]\d*)\/$/.exec(new URL(u).pathname);
      const img = a && a.querySelector('img');
      const title = this.text(card.querySelector('h3, h2'));
      if (!match || !img || !title || seen.has(match[1])) continue;
      seen.add(match[1]);
      const width = Number(img.getAttribute('width')), height = Number(img.getAttribute('height'));
      const score = parseFloat(this.text(card.querySelector('.card-score')));
      items.push({
        id: match[1], title, cover: this.image(img),
        coverAspect: width > 0 && height > 0 ? width / height : this.COVER_ASPECT,
        subtitle: this.text(card.querySelector('.eps-flag')), rating: score > 0 ? score : null,
      });
    }
    return items;
  },
  list(doc, page, fragment = false) {
    const root = fragment ? doc : doc.querySelector('main');
    const body = root && root.querySelector('.drama-grid, .result-list.is-video');
    if (!body) throw Park.error('PARSE', 'Could not parse the AI short drama list');
    const pager = root.querySelector('[data-page-jump]');
    if (pager && Number(pager.getAttribute('data-page')) !== page) throw Park.error('PARSE', 'Could not parse the AI short drama list');
    const totalPages = pager ? Number(pager.getAttribute('data-pages')) : 1;
    if (!Number.isSafeInteger(totalPages) || totalPages < 1) throw Park.error('PARSE', 'Could not parse the AI short drama list');
    const items = this.cards(body);
    return { items, page, totalPages, hasNext: items.length > 0 && page < totalPages };
  },
  async feed(key, req = {}) {
    const page = this.pageNumber(req.page), options = req.options || {};
    if (key === 'category') {
      const category = options.category || 'duanju', sort = options.sort || 'hot';
      if (!['duanju', 'manju', 'mogai'].includes(category) || !['hot', 'new', 'score', 'collect'].includes(sort)) {
        throw Park.error('CONFIG', 'Invalid AI short drama list option');
      }
      const channel = { duanju: 'duanju', manju: 'dongman-sm', mogai: 'videos' }[category];
      return this.list(await this.document('/api/list/fragment', { scope: 'ninechannel', key: channel, sort, page }), page, true);
    }
    if (key === 'ranking') {
      const ranking = options.ranking || 'hot';
      if (!['hot', 'week', 'rising'].includes(ranking)) throw Park.error('CONFIG', 'Invalid AI short drama list option');
      if (page > 1) return { items: [], page, totalPages: 1, hasNext: false };
      const doc = await this.document('/rankings/' + (ranking === 'hot' ? '' : ranking + '/'));
      const main = doc.querySelector('main');
      if (!main || !main.querySelector('.rank-podium')) throw Park.error('PARSE', 'Could not parse the AI short drama list');
      return { items: this.cards(main, true), page, totalPages: 1, hasNext: false };
    }
    if (key !== 'recommend') throw Park.error('CONFIG', 'Invalid AI short drama list option');
    if (page > 1) return { items: [], page, totalPages: 1, hasNext: false };
    const doc = await this.document('/');
    const hero = doc.querySelector('main .hero');
    if (!hero) throw Park.error('PARSE', 'Could not parse the AI short drama list');
    const items = [], seen = new Set();
    for (const card of hero.querySelectorAll('.hero-card[data-url]')) {
      const match = /^\/drama\/([1-9]\d*)\/$/.exec(card.getAttribute('data-url') || '');
      const title = card.getAttribute('data-title'), cover = this.image(card.querySelector('.poster-img'));
      if (!match || !title || !cover || seen.has(match[1])) continue;
      seen.add(match[1]);
      items.push({ id: match[1], title, cover, coverAspect: this.COVER_ASPECT, rating: Number(card.getAttribute('data-score')) || null });
    }
    if (!items.length) throw Park.error('PARSE', 'Could not parse the AI short drama list');
    return { items, page, totalPages: 1, hasNext: false };
  },
  async search(req = {}) {
    const keyword = String(req.keyword || '').trim(), page = this.pageNumber(req.page);
    if (!keyword) return { items: [], page, totalPages: 0, hasNext: false };
    const path = '/search/video/' + encodeURIComponent(keyword) + '/' + (page > 1 ? page + '/' : '');
    return this.list(await this.document(path), page);
  },
  episodes(doc, id) {
    const grid = doc.querySelector('#nineEpisodeGrid');
    if (!grid && this.text(doc.querySelector('.detail-cover-status')) === '单片上线') return null;
    if (!grid) throw Park.error('PARSE', 'Could not parse AI short drama details');
    const chapters = [], seen = new Set();
    for (const a of grid.querySelectorAll('a[href]')) {
      const u = new URL(a.getAttribute('href'), this.BASE);
      const m = /^\/video\/([1-9]\d*)\/(?:([1-9]\d*)\/)?$/.exec(u.pathname);
      if (u.origin !== this.BASE || !m || m[1] !== id) throw Park.error('PARSE', 'Could not parse AI short drama details');
      const ep = m[2] || '1';
      if (!seen.has(ep)) { seen.add(ep); chapters.push({ id: ep, title: 'Episode ' + ep }); }
    }
    chapters.sort((a, b) => Number(a.id) - Number(b.id));
    const total = Number(grid.getAttribute('data-total'));
    if (!chapters.length || chapters.length !== total || chapters.some((c, i) => Number(c.id) !== i + 1)) {
      throw Park.error('PARSE', 'Could not parse AI short drama details');
    }
    return chapters;
  },
  async detail(value) {
    const id = this.workId(value), doc = await this.document('/drama/' + id + '/');
    const top = doc.querySelector('.detail-top');
    if (!top || top.getAttribute('data-drama-id') !== id) throw Park.error('PARSE', 'Could not parse AI short drama details');
    const title = this.text(top.querySelector('h1'));
    if (!title) throw Park.error('PARSE', 'Could not parse AI short drama details');
    const names = [...top.querySelectorAll('a[href*="/tag/"]')].map(a => this.text(a)).filter(Boolean);
    return {
      id, title, url: this.BASE + '/drama/' + id + '/',
      cover: this.image(top.querySelector('.detail-cover img')), coverAspect: this.COVER_ASPECT,
      description: this.text(top.querySelector('#nineDetailIntro')), authors: [],
      rating: parseFloat(this.text(top.querySelector('.detail-stats em'))) || null,
      tags: [{ namespace: 'tag', label: 'Tags', tags: [...new Set(names)].map(name => ({ name, keyword: name })) }],
      chapters: this.episodes(doc, id),
      related: this.cards(doc.querySelector('.nine-detail-recos')).filter(item => item.id !== id),
    };
  },
  async videos(value, episodeId = '_') {
    const id = this.workId(value), numericId = id;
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

/*
 * Huangguo: listings use the site's current category API and server-rendered pages.
 * The episode list comes from real data-ep-id links; epPlaySrcs only preloads adjacent episodes and is not the full list.
 * Playback URLs carry time-limited signatures; each playback re-reads the given episode page and media URLs are not cached.
 */
Park.register({
  key: 'huangguo',
  name: 'Huangguo Shorts',
  version: '0.0.18', minAppVersion: '0.13.6',
  type: 'video',
  category: 'aiDrama',
  color: '#F2AD24',
  description: 'AI short dramas and motion comics with categories, rankings, search, and episode playback',
  homepage: 'https://huangguoai.com',
  domains: ['huangguoai.com'],
  language: 'zh',
  linkPatterns: ['huangguoai\\.com/(?:video|detail)/(\\d+)(?:/|[?#]|$)'],
  idPattern: '^(\\d+)$',
  imageHeaders: { Referer: 'https://huangguoai.com/' },
  imageDecrypt: {
    type: 'aes-cbc', key: 'f5d965df75336270', iv: '97b60394abc2fbe1'
  },
  network: { mode: 'native' },
  media: {mode: 'native', scope: 'session', origin: 'https://huangguoai.com',
    requestHeaders: {'x-cdn-auth': {scope: 'playback-origin'}, 'x-cdn-app': {scope: 'playback-origin'}}},
  defaultFeed: 'recommend',
  feeds: [
    { key: 'recommend', label: 'Recommended' },
    { key: 'latest', label: 'Latest' },
    {
      key: 'category', label: 'Categories', options: [
        {
          key: 'category', label: 'Type', type: 'select', default: 'ai-duanju',
          values: [
            { value: 'ai-duanju', label: 'AI short dramas' },
            { value: 'ai-manju', label: 'AI motion comics' },
            { value: 'ai-huanlian', label: 'AI face swaps' },
            { value: 'ai-mogai', label: 'AI remixes' },
          ],
        },
      ],
    },
    {
      key: 'ranking', label: 'Rankings', options: [
        {
          key: 'ranking', label: 'Chart', type: 'select', default: 'hot',
          values: [
            { value: 'hot', label: 'Popular chart' },
            { value: 'recommend', label: 'Recommended chart' },
            { value: 'potential', label: 'Rising chart' },
          ],
        },
      ],
    },
  ],
  searchHint: 'Search titles, tags or authors',

  BASE: 'https://huangguoai.com',
  COVER_ASPECT: 374 / 420,

  absolute(value) {
    if (!value || typeof value !== 'string') return '';
    try {
      const url = new URL(value, this.BASE);
      return /^https?:$/.test(url.protocol) ? url.href : '';
    } catch (_) {
      return '';
    }
  },

  cleanText(node) {
    if (!node) return '';
    const copy = node.cloneNode(true);
    for (const hidden of copy.querySelectorAll('.sr-only')) hidden.remove();
    return Park.html.text(copy);
  },

  pageNumber(value) {
    const page = Number(value);
    return Number.isSafeInteger(page) && page > 0 ? page : 1;
  },

  workId(value) {
    const id = String(value || '');
    if (!/^[1-9]\d*$/.test(id)) throw Park.error('NOT_FOUND', 'Huangguo work not found');
    return id;
  },

  async request(path, params) {
    const res = await this.http.get(this.BASE + path, {
      params, headers: { Referer: this.BASE + '/', 'Cache-Control': 'no-cache' },
    });
    if (res.status === 401) throw Park.error('LOGIN_REQUIRED', 'Sign in to access Huangguo Shorts');
    if (res.status === 403) throw Park.error('BLOCKED', 'Access to Huangguo Shorts is restricted');
    if (res.status === 404) throw Park.error('NOT_FOUND', 'Huangguo work or episode not found');
    if (!res.ok) throw Park.error('HTTP', 'Huangguo request failed', { status: res.status });
    return res;
  },

  async document(path, params) {
    const res = await this.request(path, params);
    return Park.html.parse(res.body);
  },

  parseCards(root, ranking = false) {
    if (!root) return [];
    const seen = new Set();
    const items = [];
    for (const card of root.querySelectorAll(ranking ? '.hg-rank-item' : '.hg-drama-card')) {
      const anchor = card.querySelector(ranking ? '.hg-rank-item__cover' : '.hg-drama-card__cover-link');
      const match = /\/(?:video|detail)\/(\d+)(?:\/|$)/.exec(anchor && anchor.getAttribute('href') || '');
      const img = anchor && anchor.querySelector('img');
      if (!match || !img || seen.has(match[1])) continue;
      const title = this.cleanText(card.querySelector(ranking ? '.hg-rank-item__title' : '.hg-drama-card__title')) || img.getAttribute('alt') || '';
      if (!title) continue;
      seen.add(match[1]);
      const width = Number(img.getAttribute('width'));
      const height = Number(img.getAttribute('height'));
      const item = {
        id: match[1], title,
        cover: this.absolute(img.getAttribute('data-src') || img.getAttribute('src')),
        coverAspect: width > 0 && height > 0 ? width / height : this.COVER_ASPECT,
        subtitle: this.cleanText(card.querySelector('.hg-drama-card__episode')),
      };
      const rating = parseFloat(this.cleanText(card.querySelector('.hg-drama-card__score')));
      if (rating > 0) item.rating = rating;
      items.push(item);
    }
    return items;
  },

  parseList(doc, page, ranking = false) {
    // The header's search suggestions also contain cards; scope to the main content so an empty search does not return recommended works.
    const main = doc.querySelector('main');
    if (!main || !main.querySelector('.hg-list-page, .hg-card-grid, .hg-rank-list')) {
      throw Park.error('PARSE', 'Could not parse the Huangguo list');
    }
    const items = this.parseCards(main, ranking);
    let totalPages = page;
    let hasNext = false;
    for (const a of main.querySelectorAll('.hg-pager a[href]')) {
      const href = a.getAttribute('href') || '';
      const match = /\/(\d+)\/?(?:[?#].*)?$/.exec(href) || /[?&]page=(\d+)/.exec(href);
      if (match) {
        const target = Number(match[1]);
        totalPages = Math.max(totalPages, target);
        if (target > page) hasNext = true;
      }
      if (a.getAttribute('rel') === 'next') hasNext = true;
    }
    return { items, page, totalPages, hasNext: items.length > 0 && hasNext };
  },

  async categoryPage(category, page) {
    if (!['ai-duanju', 'ai-manju', 'ai-huanlian', 'ai-mogai'].includes(category)) {
      throw Park.error('CONFIG', 'Invalid Huangguo category');
    }
    const res = await this.request('/api/videos/category/' + category, { sort: 'hot', page, size: 20 });
    let payload;
    try { payload = JSON.parse(res.body); } catch (_) {
      throw Park.error('PARSE', 'Could not parse the Huangguo list');
    }
    if (Number(payload.status) !== 1) {
      const message = String(payload.msg || '');
      if (/登录|登入|login|unauthorized/i.test(message)) throw Park.error('LOGIN_REQUIRED', 'Sign in to access Huangguo Shorts');
      if (/权限|会员|付费|受限|forbidden/i.test(message)) throw Park.error('BLOCKED', 'Access to Huangguo Shorts is restricted');
      throw Park.error('PARSE', 'Could not fetch the Huangguo list');
    }
    const data = payload.data;
    if (!data || !Array.isArray(data.items) || !data.pagination || Number(data.pagination.page) !== page) {
      throw Park.error('PARSE', 'Could not parse the Huangguo list');
    }
    const items = data.items.filter(it => it && /^\d+$/.test(String(it.id)) && it.title).map(it => ({
      id: String(it.id), title: String(it.title), cover: this.absolute(it.cover),
      coverAspect: this.COVER_ASPECT,
      duration: typeof it.duration === 'string' ? it.duration : '',
      rating: Number(it.score) || null,
      likes: Number(it.like_count) || null,
      uploaded: it.created_at || '',
    }));
    const totalPages = Math.max(0, Number(data.pagination.pages) || 0);
    return { items, page, totalPages, total: Number(data.pagination.total) || 0, hasNext: page < totalPages };
  },

  async feed(key, req = {}) {
    const page = this.pageNumber(req.page);
    const options = req.options || {};
    if (key === 'category') return this.categoryPage(options.category || 'ai-duanju', page);
    if (key === 'ranking') {
      // The site's current rankings are a fixed set with no next page; do not keep returning the first page as the next page.
      if (page > 1) return { items: [], page, totalPages: 1, hasNext: false };
      const ranking = options.ranking || 'hot';
      if (!['hot', 'recommend', 'potential'].includes(ranking)) throw Park.error('CONFIG', 'Invalid Huangguo chart');
      return this.parseList(await this.document('/ranks/' + ranking + '/'), page, true);
    }
    const route = { recommend: 'recommend', latest: 'newest' }[key];
    if (!route) throw Park.error('CONFIG', 'Invalid Huangguo list');
    return this.parseList(await this.document('/' + route + (page > 1 ? '/' + page : '') + '/'), page);
  },

  async search(req = {}) {
    const page = this.pageNumber(req.page);
    const keyword = String(req.keyword || '').trim();
    if (!keyword) return { items: [], page, totalPages: 0, hasNext: false };
    return this.parseList(await this.document('/search/', { keyword, page }), page);
  },

  initialData(doc, id) {
    const node = doc.querySelector('#videoInitialData');
    if (!node) throw Park.error('PARSE', 'Could not parse Huangguo details');
    let data;
    try { data = JSON.parse(node.textContent || ''); } catch (_) {
      throw Park.error('PARSE', 'Could not parse Huangguo details');
    }
    if (!data || String(data.id) !== id || !data.title) throw Park.error('NOT_FOUND', 'Huangguo work not found');
    return data;
  },

  episodes(doc, id) {
    const chapters = [];
    const seen = new Set();
    for (const a of doc.querySelectorAll('a[data-ep-id]')) {
      const ep = a.getAttribute('data-ep-id') || '';
      const match = /\/video\/(\d+)\/(?:ep-(\d+)\/?)?(?:[?#].*)?$/.exec(a.getAttribute('href') || '');
      if (!/^[1-9]\d*$/.test(ep) || !match || match[1] !== id || (match[2] || '1') !== ep || seen.has(ep)) continue;
      seen.add(ep);
      chapters.push({ id: ep, title: 'Episode ' + ep });
    }
    if (!chapters.length && doc.querySelector('[data-ep-id]')) {
      throw Park.error('PARSE', 'Could not parse Huangguo details');
    }
    return chapters.length ? chapters : null;
  },

  async comments(value, req = {}) {
    const work = this.workId(value), parent = req.parentId == null ? null : String(req.parentId);
    const episode = req.context?.episodeId;
    const ep = episode == null || episode === '_' ? 1 : Number(episode);
    if (!Number.isSafeInteger(ep) || ep < 1 || (parent && !/^[1-9]\d*$/.test(parent))) throw Park.error('CONFIG', 'Invalid comment parameters');
    if (req.sort && req.sort !== 'default') throw Park.error('UNSUPPORTED', 'This comment operation is unavailable');
    let page = this.pageNumber(req.page), previous = [], revision = '';
    if (req.cursor) {
      let state; try { state = JSON.parse(req.cursor); } catch (_) {}
      if (!state || state.work !== work || state.ep !== ep || state.parent !== parent || state.page !== page || !Array.isArray(state.ids) || typeof state.revision !== 'string') throw Park.error('CONFIG', 'Invalid comment parameters');
      previous = state.ids; revision = state.revision;
    }
    const path = '/api/videos/' + work + '/comments' + (parent ? '/' + parent + '/replies' : '');
    const read = async () => {
      const response = await this.request(path, {page, size: 12, ...(parent ? {} : {ep}), ...(revision ? {revision} : {})});
      let payload; try { payload = response.json(); } catch (_) { throw Park.error('PARSE', 'Invalid comment data'); }
      const data = payload?.data;
      if (Number(payload?.status) !== 1 || !Array.isArray(data?.items) || !data.pagination || (!parent && Number(data.ep) !== ep)) throw Park.error('PARSE', 'Invalid comment data');
      return data;
    };
    let data = await read(), reset = false;
    if (page > 1 && (data.reset === true || (revision && data.revision !== revision))) {
      page = 1; previous = []; revision = ''; reset = true; data = await read();
    }
    if (Number(data.pagination.page) !== page || typeof data.revision !== 'string') throw Park.error('PARSE', 'Invalid comment data');
    const map = (row, parentId) => {
      const id = String(row?.id || ''), body = Park.comments.text(String(row?.content || row?.text || ''));
      if (!/^[1-9]\d*$/.test(id) || !body.length) return null;
      const replies = (Array.isArray(row.reply_list) ? row.reply_list : []).map(child => map(child, id)).filter(Boolean);
      return {id, parentId: parentId || undefined, author: {name: String(row.nickname || ''), avatar: Park.comments.url(row.avatar, this.BASE)},
        body, date: row.created_at || row.time || undefined, likes: Number(row.like_count) || 0, replyCount: Number(row.reply_count) || replies.length, replies, repliesAvailable: !parentId};
    };
    const seen = new Set(previous), items = [];
    for (const row of data.items) { const item = map(row, parent); if (item && !seen.has(item.id)) {seen.add(item.id); items.push(item);} }
    if (data.items.length && !items.length && !data.items.every(row => previous.includes(String(row.id)))) throw Park.error('PARSE', 'Invalid comment data');
    const hasNext = items.length > 0 && page < Number(data.pagination.pages);
    return {items, page, reset, total: Number(data.pagination.total) || 0, hasNext,
      cursor: hasNext ? JSON.stringify({work, ep, parent, page: page + 1, revision: data.revision, ids: [...seen]}) : null};
  },
  async detail(value) {
    const id = this.workId(value);
    const url = this.BASE + '/video/' + id + '/';
    const doc = await this.document('/video/' + id + '/');
    const data = this.initialData(doc, id);
    const names = Array.isArray(data.tags) ? data.tags : [];
    const tags = [...new Set(names.filter(name => typeof name === 'string' && name.trim()))].map(name => ({ name, keyword: name }));
    return {
      id, title: data.title, url,
      cover: this.absolute(data.coverSrc || data.posterSrc), coverAspect: this.COVER_ASPECT,
      authors: data.author ? [String(data.author)] : [],
      description: typeof data.description === 'string' ? data.description : '',
      views: Park.utils.parseCount(data.views || ''),
      likes: Number(data.likesNum) || null,
      uploaded: data.time || '',
      tags: tags.length ? [{ namespace: 'tag', label: 'Tags', tags }] : [],
      chapters: this.episodes(doc, id),
      related: this.parseCards(doc.querySelector('#related-grid, .hg-play__related')).filter(it => it.id !== id),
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

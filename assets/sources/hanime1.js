/*
 * Hanime1 — HTML site behind Cloudflare. All requests run inside the in-app browser engine
 * (network.mode = "browser") so they carry a real browser fingerprint and clearance cookies.
 * - Search: /search?query=&genre=&sort=&tags[]=&page=
 * - Watch page: title, artist, views/date, caption, tags, <source size> list, series playlist.
 * - /download?v= lists extra qualities (data-url). Video URLs carry a short-lived `secure` token,
 *   so they are always resolved right before playback / download.
 */
(function () {
const browseFilters = [
    {
      key: 'genre',
      label: 'Type',
      default: '全部', // searches span every genre; the setting only shapes the browse tabs
      values: [{ value: '@setting', label: 'Use setting' }].concat(
        ['全部', '裏番', '泡麵番', 'Motion Anime', '3DCG', '2.5D', '2D動畫', 'AI生成', 'MMD', 'Cosplay'].map((g) => ({
          value: g,
          label: g,
        }))
      ),
    },
    {
      key: 'sort',
      label: 'Sort',
      default: '',
      values: [
        { value: '', label: 'Relevance' },
        { value: '最新上市', label: 'New releases' },
        { value: '最新上傳', label: 'Latest upload' },
        { value: '本日排行', label: 'Popular today' },
        { value: '本週排行', label: 'Popular this week' },
        { value: '本月排行', label: 'Popular this month' },
        { value: '觀看次數', label: 'Most viewed' },
        { value: '讚好比例', label: 'Most favorable comments' },
        { value: '時長最長', label: 'The longest duration' },
      ],
    },
  ];
Park.register({
  i18n: {
    "en": {"2D動畫": "2D animation", "AI生成": "AI generation", "時長最長": "The longest duration", "最新上傳": "Latest upload", "本日排行": "Today's ranking", "本月排行": "This month's ranking", "本週排行": "This week's ranking", "泡麵番": "Instant noodles", "裏番": "Ripan", "觀看次數": "Number of views", "讚好比例": "Like ratio",},
  },
  key: 'hanime1',
  name: 'Hanime1',
  version: '0.0.15', minAppVersion: '0.13.6',
  type: 'video',
  category: 'anime',
  color: '#E5355F',
  icon: 'https://hanime1.me/favicon.ico',
  description: 'Ripa, instant noodles and 3D animation support multi-definition online playback and downloading',
  homepage: 'https://hanime1.me',
  language: 'zh',
  linkPatterns: ['hanime1\\.(?:me|com)/watch\\?v=(\\d+)'],
  idPattern: '^(\\d{1,8})$',
  idExample: '408297',
  imageHeaders: { Referer: 'https://hanime1.me/' },
  network: { mode: 'browser', origin: 'https://hanime1.me', vpnHint: true },
  media: { mode: 'native', scope: 'session', origin: 'https://hanime1.me' },

  settings: [
    {
      key: 'genre',
      type: 'select',
      label: 'Default type',
      default: '裏番',
      options: ['全部', '裏番', '泡麵番', 'Motion Anime', '3DCG', '2.5D', '2D動畫', 'AI生成', 'MMD', 'Cosplay'].map((g) => ({
        value: g,
        label: g,
      })),
    },
    {
      key: 'quality',
      type: 'select',
      label: 'Default quality',
      default: '1080',
      options: [
        { value: '1080', label: '1080P' },
        { value: '720', label: '720P' },
        { value: '480', label: '480P' },
      ],
    },
  ],

  rankings: [{ key: 'ranking', label: 'Rankings', category: 'anime', metric: 'Site popularity', feed: 'ranking' }],
  defaultFeed: 'ranking',
  feeds: [
    {key: 'category', label: 'Categories', options: browseFilters.filter(option => option.type !== 'number')},
    { key: 'latest', label: 'New releases' },
    {
      key: 'ranking',
      label: 'Rankings',
      options: [
        {
          key: 'period',
          label: 'Period',
          default: '本週排行',
          values: [
            { value: '本日排行', label: 'Daily' },
            { value: '本週排行', label: 'Weekly' },
            { value: '本月排行', label: 'Monthly' },
            { value: '觀看次數', label: 'All time' },
          ],
        },
      ],
    },
    { key: 'uploads', label: 'Latest upload' },
  ],

  searchHint: 'Search titles, tags or authors',
  searchFilters: browseFilters,
  BASE: 'https://hanime1.me',

  genre(value) {
    const g = value === '@setting' || value === undefined ? this.config.genre : value;
    return g === '全部' ? '' : g || '';
  },

  async getDoc(path, params) {
    const res = await this.http.get(this.BASE + path, { params });
    if (res.status === 404) throw Park.error('NOT_FOUND', 'Video not found');
    if (!res.ok) throw Park.error('HTTP', 'Hanime1 returns HTTP {value0}', { params: {value0: res.status}, status: res.status });
    return Park.html.parse(res.body);
  },

  parseCards(doc) {
    const items = [];
    const seen = new Set();
    for (const a of doc.querySelectorAll('a[href*="watch?v="]')) {
      const m = /watch\?v=(\d+)/.exec(a.getAttribute('href') || '');
      if (!m || seen.has(m[1])) continue;
      const titleEl = a.querySelector('.home-rows-videos-title, .card-mobile-title, .title');
      const img = a.querySelector('img');
      const title = Park.html.text(titleEl) || (img && (img.getAttribute('alt') || img.getAttribute('title'))) || '';
      if (!title || !img) continue;
      seen.add(m[1]);
      const src = img.getAttribute('src') || img.getAttribute('data-src') || '';
      const duration = Park.html.text(a.querySelector('.card-mobile-duration, .duration'));
      const portrait = /\/image\/cover\//.test(src);
      items.push({
        id: m[1],
        title,
        cover: src,
        coverAspect: portrait ? 268 / 394 : 16 / 9,
        duration: /^\d+:\d+/.test(duration) ? duration.match(/^[\d:]+/)[0] : '',
      });
    }
    return items;
  },

  maxPage(doc) {
    let max = 0;
    for (const a of doc.querySelectorAll('a.page-link')) {
      const m = /[?&]page=(\d+)/.exec(a.getAttribute('href') || '');
      if (m) max = Math.max(max, Number(m[1]));
    }
    return max || null;
  },

  async searchPage(params, page) {
    const query = {};
    for (const [k, v] of Object.entries(params)) if (v) query[k] = v;
    if (page > 1) query.page = String(page);
    const tags = query.tags;
    delete query.tags;
    let path = '/search';
    if (tags && tags.length) path += '?' + tags.map((t) => 'tags%5B%5D=' + encodeURIComponent(t)).join('&');
    const doc = await this.getDoc(path, query);
    const items = this.parseCards(doc);
    const maxPage = this.maxPage(doc);
    const totalPages = items.length ? Math.max(maxPage || 1, page) : maxPage;
    return { items, page, totalPages, hasNext: !!totalPages && page < totalPages };
  },

  async feed(key, req) {
    if (key === 'category') return this.search({keyword: '', page: req.page, cursor: req.cursor, filters: req.options || {}});
    const page = Math.max(1, req.page || 1);
    const genre = this.genre();
    if (key === 'ranking') return this.searchPage({ genre, sort: (req.options && req.options.period) || '本週排行' }, page);
    if (key === 'uploads') return this.searchPage({ genre, sort: '最新上傳' }, page);
    return this.searchPage({ genre, sort: '最新上市' }, page);
  },

  async search(req) {
    const f = req.filters || {};
    const tags = Array.isArray(f.tags) ? f.tags : f.tags ? [f.tags] : [];
    return this.searchPage(
      { query: String(req.keyword || '').trim(), genre: this.genre(f.genre), sort: f.sort || '', tags },
      Math.max(1, req.page || 1)
    );
  },

  mediaUrl(value) {
    try {
      // The video CDN changes hosts, so authorize per session and only validate public HTTPS and the MP4 path.
      const url = new URL(String(value).trim(), this.BASE);
      return Park.url.parse(url.href, this.BASE, [url.hostname]) && /\.mp4$/i.test(url.pathname) ? url.href : null;
    } catch (_) { return null; }
  },

  parseSources(doc) {
    const found = new Map();
    const add = (quality, value) => {
      const url = this.mediaUrl(value);
      if (url && Number.isInteger(quality) && quality >= 144 && quality <= 4320 && !found.has(quality)) found.set(quality, url);
    };
    for (const s of doc.querySelectorAll('video source[src]')) {
      const q = Number(s.getAttribute('size')) || Number((/-(\d{3,4})p\.mp4/.exec(s.getAttribute('src')) || [])[1]);
      add(q, s.getAttribute('src'));
    }
    for (const a of doc.querySelectorAll('[data-url*=".mp4"], a[href*=".mp4"]')) {
      const url = a.getAttribute('data-url') || a.getAttribute('href');
      const m = /-(\d{3,4})p\.mp4/.exec(url);
      if (m) add(Number(m[1]), url);
    }
    return [...found.entries()].sort((a, b) => b[0] - a[0]).map(([quality, url]) => ({ quality, url }));
  },

  async comments(value, req = {}) {
    const work = String(value), parent = req.parentId == null ? null : String(req.parentId), page = Math.max(1, Math.floor(Number(req.page) || 1));
    if (!/^\d{1,8}$/.test(work) || (parent && !/^\d+$/.test(parent))) throw Park.error('CONFIG', 'Invalid comment parameters');
    if (req.sort && req.sort !== 'default') throw Park.error('UNSUPPORTED', 'This comment operation is unavailable');
    if (page > 1) return {items: [], page, hasNext: false};
    let path = '/loadReplies', params = {id: parent};
    if (!parent) {
      const detail = await this.getDoc('/watch', {v: work}), tab = detail.querySelector('#comment-tablink');
      const foreign = tab?.getAttribute('data-foreignid'), type = tab?.getAttribute('data-type');
      if (!/^\d+$/.test(foreign || '') || !/^[a-zA-Z]+$/.test(type || '')) throw Park.error('PARSE', 'Invalid comment data');
      path = '/loadComment'; params = {id: foreign, type, content: 'comment-tablink'};
    }
    // Same-origin public comments keep the browser reads declared in the manifest; custom request headers would make Windows fall back to native transport.
    const response = this.http.ensureOk(await this.http.get(this.BASE + path, {params}));
    let data; try { data = response.json(); } catch (_) { throw Park.error('PARSE', 'Invalid comment data'); }
    const html = parent ? data.replies : data.comments;
    if (typeof html !== 'string') throw Park.error('PARSE', 'Invalid comment data');
    const doc = Park.html.parse(html), items = [], seen = new Set();
    for (const row of doc.querySelectorAll('.report-btn-wrapper')) {
      const actions = row.nextElementSibling;
      const id = parent ? row.querySelector('[data-reportable-id]')?.getAttribute('data-reportable-id') : actions?.querySelector('.load-replies-btn')?.getAttribute('data-commentid');
      const lines = row.querySelectorAll('.comment-index-text'), body = Park.comments.html(lines[1]?.innerHTML || '', this.BASE);
      if (!/^\d+$/.test(id || '') || !body.length || seen.has(id)) continue;
      const author = lines[0]?.querySelector('a')?.cloneNode(true), date = Park.html.text(author?.querySelector('span'));
      for (const span of author?.querySelectorAll('span') || []) span.remove();
      const avatar = row.querySelector('img') || row.previousElementSibling?.querySelector('img');
      const replyText = Park.html.text(actions?.querySelector('.load-replies-btn')), replyCount = Number(/(\d+)/.exec(replyText)?.[1]) || 0;
      seen.add(id); items.push({id, parentId: parent || undefined, author: {name: Park.html.text(author), avatar: Park.comments.url(avatar?.getAttribute('src'), this.BASE)},
        body, date, likes: Number(Park.html.text(actions?.querySelector('div > span:last-child'))) || 0, replyCount, repliesAvailable: !parent});
    }
    if (!items.length) throw Park.error('PARSE', 'Invalid comment data');
    return {items, page, hasNext: false};
  },
  async detail(id) {
    const doc = await this.getDoc('/watch', { v: id });
    const og = (p) => {
      const el = doc.querySelector(`meta[property="og:${p}"]`);
      return el ? el.getAttribute('content') || '' : '';
    };
    const title = Park.html.text(doc.querySelector('#shareBtn-title')) || og('title').replace(/\s*-\s*Hanime1\.me\s*$/i, '');
    if (!title) throw Park.error('NOT_FOUND', 'Hanime1 video {value0} does not exist or requires login', { params: {value0: id} });
    const panel = Park.html.text(doc.querySelector('.video-description-panel'));
    const vd = /(?:觀看次數|观看次数)：\s*([\d.,]+\s*[萬万億亿]?)次\s*(\d{4}-\d{2}-\d{2})?/.exec(panel);
    const tags = [];
    for (const el of doc.querySelectorAll('.single-video-tag a')) {
      const href = el.getAttribute('href') || '';
      const m = /tags%5B%5D=([^&]+)|tags\[\]=([^&]+)/.exec(href);
      const name = (el.childNodes[0] && el.childNodes[0].textContent ? el.childNodes[0].textContent : el.textContent)
        .replace(/ /g, ' ')
        .trim();
      // Only real tag links carry tags[]; the add / remove buttons in the same box do not.
      if (!m || !name) continue;
      const tag = decodeURIComponent(m[1] || m[2]);
      if (!tags.some((t) => t.name === name)) tags.push({ name, keyword: '', filters: { tags: [tag], genre: '全部' } });
    }
    const artist = Park.html.text(doc.querySelector('#video-artist-name'));
    // Each playlist entry is a thumbnail link plus a separate text link with the same href.
    const series = [];
    const seriesTitles = {};
    const playlist = [...doc.querySelectorAll('#playlist-scroll a[href*="watch?v="]')];
    for (const a of playlist) {
      const m = /watch\?v=(\d+)/.exec(a.getAttribute('href'));
      if (m && !a.querySelector('img') && Park.html.text(a)) seriesTitles[m[1]] = Park.html.text(a);
    }
    for (const a of playlist) {
      const m = /watch\?v=(\d+)/.exec(a.getAttribute('href'));
      const img = a.querySelector('img');
      if (!m || !img || series.some((s) => s.id === m[1])) continue;
      series.push({
        id: m[1],
        title: seriesTitles[m[1]] || img.getAttribute('alt') || `#${m[1]}`,
        cover: img.getAttribute('src') || '',
        coverAspect: 16 / 9,
        duration: (Park.html.text(a.querySelector('.duration')).match(/^[\d:]+/) || [''])[0],
      });
    }
    const related = this.parseCards(doc).filter((it) => it.id !== String(id) && !series.some((s) => s.id === it.id));
    const video = doc.querySelector('video');
    const sources = this.parseSources(doc);
    return {
      id: String(id),
      title,
      subtitle: Park.html.text(doc.querySelector('.video-description-panel div:not(.hidden-xs)')) || '',
      cover: (video && video.getAttribute('poster')) || og('image'),
      coverAspect: 16 / 9,
      url: `${this.BASE}/watch?v=${id}`,
      authors: artist ? [artist] : [],
      views: vd ? Park.utils.parseCount(vd[1]) : null,
      uploaded: vd && vd[2] ? vd[2] : '',
      description: Park.html.text(doc.querySelector('.video-caption-text')) || og('description'),
      tags: tags.length ? [{ namespace: 'tag', label: 'Tags', tags }] : [],
      authorSearch: artist ? { keyword: artist, filters: { genre: '全部' } } : null,
      series,
      related: related.slice(0, 24),
      qualities: sources.map((s) => s.quality),
    };
  },

  /** Fresh, playable sources (URLs expire), best first, with the extra qualities from /download. */
  async videos(id) {
    const [watch, download] = await Promise.all([
      this.getDoc('/watch', { v: id }),
      this.getDoc('/download', { v: id }).catch(() => null),
    ]);
    const merged = new Map();
    for (const s of this.parseSources(watch).concat(download ? this.parseSources(download) : [])) {
      if (!merged.has(s.quality)) merged.set(s.quality, s.url);
    }
    const list = [...merged.entries()]
      .sort((a, b) => b[0] - a[0])
      .map(([quality, url]) => ({ quality, label: `${quality}P`, url, headers: { Referer: `${this.BASE}/` } }));
    if (!list.length) throw Park.error('NOT_FOUND', 'No available video source found (may require login)');
    const preferred = Number(this.config.quality) || 1080;
    const best = list.find((s) => s.quality <= preferred) || list[list.length - 1];
    best.preferred = true;
    return list;
  },
});

})();

// This plugin declares its own update subscription dimensions and keeps the existing browse entries.
Park.enableUpdateSubscriptions(Park.__pending, {"dimensions":[{"key":"search","label":"Search keyword","hint":"Enter a work, author or topic keyword"},{"key":"filter","label":"Tag or author filter","hint":"Add from the detail page tag menu"}],"searchFilters":{"sort":"最新上市"}});

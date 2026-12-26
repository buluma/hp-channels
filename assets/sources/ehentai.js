/*
 * E-Hentai / ExHentai.
 * - Lists (search / popular / toplist) are HTML; only (gid, token) pairs are scraped from them and all
 *   metadata comes from the JSON gdata API, which keeps us independent of list layouts.
 * - Search pagination is cursor based (next=<gid>); the cursor is handed back to the host.
 * - Images: gallery thumbnail pages (?p=N) give per-page links /s/{key}/{gid}-{n}; the first single page
 *   gives the image plus a `showkey`, later pages use the faster `showpage` API. Retries pass the `nl`
 *   token so the server hands out a different H@H node. 509.gif means the image quota is exhausted.
 * - All requests are rate limited to avoid temporary IP bans.
 */
(function () {
const browseFilters = [
    {
      key: 'categories',
      label: 'Categories',
      type: 'multi',
      default: [],
      values: [
        { value: 'Doujinshi', label: 'Doujinshi', color: '#9E2720' },
        { value: 'Manga', label: 'Comics', color: '#DB6C24' },
        { value: 'Artist CG', label: 'Painter CG', color: '#D38F1D' },
        { value: 'Game CG', label: 'Game CG', color: '#617C63' },
        { value: 'Western', label: 'West', color: '#AB9F60' },
        { value: 'Non-H', label: 'Not H', color: '#5FA9CF' },
        { value: 'Image Set', label: 'Gallery', color: '#325CA2' },
        { value: 'Cosplay', label: 'Cosplay', color: '#6A32A2' },
        { value: 'Asian Porn', label: 'Asia', color: '#A23282' },
        { value: 'Misc', label: 'Miscellaneous', color: '#777777' },
      ],
    },
    {
      key: 'language',
      label: 'Language',
      default: '',
      values: [
        { value: '', label: 'Any' },
        { value: 'chinese', label: 'Chinese' },
        { value: 'japanese', label: 'Japanese' },
        { value: 'english', label: 'English' },
      ],
    },
    { key: 'minRating', label: 'lowest score', type: 'number', min: 0, max: 5, step: 0.01, default: 0 },
    { key: 'uploader', label: 'Uploader', type: 'text', default: '' },
    { key: 'torrent', label: 'Require gallery torrent', type: 'switch', default: false },
    { key: 'expunged', label: 'Browse expunged galleries', type: 'switch', default: false },
    { key: 'disableLanguage', label: 'Ignore site language exclusions', type: 'switch', default: false },
    { key: 'disableUploader', label: 'Ignore site uploader exclusions', type: 'switch', default: false },
    { key: 'disableTags', label: 'Ignore site tag exclusions', type: 'switch', default: false },
  ];
  const rankingPeriod = {
    key: 'period',
    label: 'Period',
    default: '15',
    values: [
      { value: '15', label: 'Yesterday' },
      { value: '13', label: 'Nearly one month' },
      { value: '12', label: 'Nearly one year' },
      { value: '11', label: 'All time' },
    ],
  };
  // Popular and toplists can only filter works the original section already returned; search-only exclusion toggles must not pose as section capabilities.
  const columnFilters = browseFilters.filter(f => !['expunged', 'disableLanguage', 'disableUploader', 'disableTags'].includes(f.key));
  function minimumRating(filters) {
    const rating = Number(filters?.minRating || 0);
    if (!Number.isFinite(rating) || rating < 0 || rating > 5) throw Park.error('CONFIG', 'Invalid filter parameters');
    return rating;
  }
  function matchesColumn(meta, filters = {}, common = {}) {
    const categories = Array.isArray(filters.categories) ? filters.categories : [];
    if (categories.length && !categories.includes(meta.category)) return false;
    if (filters.language && !(meta.tags || []).includes('language:' + filters.language)) return false;
    if (Number(meta.rating || 0) < minimumRating(filters)) return false;
    const uploader = String(filters.uploader || '').trim().toLowerCase();
    if (uploader && String(meta.uploader || '').toLowerCase() !== uploader) return false;
    if (filters.torrent === true && Number(meta.torrentcount || 0) < 1) return false;
    const pages = Number(meta.filecount || 0);
    if (common.pages?.min != null && pages < Number(common.pages.min)) return false;
    if (common.pages?.max != null && pages > Number(common.pages.max)) return false;
    return true;
  }
Park.register({
  key: 'ehentai',
  name: 'E-Hentai',
  version: '0.0.28', minAppVersion: '0.13.6',
  type: 'comic',
  category: 'doujin',
  color: '#9C2A2A',
  icon: 'https://e-hentai.org/favicon.ico',
  description: 'A long-established gallery site with extensive tags; sign in to switch to ExHentai if your account has access',
  homepage: 'https://e-hentai.org',
  domains: ['e-hentai.org', 'exhentai.org'],
  language: 'multi',
  linkPatterns: ['(?:e-hentai|exhentai)\\.org/g/(\\d+/[0-9a-f]{10})'],
  idPattern: '^(\\d+)[_/ ]([0-9a-f]{10})/?$',
  idExample: '2345678/abcdef1234',
  imageHeaders: { Referer: 'https://e-hentai.org/' },
  network: { vpnHint: true },

  settings: [
    {
      key: 'site',
      type: 'select',
      label: 'Sites',
      description: 'ExHentai requires sign-in with an account that has access permission',
      default: 'e-hentai',
      options: [
        { value: 'e-hentai', label: 'E-Hentai (public site)' },
        { value: 'exhentai', label: 'ExHentai (restricted site)' },
      ],
    },
    {
      key: 'interval',
      type: 'select',
      label: 'Request interval',
      description: 'If the interval is too short, the IP will be temporarily blocked.',
      default: '400',
      options: [
        { value: '200', label: '0.2 seconds (aggressive)' },
        { value: '400', label: '0.4 seconds (recommended)' },
        { value: '800', label: '0.8 seconds (conservative)' },
      ],
    },
  ],

  favoriteTarget: true,

  async favoriteListing(params) {
    const html = await this.page(this.base + '/favorites.php', params);
    const doc = Park.html.parse(html);
    const names = new Map();
    for (const entry of doc.querySelectorAll('.fp, a[href*="favorites.php?favcat="], select[name="favcat"] option')) {
      const link = entry.getAttribute('href') || entry.getAttribute('onclick') || '';
      const id = entry.getAttribute('value') || /[?&]favcat=(\d)(?!\d)/.exec(link)?.[1];
      if (!/^\d$/.test(id)) continue;
      const labels = entry.querySelectorAll('div');
      const name = Park.html.text(labels[labels.length - 1] || entry).trim();
      if (name && !names.has(id)) names.set(id, name);
    }
    if (!names.size) {
      if (/\blog[ -]?in\b|logged in|sign in/i.test(html)) throw Park.error('LOGIN_REQUIRED', 'Sign in first');
      throw Park.error('PARSE', 'Invalid site interaction data');
    }
    return { html, doc, folders: Array.from(names, ([id, name]) => ({id, name})) };
  },

  async favoriteFolders() {
    return (await this.favoriteListing({})).folders;
  },

  async favorites({folder, page = 1, cursor} = {}) {
    const params = {};
    if (folder != null) {
      if (!/^\d$/.test(folder)) throw Park.error('CONFIG', 'Invalid site interaction data');
      params.favcat = folder;
    }
    if (page > 1 && !cursor) throw Park.error('UNSUPPORTED', 'E-Hentai pages can only be loaded sequentially');
    if (cursor != null) {
      if (!/^\d+(?:-\d+)?$/.test(cursor)) throw Park.error('CONFIG', 'Invalid pagination link');
      params.next = cursor;
    }
    const {html, doc, folders} = await this.favoriteListing(params);
    if (folder != null && !folders.some(row => row.id === folder)) throw Park.error('PARSE', 'Invalid site interaction data');
    const {pairs} = this.parseListing(html);
    const link = doc.querySelector('#unext')?.getAttribute('href');
    const next = link ? new URL(link, this.base).searchParams.get('next') : null;
    if (link && (!next || !/^\d+(?:-\d+)?$/.test(next) || next === cursor)) {
      throw Park.error('PARSE', 'Invalid pagination link');
    }
    const metas = await this.gdata(pairs);
    if (pairs.length && !metas.length) throw Park.error('PARSE', 'Invalid site interaction data');
    return {items: metas.map(meta => this.toItem(meta)), page, cursor: next, hasNext: !!next};
  },

  async favoriteForm(url) {
    const doc = Park.html.parse(await this.page(url.href));
    const form = doc.querySelector('form:has(select[name="favcat"])') || doc.querySelector('form:has(input[name="favcat"])');
    if (!form) throw Park.error('LOGIN_REQUIRED', 'Sign in first');
    const choices = [...form.querySelectorAll('select[name="favcat"] option, input[name="favcat"]')];
    const selected = choices.find(item => item.hasAttribute('selected') || item.hasAttribute('checked'));
    return {form, values: choices.map(item => item.getAttribute('value')), selected: selected?.getAttribute('value')};
  },

  async interaction(id, req = {}) {
    if (req.value !== undefined && !['rating', 'favorite'].includes(req.type)) throw Park.error('CONFIG', 'Invalid site interaction data');
    const [gid, token] = this.splitId(id);
    let html = await this.page(`${this.base}/g/${gid}/${token}/`);
    const uid = /\bapiuid\s*=\s*(-?\d+)/.exec(html);
    const key = /\bapikey\s*=\s*["']([^"']+)["']/.exec(html);
    if (!uid || Number(uid[1]) < 0 || !key) throw Park.error('LOGIN_REQUIRED', 'Sign in first');
    let personalRating = null;
    const states = () => {
      const link = Park.html.parse(html).querySelector('#favoritelink');
      const label = link && Park.html.text(link);
      return [...(label ? [{type: 'favorite', value: !/^Add to Favorites$/i.test(label)}] : []), {type: 'rating', value: personalRating}];
    };
    // display_rating may also be the average score; do not show it as the user's rating.
    if (req.value === undefined) return states();
    if (req.type === 'favorite') {
      if (typeof req.value !== 'boolean') throw Park.error('CONFIG', 'Invalid site interaction data');
      const current = states().find(state => state.type === 'favorite');
      if (!current) throw Park.error('PARSE', 'Invalid site interaction data');
      if (req.folder != null && (!req.value || !/^\d$/.test(req.folder))) throw Park.error('CONFIG', 'Invalid site interaction data');
      if (current.value === req.value && req.folder == null) return states();
      const popbase = /\bpopbase\s*=\s*["']([^"']+)["']/.exec(html);
      if (!popbase) throw Park.error('PARSE', 'Invalid site interaction data');
      const url = new URL(popbase[1] + 'addfav', this.base);
      const {form, values, selected} = await this.favoriteForm(url);
      const action = new URL(form.getAttribute('action') || url.href, url);
      const category = req.value ? req.folder ?? values.find(value => /^\d$/.test(value)) : 'favdel';
      if (!category || !values.includes(category)) throw Park.error('PARSE', 'Invalid site interaction data');
      if (current.value && selected === category) return states().map(row =>
        row.type === 'favorite' ? {...row, folder: category} : row);
      const fields = {};
      for (const input of form.querySelectorAll('input[name], textarea[name]')) {
        const type = input.getAttribute('type');
        if (['radio', 'checkbox'].includes(type) && !input.hasAttribute('checked')) continue;
        fields[input.getAttribute('name')] = input.tagName.toLowerCase() === 'textarea' ? input.textContent : input.getAttribute('value') || '';
      }
      fields.favcat = category;
      await this.wait();
      const response = await this.http.post(action.href, {form: fields, headers: {Referer: url.href}});
      if (!response.ok) throw Park.error('AUTH', 'Site action failed. Please retry');
      html = await this.page(`${this.base}/g/${gid}/${token}/`);
      if (states().find(state => state.type === 'favorite')?.value !== req.value) throw Park.error('AUTH', 'Site action failed. Please retry');
      if (req.folder != null) {
        const saved = await this.favoriteForm(url);
        if (saved.selected !== category) throw Park.error('AUTH', 'Site action failed. Please retry');
        return states().map(row => row.type === 'favorite' ? {...row, folder: category} : row);
      }
      return states();
    }
    const value = req.value;
    if (typeof value !== 'number' || value < 0.5 || value > 5 || !Number.isInteger(value * 2)) {
      throw Park.error('CONFIG', 'Invalid site interaction data');
    }
    await this.wait();
    const res = await this.http.json(this.apiUrl, {method: 'POST', json: {
      method: 'rategallery', apiuid: Number(uid[1]), apikey: key[1], gid, token, rating: value * 2,
    }});
    if (res.login !== undefined) throw Park.error('LOGIN_REQUIRED', 'Sign in first');
    if (res.error || typeof res.rating_usr !== 'number' || res.rating_usr !== value) {
      throw Park.error('AUTH', 'Site action failed. Please retry');
    }
    personalRating = res.rating_usr;
    return states();
  },

  account: {
    type: 'cookies',
    title: 'E-Hentai account',
    hint: 'After logging in, you can access ExHentai, and lift access restrictions on some galleries.',
    loginUrl: 'https://forums.e-hentai.org/index.php?act=Login&CODE=00',
    cookieUrl: 'https://e-hentai.org',
    requiredCookies: ['ipb_member_id', 'ipb_pass_hash'],
    fields: [
      { key: 'ipb_member_id', label: 'ipb_member_id', hint: 'Member ID, a string of numbers' },
      { key: 'ipb_pass_hash', label: 'ipb_pass_hash', hint: '32-bit hexadecimal characters', secret: true },
      { key: 'igneous', label: 'igneous', hint: 'Needed when visiting the site', secret: true, optional: true },
    ],
    async login(values) {
      const cookies = {};
      for (const k of ['ipb_member_id', 'ipb_pass_hash', 'igneous']) if (values[k]) cookies[k] = String(values[k]).trim();
      if (!cookies.ipb_member_id || !cookies.ipb_pass_hash) throw Park.error('LOGIN_REQUIRED', 'Missing ipb_member_id or ipb_pass_hash');
      for (const host of ['https://e-hentai.org', 'https://exhentai.org', 'https://forums.e-hentai.org']) {
        await this.cookies.set(host, cookies);
      }
      this.store.set('account', { id: cookies.ipb_member_id, igneous: !!cookies.igneous });
      return { name: `Member ${cookies.ipb_member_id}` };
    },
    async logout() {
      for (const host of ['https://e-hentai.org', 'https://exhentai.org', 'https://forums.e-hentai.org']) {
        await this.cookies.clear(host);
      }
      this.store.set('account', null);
    },
    async status() {
      const acc = this.store.get('account');
      return acc ? { loggedIn: true, name: `Member ${acc.id}` } : { loggedIn: false };
    },
  },

  rankings: [{ key: 'toplist', label: 'Rankings', category: 'doujin', metric: 'Site popularity', feed: 'toplist' }],
  defaultFeed: 'toplist',
  feeds: [
    {key: 'category', label: 'All', options: browseFilters, commonFilters: {pages: {range: true}}},
    { key: 'latest', label: 'Latest', options: browseFilters, commonFilters: {pages: {range: true}} },
    { key: 'popular', label: 'Current hot topics', options: columnFilters, commonFilters: {pages: {range: true}} },
    {
      key: 'toplist',
      label: 'Rankings',
      options: [...columnFilters, rankingPeriod],
      commonFilters: {pages: {range: true}},
    },
  ],

  searchHint: 'Tag syntax: female:"big breasts"$, artist:xxx, language:chinese',
  searchFilters: browseFilters,
  searchCommonFilters: {pages: {range: true}},
  CATEGORY_BITS: {
    Misc: 1,
    Doujinshi: 2,
    Manga: 4,
    'Artist CG': 8,
    'Game CG': 16,
    'Image Set': 32,
    Cosplay: 64,
    'Asian Porn': 128,
    'Non-H': 256,
    Western: 512,
  },
  CATEGORY_LABELS: {
    Doujinshi: ['Doujinshi', '#9E2720'],
    Manga: ['Comics', '#DB6C24'],
    'Artist CG': ['Painter CG', '#D38F1D'],
    'Game CG': ['Game CG', '#617C63'],
    Western: ['West', '#AB9F60'],
    'Non-H': ['Not H', '#5FA9CF'],
    'Image Set': ['Gallery', '#325CA2'],
    Cosplay: ['Cosplay', '#6A32A2'],
    'Asian Porn': ['Asia', '#A23282'],
    Misc: ['Miscellaneous', '#777777'],
    'Private': ['Private', '#777777'],
  },
  LANGUAGE_LABELS: { chinese: 'Chinese', japanese: 'Japanese', english: 'English', korean: 'Korean' },
  NAMESPACES: [
    ['language', 'Language'],
    ['parody', 'Parody'],
    ['character', 'Character'],
    ['artist', 'Author'],
    ['group', 'Group'],
    ['cosplayer', 'Coser'],
    ['female', 'Female'],
    ['male', 'Male'],
    ['mixed', 'Mix'],
    ['other', 'Other'],
    ['reclass', 'Reclassification'],
    ['temp', 'Temporary'],
  ],

  init() {
    this.wait = Park.utils.rateLimiter(Number(this.config.interval) || 400);
    this.galleries = Park.utils.lruMap(30); // origin/gid/token → thumbnail state
    this.showkeys = Park.utils.lruMap(30);
    this.showkeyRequests = new Map();
    this.nls = Park.utils.lruMap(500);
  },

  onSettingsChanged() {
    this.init();
  },

  get base() {
    return this.config.site === 'exhentai' ? 'https://exhentai.org' : 'https://e-hentai.org';
  },

  get apiUrl() {
    return this.config.site === 'exhentai' ? 'https://exhentai.org/api.php' : 'https://api.e-hentai.org/api.php';
  },

  checkResponse(res) {
    const body = String(res.body || '');
    if (body.includes('Your IP address has been temporarily banned')) {
      throw Park.error('BLOCKED', 'The IP is temporarily blocked by E-Hentai, please try again later or change the network');
    }
    if (res.status === 404 || /Key missing, or incorrect key provided|This gallery has been removed/.test(body)) {
      throw Park.error('NOT_FOUND', 'The gallery does not exist or has been deleted');
    }
    if (!res.ok) throw Park.error('HTTP', 'HTTP {status}', { params: {status: res.status}, status: res.status });
    if (!body.trim()) {
      throw Park.error('LOGIN_REQUIRED', 'ExHentai returned an empty page: sign in first, or check that your account has access');
    }
    return body;
  },

  async page(url, params, headers) {
    await this.wait();
    return this.checkResponse(await this.http.get(url, { params, headers }));
  },

  async ensureNoWarning(base = this.base) {
    if (!(this.nwSet instanceof Set)) this.nwSet = new Set();
    if (this.nwSet.has(base)) return;
    await this.cookies.set(base, { nw: '1' });
    this.nwSet.add(base);
  },

  parseListing(html) {
    const seen = new Set();
    const pairs = [];
    const re = /\/g\/(\d+)\/([0-9a-f]{10})/g;
    let m;
    while ((m = re.exec(html))) {
      if (!seen.has(m[1])) {
        seen.add(m[1]);
        pairs.push([Number(m[1]), m[2]]);
      }
    }
    const next = /id="unext"\s+href="[^"]*?(?:[?&]|&amp;)next=(\d+)/.exec(html);
    const found = /Found(?: about)? ([\d,]+) results?/.exec(html);
    return {
      pairs,
      next: next ? next[1] : null,
      total: found ? Park.utils.toInt(found[1]) : null,
    };
  },

  async gdata(pairs, base = this.base) {
    const out = [];
    for (let i = 0; i < pairs.length; i += 25) {
      await this.wait();
      const res = await this.http.post(base === 'https://exhentai.org' ? base + '/api.php' : 'https://api.e-hentai.org/api.php', {
        method: 'POST',
        readOnly: true,
        json: { method: 'gdata', gidlist: pairs.slice(i, i + 25), namespace: 1 },
      });
      this.checkResponse(res);
      const data = res.json();
      for (const meta of data.gmetadata || []) if (!meta.error) out.push(meta);
    }
    const order = new Map(pairs.map(([gid], i) => [gid, i]));
    return out.sort((a, b) => order.get(a.gid) - order.get(b.gid));
  },

  thumb(url) {
    return String(url || '').replace('s.exhentai.org', 'ehgt.org');
  },

  tagGroups(tags) {
    const groups = {};
    for (const raw of tags || []) {
      const t = String(raw);
      const idx = t.indexOf(':');
      const ns = idx > 0 ? t.slice(0, idx) : 'misc';
      const name = idx > 0 ? t.slice(idx + 1) : t;
      (groups[ns] = groups[ns] || []).push(name);
    }
    return groups;
  },

  toItem(meta, base = this.base) {
    const groups = this.tagGroups(meta.tags);
    const lang = (groups.language || []).find((l) => l !== 'translated' && l !== 'rewrite') || '';
    const cat = this.CATEGORY_LABELS[meta.category] || [meta.category, '#777777'];
    return {
      // Keep the origin with every list item.  The user can change the site
      // setting between loading a list and opening its detail page, and a
      // bare gid/token would then be resolved against the new origin.
      id: `${base}/g/${meta.gid}/${meta.token}/`,
      title: Park.html.unescape(meta.title),
      subtitle: Park.html.unescape(meta.title_jpn || ''),
      authors: (groups.artist || []).concat(groups.group || []),
      uploader: Park.html.unescape(meta.uploader || ''),
      cover: this.thumb(meta.thumb),
      pages: Number(meta.filecount) || 0,
      rating: Park.utils.toFloat(meta.rating),
      language: this.LANGUAGE_LABELS[lang] || lang,
      category: cat[0],
      badgeColor: cat[1],
      uploaded: Park.utils.formatDate(meta.posted),
      tags: (meta.tags || []).map(String),
      url: `${base}/g/${meta.gid}/${meta.token}/`,
    };
  },

  async listPage(url, params, page, filters, common) {
    await this.ensureNoWarning();
    const listing = this.parseListing(await this.page(url, params));
    const metas = await this.gdata(listing.pairs);
    return {
      items: metas.filter(m => !filters || matchesColumn(m, filters, common)).map((m) => this.toItem(m)),
      page,
      totalPages: !filters && listing.total ? Math.ceil(listing.total / 25) : null,
      total: filters ? null : listing.total,
      hasNext: !!listing.next || (url.includes('/toplist.php') && listing.pairs.length > 0 && page < 200),
      cursor: listing.next,
    };
  },

  async feed(key, req) {
    if (key === 'category') return this.search({keyword: '', page: req.page, cursor: req.cursor, filters: req.options || {}, common: req.common});
    const page = Math.max(1, req.page || 1);
    if (key === 'popular') {
      const res = await this.listPage(`${this.base}/popular`, null, 1, req.options || {}, req.common);
      return Object.assign(res, { hasNext: false, cursor: null, totalPages: 1 });
    }
    if (key === 'toplist') {
      const tl = (req.options && req.options.period) || '15';
      const params = { tl };
      if (page > 1) params.p = String(page - 1);
      const res = await this.listPage('https://e-hentai.org/toplist.php', params, page, req.options || {}, req.common);
      return Object.assign(res, { hasNext: res.hasNext && page < 200, cursor: null, totalPages: 200 });
    }
    return this.search({ keyword: '', page, cursor: req.cursor, filters: req.options || {}, common: req.common });
  },

  searchParams(req) {
    const f = req.filters || {};
    const common = req.common || {};
    const params = {};
    const words = [String(req.keyword || '').trim()];
    if (f.language && !/language:/i.test(words[0])) words.push(`language:${f.language}`);
    const uploader = String(f.uploader || '').trim().replace(/["\\]/g, '');
    if (uploader) words.push(`uploader:"${uploader}"`);
    const search = words.filter(Boolean).join(' ');
    if (search) params.f_search = search;
    const cats = Array.isArray(f.categories) ? f.categories : f.categories ? [f.categories] : [];
    if (cats.length) {
      let mask = 1023;
      for (const c of cats) mask &= ~(this.CATEGORY_BITS[c] || 0);
      params.f_cats = String(mask);
    }
    const rating = minimumRating(f);
    if (rating >= 2) Object.assign(params, { advsearch: '1', f_srdd: String(Math.floor(Math.min(rating, 5))) });
    for (const [bound, param] of [['min', 'f_spf'], ['max', 'f_spt']]) {
      if (common.pages?.[bound] !== undefined) {
        params.advsearch = '1';
        params[param] = String(common.pages[bound]);
      }
    }
    for (const [key, param] of [['torrent', 'f_sto'], ['expunged', 'f_sh'],
      ['disableLanguage', 'f_sfl'], ['disableUploader', 'f_sfu'], ['disableTags', 'f_sft']]) {
      if (f[key] === true) { params.advsearch = '1'; params[param] = 'on'; }
    }
    return params;
  },

  async searchSuggestions(keyword, context = {}) {
    keyword = String(keyword || '').trim();
    if (!keyword) return [];
    const token = /(?:^|\s)(-?(?:[a-z]+:)?(?:"[^"]*"?\$?|[^\s"]*))$/i.exec(keyword);
    if (!token || !token[1]) return [];
    const start = keyword.length - token[1].length;
    const negative = token[1].startsWith('-');
    const text = token[1].replace(/^-/, '').replace(/["$]/g, '');
    const dictionary = Array.isArray(context.dictionary) ? context.dictionary : [];
    const local = dictionary.map(t => ({appendable: true, keyword: keyword.slice(0, start) + (negative ? '-' : '') + (t.namespace ? t.namespace + ':' : '') + '"' + t.name + '"$', label: (t.namespace ? t.namespace + ':' : '') + t.name, subtitle: t.translation || ''}));
    // The original site's suggestions do not search local translated names; local hits need not wait for the network or login verification.
    if (local.length) return local;
    await this.wait();
    const response = await this.http.post(this.apiUrl, {
      readOnly: true,
      json: { method: 'tagsuggest', text },
    });
    if (!response.ok) throw Park.error('HTTP', 'HTTP {status}', { params: { status: response.status }, status: response.status });
    let data;
    try { data = JSON.parse(response.body); } catch (_) { throw Park.error('PARSE', 'Invalid media data'); }
    if (!data?.tags || typeof data.tags !== 'object') throw Park.error('PARSE', 'Invalid media data');
    return Object.values(data.tags).filter(t => typeof t.ns === 'string' && typeof t.tn === 'string').slice(0, 10)
      .map(t => ({ appendable: true, keyword: keyword.slice(0, start) + (negative ? '-' : '') + t.ns + ':"' + t.tn + '"$', label: t.ns + ':' + t.tn, subtitle: '' }));
  },

  async search(req) {
    const page = Math.max(1, req.page || 1);
    const params = this.searchParams(req);
    if (page > 1 && !req.cursor) {
      throw Park.error('UNSUPPORTED', 'E-Hentai pages can only be loaded sequentially');
    }
    if (req.cursor) params.next = String(req.cursor);
    const minimum = minimumRating(req.filters);
    const localRating = minimum > 0 && (minimum < 2 || !Number.isInteger(minimum));
    return this.listPage(`${this.base}/`, params, page, localRating ? {minRating: minimum} : null);
  },

  contentUrl(value) {
    try {
      const url = new URL(String(value));
      if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.port ||
          !['e-hentai.org', 'exhentai.org'].includes(url.hostname)) return null;
      url.protocol = 'https:';
      return url;
    } catch (_) { return null; }
  },

  resolveContentLink(value) {
    const url = this.contentUrl(value);
    if (!url) return null;
    if (/^\/g\/\d+\/[0-9a-f]{10}\/?$/.test(url.pathname))
      return {type: 'work', id: url.origin + url.pathname.replace(/\/?$/, '/')};
    if (url.pathname === '/' || /^\/tag\/[^/]+(?:\/\d+)?\/?$/.test(url.pathname)) {
      // Read-only listing paths; reject query parameters used by account/write routes.
      const allowed = /^(?:f_[a-z_]+|advsearch|next|prev|seek|range|page)$/;
      if ([...url.searchParams.keys()].some(key => !allowed.test(key))) return {type: 'external', url: url.href};
      url.hash = '';
      return {type: 'search', url: url.href};
    }
    return {type: 'external', url: url.href};
  },

  async searchLink(value, req = {}) {
    const target = this.resolveContentLink(value);
    if (target?.type !== 'search') throw Park.error('CONFIG', 'Invalid site link');
    const url = new URL(target.url), page = Math.max(1, Math.floor(Number(req.page) || 1));
    if (page > 1 && !req.cursor) throw Park.error('UNSUPPORTED', 'E-Hentai pages can only be loaded sequentially');
    if (req.cursor) {
      if (!/^\d+$/.test(String(req.cursor))) throw Park.error('CONFIG', 'Invalid pagination link');
      url.searchParams.delete('prev'); url.searchParams.delete('page');
      url.searchParams.set('next', String(req.cursor));
    }
    await this.ensureNoWarning(url.origin);
    const listing = this.parseListing(await this.page(url.href));
    const metas = await this.gdata(listing.pairs, url.origin);
    return {items: metas.map(meta => ({...this.toItem(meta), id: `${url.origin}/g/${meta.gid}/${meta.token}/`,
      url: `${url.origin}/g/${meta.gid}/${meta.token}/`})), page, total: listing.total,
      hasNext: !!listing.next, cursor: listing.next};
  },

  async comments(id, req = {}) {
    if (req.parentId || Number(req.page) > 1) return {items: [], hasNext: false};
    const [gid, token, base] = this.splitId(id), url = `${base}/g/${gid}/${token}/`;
    await this.ensureNoWarning(base);
    const doc = Park.html.parse(await this.page(url, {hc: '1'}));
    if (!doc.querySelector('#cdiv')) throw Park.error('PARSE', 'Invalid comment data');
    const items = [...doc.querySelectorAll('#cdiv .c1')].map(row => {
      const content = row.querySelector('.c6'), author = row.querySelector('.c3 a'),
        commentId = (content?.getAttribute('id') || row.getAttribute('id') || '').match(/\d+/)?.[0];
      if (!commentId || !content) throw Park.error('PARSE', 'Invalid comment data');
      const score = Park.html.text(row.querySelector('.c5'));
      return {id: commentId, author: {name: Park.html.text(author), url: author?.getAttribute('href')},
        body: Park.comments.html(content.innerHTML, url),
        date: Park.html.text(row.querySelector('.c3')).replace(/Posted on\s*/i, '').split(' by:')[0].trim(),
        likes: Number(score.match(/-?\d+/)?.[0]) || 0};
    }).filter(c => c.body.length);
    return {items, hasNext: false};
  },

  async random(req) {
    // gid grows over time: jump to a random cursor between the newest and oldest galleries.
    const params = this.searchParams(req || {});
    await this.ensureNoWarning();
    const newest = this.parseListing(await this.page(`${this.base}/`, params));
    if (!newest.pairs.length) throw Park.error('NOT_FOUND', 'No matching galleries');
    let pairs = newest.pairs;
    if (newest.next) {
      const oldest = this.parseListing(await this.page(`${this.base}/`, Object.assign({}, params, { prev: '1' })));
      const low = Math.min(...(oldest.pairs.length ? oldest.pairs : pairs).map((p) => p[0]));
      const high = Math.max(...pairs.map((p) => p[0]));
      if (high > low) {
        const cursor = low + 1 + Math.floor(Math.random() * (high - low));
        const jumped = this.parseListing(await this.page(`${this.base}/`, Object.assign({}, params, { next: String(cursor) })));
        if (jumped.pairs.length) pairs = jumped.pairs;
      }
    }
    const pick = pairs[Math.floor(Math.random() * pairs.length)];
    return `${pick[0]}/${pick[1]}`;
  },

  splitId(id) {
    const url = this.contentUrl(id);
    const m = url ? /^\/g\/(\d+)\/([0-9a-f]{10})\/?$/.exec(url.pathname) : /^(\d+)[_/ ]([0-9a-f]{10})\/?$/.exec(String(id));
    if (!m) throw Park.error('NOT_FOUND', 'Invalid gallery ID: {value0}', { params: {value0: id} });
    return [Number(m[1]), m[2], url ? url.origin : this.base];
  },

  /** Parses one gallery thumbnail page: page links and (sprite) thumbnails keyed by 0-based index. */
  parseGalleryPage(html, gid) {
    const doc = Park.html.parse(html);
    const entries = [];
    for (const a of doc.querySelectorAll('#gdt a')) {
      const href = a.getAttribute('href') || '';
      const m = new RegExp(`/s/[0-9a-f]{10}/${gid}-(\\d+)`).exec(href);
      if (!m) continue;
      const div = a.querySelector('div[style]');
      const img = a.querySelector('img');
      let thumb = null;
      if (div) {
        const style = div.getAttribute('style') || '';
        const url = /url\(([^)]+)\)/.exec(style);
        const w = /width:\s*(\d+)px/.exec(style);
        const h = /height:\s*(\d+)px/.exec(style);
        const pos = /\)\s*(-?\d+)(?:px)?\s+(-?\d+)(?:px)?/.exec(style);
        if (url) {
          thumb = {
            url: url[1],
            width: w ? Number(w[1]) : null,
            height: h ? Number(h[1]) : null,
            offsetX: pos ? -Number(pos[1]) : 0,
            offsetY: pos ? -Number(pos[2]) : 0,
          };
        }
      } else if (img) {
        thumb = { url: img.getAttribute('src') || '' };
      }
      entries.push({ index: Number(m[1]) - 1, link: href, thumb });
    }
    const pageNums = [...doc.querySelectorAll('table.ptt td a')].map((a) => Number(a.textContent)).filter((n) => n > 0);
    return { entries, thumbPages: pageNums.length ? Math.max(...pageNums) : 1, doc };
  },

  async galleryPage(gid, token, p, base = this.base) {
    const key = `${base}/${gid}/${token}`;
    let state = this.galleries.get(key);
    if (!state) {
      state = { links: new Map(), thumbs: new Map(), loaded: new Set(), pending: new Map(), perPage: 0, thumbPages: 1 };
      this.galleries.set(key, state);
    }
    if (state.loaded.has(p)) return state;
    if (!state.pending.has(p)) {
      state.pending.set(p, (async () => {
        await this.ensureNoWarning(base);
        const html = await this.page(`${base}/g/${gid}/${token}/`, p ? { p: String(p) } : null);
        const parsed = this.parseGalleryPage(html, gid);
        // HTTP success does not mean the gallery is valid; do not cache a block page as completed, or resumed downloads would keep reusing the bad state.
        if (!parsed.entries.length) throw Park.error('PARSE', 'Invalid media data');
        for (const e of parsed.entries) {
          state.links.set(e.index, e.link);
          if (e.thumb) state.thumbs.set(e.index, e.thumb);
        }
        if (p === 0) {
          state.perPage = parsed.entries.length || 20;
          state.thumbPages = parsed.thumbPages;
          state.doc = parsed.doc;
        }
        state.loaded.add(p);
        return state;
      })().finally(() => state.pending.delete(p)));
    }
    return state.pending.get(p);
  },

  async detail(id) {
    const [gid, token, base] = this.splitId(id);
    const [metas, state] = await Promise.all([this.gdata([[gid, token]], base), this.galleryPage(gid, token, 0, base)]);
    const meta = metas[0];
    if (!meta) throw Park.error('NOT_FOUND', 'The gallery does not exist or has been deleted');
    const item = this.toItem(meta, base);
    const groups = this.tagGroups(meta.tags);
    const known = new Set(this.NAMESPACES.map(([ns]) => ns));
    const tags = this.NAMESPACES.filter(([ns]) => groups[ns])
      .concat(Object.keys(groups).filter((ns) => !known.has(ns)).map((ns) => [ns, ns]))
      .map(([ns, label]) => ({
        namespace: ns,
        label,
        tags: groups[ns].map((name) => {
          const keyword = `${ns}:"${name}$"`;
          const searchTerm = /^[a-z]+$/.test(ns) && !/["\\$*%]/.test(name) ? keyword : undefined;
          return { name, keyword, searchTerm };
        }),
      }));
    const thumbs = [];
    for (let i = 0; i < state.perPage && i < item.pages; i++) thumbs.push(state.thumbs.get(i) || null);
    return Object.assign(item, {
      id: this.contentUrl(id) ? `${base}/g/${gid}/${token}/` : item.id,
      url: `${base}/g/${gid}/${token}/`,
      authors: (groups.artist || []).concat(groups.group || []),
      uploader: Park.html.unescape(meta.uploader || ''),
      size: meta.filesize ? `${(meta.filesize / 1048576).toFixed(1)} MB` : '',
      expunged: !!meta.expunged,
      tagSearchMaxTerms: 5, tagSearchMaxLength: 200,
      tags,
      chapters: null,
      thumbnails: thumbs.filter(Boolean),
      thumbnailsTotal: item.pages,
    });
  },

  /** Thumbnails for the preview grid, one gallery thumbnail page at a time. */
  async thumbnails(id, page) {
    const [gid, token, base] = this.splitId(id);
    const first = await this.galleryPage(gid, token, 0, base);
    const p = Math.max(0, Number(page) || 0);
    const state = p === 0 ? first : await this.galleryPage(gid, token, p, base);
    const start = p * state.perPage;
    const list = [];
    for (let i = start; i < start + state.perPage; i++) {
      if (state.thumbs.has(i)) list.push(Object.assign({ index: i }, state.thumbs.get(i)));
    }
    return { thumbnails: list, page: p, hasNext: p + 1 < state.thumbPages };
  },

  async chapter(id) {
    const [gid, token, base] = this.splitId(id);
    const state = await this.galleryPage(gid, token, 0, base);
    // Downloads only need the gallery page count and no longer depend on the extra metadata API; resuming likewise reuses the thumbnail state.
    const lengthRow = [...state.doc.querySelectorAll('#gdd tr')].find(row =>
      /^Length:\s*$/.test(row.querySelector('.gdt1')?.textContent.trim() || ''));
    if (!lengthRow) throw Park.error('PARSE', 'Invalid media data');
    const count = Number((lengthRow?.querySelector('.gdt2')?.textContent || '').replace(/,/g, '').match(/(\d+)\s+pages?\b/)?.[1]);
    if (!count) throw Park.error('NOT_FOUND', 'There are no pictures in the gallery');
    // Images are resolved lazily one page at a time by resolveImage.
    return { pages: Array.from({ length: count }, (_, i) => ({ token: String(i) })) };
  },

  async pageLink(gid, token, index, base = this.base) {
    const first = await this.galleryPage(gid, token, 0, base);
    if (!first.links.has(index)) await this.galleryPage(gid, token, Math.floor(index / (first.perPage || 20)), base);
    const link = first.links.get(index);
    if (!link) throw Park.error('NOT_FOUND', 'Page {value0} not found', { params: {value0: index + 1} });
    return link;
  },

  parseSinglePage(html) {
    const img = /<img id="img" src="([^"]+)"[^>]*?(?:style="width:(\d+)px;height:(\d+)px")?/.exec(html);
    const nl = /nl\('([^']+)'\)/.exec(html);
    const showkey = /showkey\s*=\s*"([^"]+)"/.exec(html);
    return {
      url: img ? Park.html.unescape(img[1]) : '',
      width: img && img[2] ? Number(img[2]) : null,
      height: img && img[3] ? Number(img[3]) : null,
      nl: nl ? nl[1] : null,
      showkey: showkey ? showkey[1] : null,
    };
  },

  async resolveImage(req) {
    const [gid, token, base] = this.splitId(req.id);
    const index = Number(req.token !== undefined ? req.token : req.index);
    const link = await this.pageLink(gid, token, index, base);
    const galleryKey = `${base}/${gid}/${token}`, nlKey = `${galleryKey}-${index}`;
    const pageHeaders = { Referer: `${base}/g/${gid}/${token}/` };
    let result;
    // The first batch of concurrent pages shares one showkey initialization; later pages use the showpage API directly.
    if (!this.showkeys.has(galleryKey) && !(req.retry > 0)) {
      if (!this.showkeyRequests.has(galleryKey)) {
        this.showkeyRequests.set(galleryKey, (async () => {
          const parsed = this.parseSinglePage(await this.page(link, null, pageHeaders));
          if (parsed.showkey) this.showkeys.set(galleryKey, parsed.showkey);
          return { index, parsed };
        })().finally(() => this.showkeyRequests.delete(galleryKey)));
      }
      const initial = await this.showkeyRequests.get(galleryKey);
      if (initial.index === index) result = initial.parsed;
    }
    const showkey = this.showkeys.get(galleryKey);
    if (req.retry > 0 && this.nls.get(nlKey)) {
      result = this.parseSinglePage(await this.page(link, { nl: this.nls.get(nlKey) }, pageHeaders));
    } else if (!result && showkey) {
      await this.wait();
      const imgkey = /\/s\/([0-9a-f]{10})\//.exec(link)[1];
      const previous = index > 0 ? await this.pageLink(gid, token, index - 1, base) : link;
      const res = await this.http.post(base === 'https://exhentai.org' ? base + '/api.php' : 'https://api.e-hentai.org/api.php', {
        readOnly: true,
        json: { method: 'showpage', gid, page: index + 1, imgkey, showkey },
        headers: { Origin: base, Referer: previous },
      });
      this.checkResponse(res);
      let data;
      try {
        data = res.json();
      } catch (error) {
        if (error.code !== 'PARSE') throw error;
      }
      if (data && typeof data === 'object') {
        const parsed = this.parseSinglePage(`${data.i3 || ''}${data.i6 || ''}`);
        if (parsed.url) result = Object.assign(parsed, { width: Number(data.x) || null, height: Number(data.y) || null });
      }
      if (!result) {
        // showkey expires with the session; re-read the original image page and update the key so resumed downloads do not keep reusing a stale key.
        this.showkeys.delete(galleryKey);
        result = this.parseSinglePage(await this.page(link, null, pageHeaders));
      }
    } else if (!result) {
      result = this.parseSinglePage(await this.page(link, null, pageHeaders));
    }
    if (result.showkey) this.showkeys.set(galleryKey, result.showkey);
    if (result.nl) this.nls.set(nlKey, result.nl);
    if (!result.url) throw Park.error('PARSE', 'Page {value0} has no picture', { params: {value0: index + 1} });
    if (/\/509s?\.gif$/.test(result.url)) {
      throw Park.error('BLOCKED', 'E-Hentai picture quota has been exhausted (509), please try again later or reset the quota after logging in');
    }
    return {
      url: result.url,
      width: result.width,
      height: result.height,
      headers: { Referer: `${base}/` },
      cacheKey: `eh-${gid}-${index}`,
    };
  },
});

})();

// This plugin declares its own update subscription dimensions and keeps the existing browse entries.
Park.enableUpdateSubscriptions(Park.__pending, {"dimensions":[{"key":"search","label":"Search keyword","hint":"Enter a work, author or topic keyword"},{"key":"filter","label":"Tag or author filter","hint":"Add from the detail page tag menu"}]});

/*
 * JMComic — mobile app API.
 * - API domains rotate often: the current list is fetched from the official domain server (AES-ECB
 *   encrypted), with built-in fallbacks; failed requests automatically move on to the next domain.
 * - Each request carries token = md5(ts + secret) and tokenparam = "ts,version"; the `data` field of the
 *   response is AES-ECB encrypted with md5(ts + data secret).
 * - Images are scrambled into horizontal strips (count derived from md5(photoId + filename)); the host
 *   reassembles them natively using the `transform` descriptor returned with each page.
 */
const jmThemes = {
  hot: ['乳汁', '王者荣耀', '丰满', '兄妹', 'Gyou', '活火山', '真。网友大推', '韩漫天花板', '珠希副社', '韶多小可爱'],
  theme: ['无修正', '剧情向', '青年漫', '校服', '纯爱', '人妻', '教师', '百合', 'Yaoi', '性转', 'NTR', '女装', '痴女', '全彩', '女性向', '完结', '禁漫汉化组'],
  role: ['御姐', '熟女', '巨乳', '贫乳', '女性支配', '教师', '女仆', '护士', '泳装', '眼镜', '连裤袜', '其他制服', '兔女郎'],
  play: ['群交', '足交', '束缚', '肛交', '阿黑颜', '药物', '扶他', '调教', '野外露出', '催眠', '自慰', '触手', '兽交', '亚人', '怪物女孩', '皮物', 'ryona', '骑大车'],
  other: ['CG', '重口', '猎奇', '非H', '血腥暴力', '站长推荐'],
};

Park.register({
  i18n: {
    "en": { "乳汁": "Lactation", "王者荣耀": "Honor of Kings", "丰满": "Voluptuous", "兄妹": "Siblings", "活火山": "Active Volcano", "真。网友大推": "Fan Favourites", "韩漫天花板": "Top Korean Manhwa", "珠希副社": "Zhuxi Deputy", "韶多小可爱": "Shaoduo Cuties", "无修正": "Uncensored", "剧情向": "Story-driven", "青年漫": "Seinen", "校服": "School Uniform", "纯爱": "Pure Love", "教师": "Teacher", "百合": "Yuri", "性转": "Gender Bender", "女装": "Crossdressing", "痴女": "Chijo", "女性向": "For Women", "完结": "Completed", "御姐": "Mature Sister", "熟女": "MILF", "巨乳": "Big Breasts", "贫乳": "Small Breasts", "女性支配": "Femdom", "女仆": "Maid", "护士": "Nurse", "泳装": "Swimsuit", "眼镜": "Glasses", "连裤袜": "Pantyhose", "其他制服": "Other Uniforms", "兔女郎": "Bunny Girl", "群交": "Group", "足交": "Footjob", "束缚": "Bondage", "肛交": "Anal", "阿黑颜": "Ahegao", "药物": "Drugs", "扶他": "Futanari", "调教": "Training", "野外露出": "Outdoor Exposure", "催眠": "Hypnosis", "自慰": "Masturbation", "触手": "Tentacles", "兽交": "Bestiality", "亚人": "Demi-human", "怪物女孩": "Monster Girl", "皮物": "Skinsuit", "骑大车": "Cuckold", "猎奇": "Guro", "非H": "Non-H", "血腥暴力": "Gore and Violence", "站长推荐": "Admin's Picks", "禁漫汉化组": "Forbidden comic Chinese group", "禁漫漢化組": "Forbidden comic Chinese group", "角色扮演": "Cosplay", "禁漫书库": "JM library"},
  },
  key: 'jm',
  name: 'JMComic',
  version: '0.0.20', minAppVersion: '0.9.2',
  type: 'comic',
  category: 'doujin',
  color: '#F7841E',
  icon: 'https://18comic.vip/favicon.ico',
  description: 'Chinese subtitles and Korean comics are rich in resources, supporting serialization, automatic line switching and picture restoration.',
  homepage: 'https://18comic.vip',
  domains: [
    '18comic.vip', 'www.cdnhjk.net', 'www.cdngwc.cc', 'www.cdngwc.net',
    'www.cdngwc.club', 'www.cdnutc.me', 'www.cdnutc.cc', 'www.cdnutc.club',
  ],
  language: 'zh',
  linkPatterns: [
    '(?:18comic|jmcomic|jm-?comic|18-comic)[\\w.-]*\\.\\w+/(?:album|photo)s?/(\\d{3,9})',
    '(?:^|[^a-zA-Z0-9])[Jj][Mm]\\s*[-_:：#]?\\s*(\\d{3,9})(?!\\d)',
  ],
  idPattern: '^(?:[Jj][Mm])?(\\d{3,9})$',
  idExample: 'JM350234',
  imageHeaders: {
    Referer: 'https://18comic.vip/',
  },

  settings: [
    {
      key: 'apiDomain',
      type: 'select',
      label: 'API line',
      description: 'Automatic mode will try other lines in sequence when the request fails.',
      default: 'auto',
      options: [
        { value: 'auto', label: 'Auto' },
        { value: '0', label: 'Line 1' },
        { value: '1', label: 'Line 2' },
        { value: '2', label: 'Line 3' },
        { value: '3', label: 'Line 4' },
      ],
    },
    {
      key: 'imageStream',
      type: 'select',
      label: 'Image server',
      default: 'auto',
      options: [
        { value: 'auto', label: 'Auto' },
        { value: '1', label: 'Server 1' },
        { value: '2', label: 'Server 2' },
        { value: '3', label: 'Server 3' },
        { value: '4', label: 'Server 4' },
      ],
    },
  ],

  rankings: [{ key: 'ranking', label: 'Rankings', category: 'doujin', metric: 'Site popularity', feed: 'ranking' }],
  defaultFeed: 'promote',
  feeds: [
    { key: 'promote', label: 'Recommended' },
    { key: 'latest', label: 'Latest' },
    {
      key: 'ranking',
      label: 'Rankings',
      options: [
        {
          key: 'period',
          label: 'Period',
          default: 'mv_m',
          values: [
            { value: 'mv_t', label: 'Daily' },
            { value: 'mv_w', label: 'Weekly' },
            { value: 'mv_m', label: 'Monthly' },
            { value: 'mv', label: 'All time' },
          ],
        },
      ],
    },
    {
      key: 'category',
      label: 'Categories',
      options: [
        {
          key: 'category',
          label: 'Categories',
          default: 'doujin',
          values: [
            { value: 'doujin', label: 'Doujin' },
            { value: 'single', label: 'Single copy' },
            { value: 'short', label: 'Short' },
            { value: 'hanman', label: 'Korean comics' },
            { value: 'meiman', label: 'American comics' },
            { value: 'another', label: 'Other' },
            { value: 'doujin_cosplay', label: 'Cosplay' },
            { value: '3D', label: '3D' },
            { value: '禁漫漢化組', label: 'Forbidden comic Chinese group' },
          ],
        },
        {
          key: 'sort',
          label: 'Sort',
          default: 'mr',
          values: [
            { value: 'mr', label: 'Latest' },
            { value: 'mv', label: 'Most viewed' },
            { value: 'mv_w', label: 'Popular this week' },
            { value: 'tf', label: 'Like most' },
            { value: 'mp', label: 'Most pictures' },
          ],
        },
      ],
    },
    {
      key: 'tags',
      label: 'Categories',
      options: [
        {
          key: 'kind',
          label: 'Categories',
          default: 'latest',
          values: [
            { value: 'latest', label: 'Latest comics' },
            { value: 'cosplay', label: 'Cosplay' },
            { value: '3D', label: '3D' },
            { value: 'library', label: 'JM library' },
          ],
        },
        {
          key: 'hot',
          label: 'Popular keywords (all fields)',
          type: 'multi',
          default: [],
          values: jmThemes.hot.map(value => ({ value, label: value })),
        },
        {
          key: 'theme',
          label: 'Comic themes',
          type: 'multi',
          default: [],
          values: jmThemes.theme.map(value => ({ value, label: value })),
        },
        {
          key: 'role',
          label: 'Characters and roles',
          type: 'multi',
          default: [],
          values: jmThemes.role.map(value => ({ value, label: value })),
        },
        {
          key: 'play',
          label: 'Special themes',
          type: 'multi',
          default: [],
          values: jmThemes.play.map(value => ({ value, label: value })),
        },
        {
          key: 'other',
          label: 'Other',
          type: 'multi',
          default: [],
          values: jmThemes.other.map(value => ({ value, label: value })),
        },
        {
          key: 'sort',
          label: 'Sort',
          default: 'mr',
          values: [
            { value: 'mr', label: 'Latest' },
            { value: 'mv', label: 'Most viewed' },
            { value: 'mv_w', label: 'Popular this week' },
            { value: 'tf', label: 'Like most' },
            { value: 'mp', label: 'Most pictures' },
          ],
        },
      ],
    },
  ],

  searchHint: 'Search by title, author or tag; enter a work ID (e.g. 350234) to open it directly. In the tag scope, enter +全彩 +眼鏡 to match both tags.',
  searchFilters: [
    {
      key: 'sort',
      label: 'Sort',
      default: 'mr',
      values: [
        { value: 'mr', label: 'Latest' },
        { value: 'mv', label: 'Most viewed' },
        { value: 'mv_m', label: 'Popular this month' },
        { value: 'mv_w', label: 'Popular this week' },
        { value: 'mv_t', label: 'Popular today' },
        { value: 'tf', label: 'Like most' },
        { value: 'mp', label: 'Most pictures' },
      ],
    },
    {
      key: 'mainTag',
      label: 'Search scope',
      default: '0',
      values: [
        { value: '0', label: 'All' },
        { value: '1', label: 'Works' },
        { value: '2', label: 'Author' },
        { value: '3', label: 'Tags' },
        { value: '4', label: 'Characters on the stage' },
      ],
    },
  ],

  APP_VERSION: '2.0.16',
  TOKEN_SECRET: '18comicAPPContent',
  DATA_SECRET: '185Hcomic3PAPP7R',
  DOMAIN_SECRET: 'diosfjckwpqpdfjkvnqQjsik',
  DOMAIN_SERVERS: [
    'https://rup4a04-c02.tos-cn-hongkong.bytepluses.com/newsvr-2025.txt',
    'https://rup4a04-c01.tos-ap-southeast-1.bytepluses.com/newsvr-2025.txt',
    'https://rup4a04-c03.tos-cn-beijing.bytepluses.com.cn/newsvr-2025.txt',
  ],
  FALLBACK_IMAGE_HOST: 'https://cdn-msp.jmapinodeudzn.net',
  UA: 'Mozilla/5.0 (Linux; Android 10; K; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.0.0 Mobile Safari/537.36',

  async init() {
    const hosts = this.domains.filter(host => host !== '18comic.vip');
    this.apiHosts = hosts;
    const cached = this.store.get('domains') || [];
    this.routes = cached.filter(host => hosts.includes(host));
    if (!this.routes.length) this.routes = hosts.slice();
    this.imageHost = this.store.get('imageHost') || this.FALLBACK_IMAGE_HOST;
    this.preferred = 0;
    const lastRefresh = this.store.get('domainsAt', 0);
    if (Date.now() - lastRefresh > 6 * 3600 * 1000) await this.refreshDomains().catch(() => {});
    await this.refreshImageHost().catch(() => {});
  },

  async onSettingsChanged() {
    await this.refreshImageHost().catch(() => {});
  },

  async decrypt(data, secret) {
    const text = await Park.crypto.aesEcbDecrypt(String(data).trim(), await Park.crypto.md5Hex(secret));
    const start = text.search(/[[{]/);
    const end = Math.max(text.lastIndexOf('}'), text.lastIndexOf(']'));
    return JSON.parse(text.slice(start, end + 1));
  },

  async refreshDomains() {
    for (const url of this.DOMAIN_SERVERS) {
      try {
        const res = await this.http.get(url, { timeout: 8000 });
        if (!res.ok) continue;
        const body = String(res.body).replace(/^[^\x00-\x7f]+/, '');
        const json = await this.decrypt(body, this.DOMAIN_SECRET);
        const routes = Array.isArray(json.Server) ? json.Server.filter(host => this.apiHosts.includes(host)) : [];
        if (routes.length) {
          this.routes = [...new Set(routes)].slice(0, 6);
          this.store.set('domains', this.routes);
          this.store.set('domainsAt', Date.now());
          return this.routes;
        }
      } catch (e) {
        /* try next server */
      }
    }
    return this.routes;
  },

  async refreshImageHost() {
    const automatic = !this.config.imageStream || this.config.imageStream === 'auto';
    if (automatic && (!this.config.apiDomain || this.config.apiDomain === 'auto')) await this.ensureRoute();
    const stream = automatic ? this.selectedStream || '1' : this.config.imageStream;
    const setting = await this.api('/setting', { app_img_shunt: stream, express: '' });
    if (this.validImageHost(setting?.img_host)) {
      this.imageHost = String(setting.img_host).replace(/\/$/, '');
      this.store.set('imageHost', this.imageHost);
      const route = this.store.get('route');
      if (route) this.store.set('route', { ...route, imageHost: this.imageHost });
    }
  },

  async routeFingerprint() {
    const host = this.store.get('route')?.host || this.routes[0];
    try {
      const response = await this.http.get(`https://${host}/cdn-cgi/trace`, { mode: 'native', timeout: 4000 });
      const ip = response.ok && String(response.body).match(/^ip=([0-9a-fA-F:.]+)$/m)?.[1];
      return ip ? Park.crypto.sha256Hex(ip) : null;
    } catch (_) { return null; }
  },

  async ensureRoute() {
    if (this.routePending) return this.routePending;
    this.routePending = (async () => {
      const fingerprint = await this.routeFingerprint();
      const previous = this.store.get('route');
      let signature = `${this.routes.join('|')}:${this.config.imageStream || 'auto'}`;
      const reusable = fingerprint && previous?.fingerprint === fingerprint && previous.signature === signature && this.routes.includes(previous.host);
      let route = previous;
      if (!reusable) {
        let selected;
        try {
          selected = await this.probeRoutes();
        } catch (error) {
          if (!this.canSwitchRoute(error)) throw error;
          const before = this.routes.join('|');
          await this.refreshDomains();
          if (!this.routes.length || this.routes.join('|') === before) throw error;
          selected = await this.probeRoutes();
          signature = `${this.routes.join('|')}:${this.config.imageStream || 'auto'}`;
        }
        route = { ...selected, fingerprint, signature };
      }
      this.preferred = this.routes.indexOf(route.host);
      this.selectedStream = route.stream;
      if (route.imageHost) { this.imageHost = route.imageHost; this.store.set('imageHost', route.imageHost); }
      this.store.set('route', route);
      if (!reusable) route.fingerprint = await this.routeFingerprint();
      this.store.set('route', route);
      await this.store.flush();
      return route;
    })();
    try { return await this.routePending; } finally { this.routePending = null; }
  },

  validImageHost(value) {
    return typeof value === 'string' && /^https:\/\/[a-z0-9.-]+\/?$/i.test(value);
  },

  async catalogSample(host) {
    const sample = await this.requestApi(host, '/categories/filter', { page: 1, order: '', c: '0', o: 'mr' });
    const rows = sample?.content ?? sample?.list;
    if (!Array.isArray(rows)) throw Park.error('PARSE', 'The site returned an invalid result');
    return rows;
  },

  async probeRoutes() {
    const stream = this.config.imageStream && this.config.imageStream !== 'auto' ? this.config.imageStream : '1';
    const probes = await Promise.allSettled(this.routes.map(async host => {
      const start = Date.now();
      const setting = await this.requestApi(host, '/setting', { app_img_shunt: stream, express: '' });
      const imageHost = this.validImageHost(setting?.img_host) ? setting.img_host : undefined;
      // Some responses only include the app version and region. In that case, verify the API route by the business result.
      const sample = imageHost ? undefined : await this.catalogSample(host);
      return { host, setting, imageHost, sample, ms: Date.now() - start };
    }));
    const candidates = probes.filter(result => result.status === 'fulfilled').map(result => result.value);
    candidates.sort((a, b) => {
      const mainland = x => x.setting?.is_cn === 1 && x.setting?.cn_base_url === `https://${x.host}` ? 0 : 1;
      return mainland(a) - mainland(b) || a.ms - b.ms;
    });
    const best = candidates[0];
    if (!best) {
      // Prefer failures that need user action, such as sign-in or verification; otherwise return the first route's actual fault.
      const failures = probes.filter(result => result.status === 'rejected');
      const failure = failures.find(result => !this.canSwitchRoute(result.reason)) || failures[0];
      if (failure) throw failure.reason;
      throw Park.error('NETWORK', 'All prohibited comic lines are unavailable');
    }
    let selected = { stream, imageHost: best.imageHost };
    if (!this.config.imageStream || this.config.imageStream === 'auto') {
      const sample = best.sample ?? await this.catalogSample(best.host).catch(() => []);
      const sampleId = sample[0]?.id;
      const images = (await Promise.all(['1', '2', '3', '4'].map(async value => {
        try {
          if (!/^\d+$/.test(String(sampleId))) return null;
          const setting = await this.requestApi(best.host, '/setting', { app_img_shunt: value, express: '' });
          if (!this.validImageHost(setting?.img_host)) return null;
          const start = Date.now();
          const response = await this.http.get(`${String(setting.img_host).replace(/\/$/, '')}/media/albums/${sampleId}_3x4.jpg`, {
            mode: 'native', timeout: 6000, responseType: 'base64', headers: { Range: 'bytes=0-1023' },
          });
          if (!response.ok || !String(response.body).startsWith('/9j/')) return null;
          return { stream: value, imageHost: setting.img_host, ms: Date.now() - start };
        } catch (_) { return null; }
      }))).filter(Boolean).sort((a, b) => a.ms - b.ms);
      if (images.length) selected = images[0];
    }
    return { host: best.host, stream: selected.stream, imageHost: selected.imageHost };
  },

  async requestApi(domain, path, params, form) {
    const ts = Math.floor(Date.now() / 1000);
    const headers = this.headers(ts);
    headers.token = await Park.crypto.md5Hex(`${ts}${this.TOKEN_SECRET}`);
    const res = await this.http.request({ url: `https://${domain}${path}`, method: form ? 'POST' : 'GET', params, form, headers, timeout: 8000, mode: 'native' });
    // Gateway and sign-in errors may return HTML, so read the status first; a JSON parse failure must not mask the cause.
    if (res.status === 401) throw Park.error('LOGIN_REQUIRED', 'Sign-in required', { status: 401 });
    if (!res.ok) {
      const code = [408, 504].includes(res.status) ? 'TIMEOUT' : res.status === 429 ? 'RATE_LIMITED' : res.status === 404 ? 'NOT_FOUND' : 'HTTP';
      throw Park.error(code, 'Forbidden comic line {value0} exception (HTTP {value1})', {
        status: res.status, params: { value0: domain, value1: String(res.status) },
      });
    }
    const json = res.json();
    if (json.code === 401) throw Park.error('HTTP', 'Forbidden comic line {value0} exception (HTTP {value1})', {
      params: { value0: domain, value1: '401' },
    });
    if (json.code !== undefined && json.code !== 200) {
      const msg = json.errorMsg || json.message || `code ${json.code}`;
      if (/不存在|not found|找不到/i.test(msg)) throw Park.error('NOT_FOUND', msg);
      throw Park.error('HTTP', 'Forbidden comics: {value0}', { params: {value0: msg} });
    }
    return typeof json.data === 'string' ? this.decrypt(json.data, `${ts}${this.DATA_SECRET}`) : json.data;
  },

  domainOrder() {
    const fixed = this.config.apiDomain;
    if (fixed !== undefined && fixed !== 'auto') {
      if (!this.routes[Number(fixed)]) throw Park.error('CONFIG', 'The selected API route is unavailable. Select a different route.');
      return [Number(fixed)];
    }
    const order = [];
    for (let i = 0; i < this.routes.length; i++) order.push((this.preferred + i) % this.routes.length);
    return order;
  },

  // Connection, gateway or single-route response errors may switch routes in automatic mode; sign-in, verification and rate-limit errors are returned as the original error.
  canSwitchRoute(error) {
    return ['NETWORK', 'TIMEOUT', 'PARSE'].includes(error?.code)
      || (error?.code === 'HTTP' && error.status >= 500);
  },

  headers(ts) {
    return {
      Accept: '*/*',
      'Accept-Language': 'zh-CN,zh;q=0.9,en-US;q=0.8,en;q=0.7',
      Origin: 'https://localhost',
      Referer: 'https://localhost/',
      'X-Requested-With': 'com.example.app',
      'User-Agent': this.UA,
      Authorization: 'Bearer',
      tokenparam: `${ts},${this.APP_VERSION}`,
    };
  },

  /** Calls an API path on the first working domain and returns the decrypted `data`. */
  async api(path, params, form) {
    const automatic = !this.config.apiDomain || this.config.apiDomain === 'auto';
    if (automatic) await this.ensureRoute();
    let lastError = null;
    let refreshed = false;
    while (true) {
      for (const index of this.domainOrder()) {
        const domain = this.routes[index];
        try {
          const data = await this.requestApi(domain, path, params, form);
          this.preferred = index;
          return data;
        } catch (err) {
          if (!automatic || form || !this.canSwitchRoute(err)) throw err;
          this.store.set('route', null);
          lastError = err;
          continue;
        }
      }
      // Routes may rotate before the cache expires; after all of them fail, refresh once and retry.
      if (refreshed) break;
      refreshed = true;
      const before = this.routes.join('|');
      try { await this.refreshDomains(); } catch (_) {}
      if (!this.routes.length || this.routes.join('|') === before) break;
    }
    throw lastError || Park.error('NETWORK', 'All prohibited comic lines are unavailable');
  },

  cover(id) {
    return `${this.imageHost}/media/albums/${id}_3x4.jpg`;
  },

  cleanText(value) {
    return String(value || '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
  },

  toItem(e) {
    const cat = this.cleanText((e.category && e.category.title) || '');
    const sub = this.cleanText((e.category_sub && e.category_sub.title) || '');
    return {
      id: String(e.id),
      title: this.cleanText(e.name) || `JM${e.id}`,
      subtitle: this.cleanText(Array.isArray(e.author) ? e.author.join(', ') : e.author),
      cover: this.cover(e.id),
      coverAspect: 0.75,
      category: sub && sub !== cat ? `${cat}·${sub}` : cat,
      likes: Park.utils.toInt(e.likes),
      views: Park.utils.toInt(e.total_views),
      uploaded: e.update_at ? Park.utils.formatDate(e.update_at) : '',
    };
  },

  pageOf(data, page) {
    const rows = data?.content ?? data?.list;
    if (!Array.isArray(rows)) throw Park.error('PARSE', 'The site returned an invalid result');
    const items = rows.map((e) => this.toItem(e));
    const total = Park.utils.toInt(data.total, 0);
    const totalPages = total ? Math.ceil(total / 80) : null;
    return { items, page, totalPages, total, hasNext: totalPages ? page < totalPages : items.length >= 80 };
  },


  pickedTags(options) {
    const picked = [];
    const seen = new Set();
    for (const [key, allowed] of Object.entries(jmThemes)) {
      const raw = options[key];
      const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
      for (const item of list) {
        const name = String(item || '').trim();
        if (!name) continue;
        if (!allowed.includes(name)) throw Park.error('CONFIG', 'Invalid filter parameters');
        if (seen.has(name)) continue;
        seen.add(name);
        picked.push(name);
      }
    }
    return picked;
  },

  async themeFeed(options, page) {
    const kind = String(options.kind || 'latest');
    if (!['latest', 'cosplay', '3D', 'library'].includes(kind)) throw Park.error('CONFIG', 'Invalid filter parameters');
    const sort = String(options.sort || 'mr');
    if (!['mr', 'mv', 'mv_w', 'tf', 'mp'].includes(sort)) throw Park.error('CONFIG', 'Invalid filter parameters');
    const tags = this.pickedTags(options);
    const extra = kind === 'cosplay' ? '角色扮演' : kind === '3D' ? '3D' : kind === 'library' ? '禁漫书库' : '';
    if (extra && !tags.includes(extra)) tags.unshift(extra);
    if (!tags.length) return this.filter('0', sort, page);
    // The c parameter of /categories/filter only accepts site categories; tag names are ignored and fall back to all latest.
    // Popular keywords include author and work names; use all-field matching only when this group or a special category is involved.
    const data = await this.api('/search', {
      search_query: tags.map((name) => '+' + name).join(' '),
      page,
      o: sort,
      main_tag: extra || options.hot?.length ? '0' : '3',
    });
    return this.pageOf(data, page);
  },

  async feed(key, req) {
    const page = Math.max(1, req.page || 1);
    const o = req.options || {};
    if (key === 'promote') {
      const data = await this.api('/promote', { page: 0 });
      if (!Array.isArray(data)) throw Park.error('PARSE', 'The site returned an invalid result');
      const sections = data
        .filter((s) => !['library', 'novels'].includes(s.type) && Array.isArray(s.content) && s.content.length)
        .map((s) => ({ title: String(s.title || '').replace(/→.*$/, '').trim(), items: s.content.map((e) => this.toItem(e)) }));
      return { sections, page: 1, hasNext: false };
    }
    if (key === 'latest') return this.filter('0', 'mr', page);
    if (key === 'ranking') return this.filter('0', o.period || 'mv_m', page);
    if (key === 'tags') return this.themeFeed(o, page);
    return this.filter(o.category || 'doujin', o.sort || 'mr', page);
  },

  async filter(category, order, page) {
    const data = await this.api('/categories/filter', { page, order: '', c: category, o: order });
    return this.pageOf(data, page);
  },

  async search(req) {
    const page = Math.max(1, req.page || 1);
    const f = req.filters || {};
    const keyword = String(req.keyword || '').trim().replace(/^jm\s*(?=\d+$)/i, '');
    // The search endpoint returns nothing without a keyword: browse everything in the chosen order instead.
    if (!keyword) return this.filter('0', f.sort || 'mr', page);
    const data = await this.api('/search', {
      search_query: keyword,
      page,
      o: f.sort || 'mr',
      main_tag: f.mainTag || '0',
    });
    if (data && data.redirect_aid) {
      const d = await this.detail(String(data.redirect_aid));
      return { items: [d], page: 1, totalPages: 1, hasNext: false };
    }
    return this.pageOf(data, page);
  },

  async random() {
    const first = await this.filter('0', 'mr', 1);
    const pages = Math.max(1, Math.min(first.totalPages || 1, 200));
    const page = 1 + Math.floor(Math.random() * pages);
    const listing = page === 1 ? first : await this.filter('0', 'mr', page);
    const items = listing.items.length ? listing.items : first.items;
    if (!items.length) throw Park.error('NOT_FOUND', 'There is no random work');
    return items[Math.floor(Math.random() * items.length)].id;
  },

  resolveContentLink(value) {
    let url; try { url = new URL(String(value)); } catch (_) { return null; }
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.port ||
        !['18comic.vip', 'www.18comic.vip'].includes(url.hostname)) return null;
    const match = /^\/albums?\/(\d{3,9})\/?$/.exec(url.pathname);
    return match ? {type: 'work', id: match[1]} : {type: 'external', url: url.href};
  },

  commentBody(html) {
    return Park.comments.html(html, this.homepage).flatMap(part => {
      if (part.type !== 'text') return [part];
      const out = [], value = part.text || '', pattern = /(?:\bJM\s*[-_:：#]?\s*|车号\s*[:：#]?\s*)([1-9]\d{2,8})(?!\d)|([1-9]\d{4,6})(?!\d)/gi;
      let start = 0, match;
      while ((match = pattern.exec(value))) {
        const before = value.slice(0, match.index), after = value.slice(pattern.lastIndex);
        const explicit = !!match[1];
        if (/[\w./:@%?=&+\-]$/.test(before) || /^[\w./:@%?=&+\-]/.test(after)) continue;
        if (!explicit && (/(?:^|[^\d])(?:第|楼层|楼|数量|金额|点赞|阅读|浏览|版本|日期|价格|页数)\s*$/.test(before) ||
            /^\s*(?:年|月|日|时|分|秒|楼|层|元|个|次|张|页|赞|条|views?\b|likes?\b|pages?\b)/i.test(after))) continue;
        if (match.index > start) out.push({type: 'text', text: value.slice(start, match.index)});
        out.push({type: 'link', text: match[0], url: this.homepage + '/album/' + (match[1] || match[2]) + '/'});
        start = pattern.lastIndex;
      }
      if (start < value.length) out.push({type: 'text', text: value.slice(start)});
      return out;
    });
  },

  async comments(value, req = {}) {
    const id = String(value), page = Math.max(1, Math.floor(Number(req.page) || 1));
    if (!/^\d{3,9}$/.test(id)) throw Park.error('NOT_FOUND', 'Invalid work ID');
    if (req.parentId) throw Park.error('UNSUPPORTED', 'Comments are unavailable for this content');
    const data = await this.api('/forum', {mode: 'manhua', aid: id, page});
    if (!Array.isArray(data?.list) || !/^\d+$/.test(String(data.total))) throw Park.error('PARSE', 'Invalid comment data');
    const parse = (c, parentId) => {
      if (!c.CID || typeof c.content !== 'string') throw Park.error('PARSE', 'Invalid comment data');
      const replies = (Array.isArray(c.replys) ? c.replys : []).map(r => parse(r, String(c.CID))).filter(r => r.body.length);
      return {id: String(c.CID), author: {name: String(c.nickname || c.username || c.name || ''),
        avatar: Park.comments.url(c.photo, this.imageHost) || undefined}, body: this.commentBody(c.content),
        date: c.addtime || c.update_at, likes: Number(c.likes) || 0, spoiler: c.spoiler === true || String(c.spoiler) === '1',
        parentId: parentId || (Number(c.parent_CID) ? String(c.parent_CID) : undefined), replies,
        replyCount: replies.length};
    };
    return {items: data.list.map(c => parse(c)).filter(c => c.body.length), total: Number(data.total), hasNext: page * 10 < Number(data.total)};
  },

  async detail(id) {
    const aid = String(id).replace(/^jm/i, '');
    const d = await this.api('/album', { id: aid });
    if (!d || !d.name) throw Park.error('NOT_FOUND', 'JM{value0} does not exist', { params: {value0: aid} });
    const series = (d.series || []).slice().sort((a, b) => Number(a.sort) - Number(b.sort));
    const chapters = series.length
      ? series.map((e) => ({ id: String(e.id), title: String(e.name || '').trim() || `Chapter ${e.sort}` }))
      : null;
    // The site may use empty strings as placeholders. Skip empty entries and keep real names with their search syntax.
    const names = (list) => (list || []).filter((name) => typeof name === 'string' && name.trim());
    const authors = names(d.author);
    const group = (label, list, mainTag) =>
      list.length
        ? { namespace: label, label, tags: list.map((name) => ({
          name, keyword: name, filters: { mainTag },
          searchTerm: mainTag === '3' && /^[^\s+"|-]+$/u.test(name) ? '+' + name : undefined,
        })) }
        : null;
    return {
      id: aid,
      title: this.cleanText(d.name) || `JM${aid}`,
      subtitle: `JM${aid}`,
      cover: this.cover(aid),
      url: `https://18comic.vip/album/${aid}/`,
      authors,
      pages: Park.utils.toInt(d.total_photos, 0),
      likes: Park.utils.toInt(d.likes),
      views: Park.utils.toInt(d.total_views),
      uploaded: Park.utils.formatDate(d.addtime),
      description: String(d.description || '').trim(),
      comments: Park.utils.toInt(d.comment_total),
      tags: [
        group('Author', authors, '2'),
        group('Works', names(d.works), '1'),
        group('Characters on the stage', names(d.actors), '4'),
        group('Tags', names(d.tags), '3'),
      ].filter(Boolean),
      chapters,
      related: (d.related_list || []).map((e) => this.toItem(e)),
    };
  },

  /** Number of strips an image was cut into (0 = not scrambled). */
  segments(photoId, filename, hash) {
    const pid = Number(photoId);
    if (pid < 220980) return 0;
    if (pid < 268850) return 10;
    const mod = pid < 421926 ? 10 : 8;
    return (hash.charCodeAt(hash.length - 1) % mod) * 2 + 2;
  },

  async chapter(id, chapterId) {
    const pid = String(chapterId && chapterId !== '_' ? chapterId : id).replace(/^jm/i, '');
    const d = await this.api('/chapter', { id: pid });
    const images = (d && d.images) || [];
    if (!images.length) throw Park.error('NOT_FOUND', 'Chapter has no picture');
    const names = images.map((name) => name.replace(/\.[^.]+$/, ''));
    const hashes = await Park.crypto.md5Hex(names.map((n) => `${pid}${n}`));
    return {
      pages: images.map((name, i) => {
        const n = name.toLowerCase().endsWith('.gif') ? 0 : this.segments(pid, names[i], hashes[i]);
        const page = { url: `${this.imageHost}/media/photos/${pid}/${name}` };
        if (n > 1) page.transform = { type: 'unscramble-strips', segments: n };
        return page;
      }),
    };
  },
});

// This plugin declares its own update subscription dimensions and keeps the existing browse entries.
Park.enableUpdateSubscriptions(Park.__pending, {"dimensions":[{"key":"search","label":"Search keyword","hint":"Enter a work, author or topic keyword"},{"key":"filter","label":"Tag or author filter","hint":"Add from the detail page tag menu"},{"key":"work","label":"Serial work","hint":"Work ID or detail link"}],"searchFilters":{"sort":"mr"}});

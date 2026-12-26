/*
 * PicACG — app API at picaapi.picacomic.com.
 * Every request is signed: HMAC-SHA256(secret, lower(path + time + nonce + METHOD + apiKey)), where
 * `path` is the exact path + query used in the request (no leading slash). Headers must mimic the app
 * or sign-in fails with misleading errors. Everything requires an account; the token lasts ~7 days and
 * is refreshed automatically only for explicitly enabled managed accounts.
 */
Park.register({
  i18n: {
    "en": { "CG雜圖": "CG miscellaneous pictures", "SAO 刀劍神域": "SAO Sword Art Online", "偽娘哲學": "Transvestite philosophy", "單行本": "Single book", "嗶咔漢化": "Bika Chinese version", "圓神領域": "Circle God Realm", "大家都在看": "Everyone is watching", "大濕推薦": "Great wet recommendation", "妹妹系": "Sister series", "姐姐系": "Sister system", "官方都在看": "Officials are watching", "強暴": "Rape", "後宮閃光": "Harem flash", "性轉換": "Sexual conversion", "扶他樂園": "Futa Paradise", "東方": "East", "歐美": "Europe and America", "生肉": "Untranslated", "百合花園": "Lily Garden", "碧藍幻想": "Granblue Fantasy", "禁書目錄": "List of banned books", "純愛": "Pure love", "耽美花園": "Danmei Garden", "艦隊收藏": "Fleet Collection", "英語 ENG": "English ENG", "足の恋": "Foot love", "那年今天": "That year today", "重口地帶": "Heavy area", "長篇": "Long story", "非人類": "Non-human"},
  },
  key: 'pica',
  name: 'PicACG',
  version: '0.0.18', minAppVersion: '0.9.2',
  type: 'comic',
  category: 'doujin',
  color: '#EC97B6',
  icon: 'https://manhuabika.com/favicon.ico',
  description: 'A well-established comic community with rich partitions, supporting multi-chapter serialization (account required)',
  homepage: 'https://manhuabika.com',
  domains: ['manhuabika.com', 'picacomic.com'],
  language: 'zh',
  linkPatterns: ['(?:picacomic|manhuabika|bika)[\\w.-]*/[\\w/#?=&-]*?([0-9a-f]{24})'],
  idPattern: '^([0-9a-f]{24})$',
  idExample: '5821859b5f6b9a4f93dbf6e9',
  imageHeaders: {},
  network: { vpnHint: true },

  settings: [
    {
      key: 'managedAccount',
      type: 'switch',
      label: 'Use an automatically managed dedicated account',
      description: 'After confirmation, a dedicated account is registered automatically. Credentials stay on this device for automatic sign-in.',
      default: false,
    },
    {
      key: 'channel',
      type: 'select',
      label: 'Server',
      default: 'auto',
      options: [
        { value: 'auto', label: 'Auto' },
        { value: '1', label: 'Server 1' },
        { value: '2', label: 'Server 2' },
        { value: '3', label: 'Server 3' },
      ],
    },
    {
      key: 'quality',
      type: 'select',
      label: 'Picture quality',
      default: 'original',
      options: [
        { value: 'original', label: 'Original picture' },
        { value: 'high', label: 'High' },
        { value: 'medium', label: 'Medium' },
        { value: 'low', label: 'Low (province traffic)' },
      ],
    },
  ],

  // The empty credentials object only keeps the legacy manual-account check working; identity data is never written to disk.
  async init() {
    const legacy = this.store.get('credentials');
    if (legacy && (legacy.password !== undefined || legacy.email !== undefined || this.store.get('name') != null)) {
      this.store.set('credentials', {});
      this.store.set('name', null);
      await this.store.flush();
    }
  },

  account: {
    type: 'password',
    title: 'PicACG account',
    hint: 'Manual sign-in saves only the token. Sign in again when it expires.',
    required: true,
    managedAccount: true,
    registerUrl: 'https://manhuabika.com/pregister/?',
    fields: [
      { key: 'email', label: 'User name/email' },
      { key: 'password', label: 'Password', secret: true },
    ],
    async login(values) {
      const email = String(values.email || '').trim();
      const password = String(values.password || '');
      if (!email || !password) throw Park.error('LOGIN_REQUIRED', 'Enter your username and password');
      if (this.config.managedAccount) throw Park.error('CONFIG', 'Disable automatic account management before configuring your own account');
      const token = await this.signIn(email, password);
      this.store.set('credentials', {});
      this.store.set('token', token);
      const profile = await this.request('users/profile').catch(() => null);
      const name = (profile && profile.user && profile.user.name) || email;
      this.store.set('name', null);
      await this.store.flush();
      return { name };
    },
    async enableManaged() {
      if (!this.config.managedAccount) throw Park.error('CONFIG', 'Confirm that you want to enable automatic account management first');
      if (this.store.get('credentials')) throw Park.error('CONFIG', 'A manually configured account is signed in. Sign out before enabling a dedicated account');
      await this.ensureSession(undefined, true);
      return { name: this.activeAccount().name || this.activeAccount().email };
    },
    async logout() {
      if (this.config.managedAccount) {
        const account = this.store.get('managedAccount');
        if (account) this.store.set('managedAccount', { ...account, token: null });
        await this.store.flush();
        return;
      }
      this.store.set('token', null);
      this.store.set('credentials', null);
      this.store.set('name', null);
      await this.store.flush();
    },
    async status() {
      const account = this.activeAccount();
      return { loggedIn: !!(account && account.token), configured: !!(account && (account.token || (account.email && account.password))), name: account && (account.name || account.email) || '' };
    },
  },

  defaultFeed: 'ranking',
  feeds: [
    {
      key: 'ranking',
      label: 'Rankings',
      options: [
        {
          key: 'period',
          label: 'Period',
          default: 'H24',
          values: [
            { value: 'H24', label: '24 hours' },
            { value: 'D7', label: '7 days' },
            { value: 'D30', label: '30 days' },
          ],
        },
      ],
    },
    { key: 'random', label: 'Just take a look' },
    {
      key: 'category',
      label: 'Partition',
      options: [
        {
          key: 'category',
          label: 'Partition',
          default: '全彩',
          values: [
            '大家都在看', '大濕推薦', '那年今天', '官方都在看', '嗶咔漢化', '全彩', '長篇', '同人', '短篇',
            '圓神領域', '碧藍幻想', 'CG雜圖', '英語 ENG', '生肉', '純愛', '百合花園', '耽美花園', '偽娘哲學',
            '後宮閃光', '扶他樂園', '單行本', '姐姐系', '妹妹系', 'SM', '性轉換', '足の恋', '人妻', 'NTR',
            '強暴', '非人類', '艦隊收藏', 'Love Live', 'SAO 刀劍神域', 'Fate', '東方', 'WEBTOON', '禁書目錄',
            '歐美', 'Cosplay', '重口地帶',
          ].map((c) => ({ value: c, label: c })),
        },
        {
          key: 'sort',
          label: 'Sort',
          default: 'dd',
          values: [
            { value: 'dd', label: 'Newest first' },
            { value: 'da', label: 'Oldest first' },
            { value: 'ld', label: 'The most love' },
            { value: 'vd', label: 'Most viewed' },
          ],
        },
      ],
    },
  ],

  searchHint: 'Keywords are ordinary text and can be filtered with partitions',
  searchFilters: [
    {
      key: 'sort',
      label: 'Sort',
      default: 'dd',
      values: [
        { value: 'dd', label: 'Newest first' },
        { value: 'da', label: 'Oldest first' },
        { value: 'ld', label: 'The most love' },
        { value: 'vd', label: 'Most viewed' },
      ],
    },
  ],

  BASE: 'https://picaapi.picacomic.com/',
  API_KEY: 'C69BAF41DA5ABD1FFEDC6D2FEA56B',
  SECRET: '~d}$Q7$eIni=V)9\\RK/P.RM4;9[7|@/CA}b~OW!3?EV`:<>M7pddUBL5n|0/*Cn',

  async routeFingerprint() {
    try {
      const previous = this.store.get('route');
      const response = await this.http.get(this.BASE + 'cdn-cgi/trace', {
        mode: 'native', timeout: 4000, connectAddress: previous?.address || undefined, followRedirects: false,
      });
      const ip = response.ok && String(response.body).match(/^ip=([0-9a-fA-F:.]+)$/m)?.[1];
      return ip ? Park.crypto.sha256Hex(ip) : null;
    } catch (_) { return null; }
  },

  async ensureRoute() {
    if (this.routePending) return this.routePending;
    this.routePending = (async () => {
      const fingerprint = await this.routeFingerprint();
      const previous = this.store.get('route');
      const signature = this.config.channel || 'auto';
      const reusable = fingerprint && previous?.fingerprint === fingerprint && previous.signature === signature;
      const route = reusable
        ? previous : { ...await this.probeRoutes(), fingerprint, signature };
      this.store.set('route', route);
      if (!reusable) route.fingerprint = await this.routeFingerprint();
      this.store.set('route', route);
      await this.store.flush();
      return route;
    })();
    try { return await this.routePending; } finally { this.routePending = null; }
  },

  async probeRoutes() {
    // The startup config is only a TCP address hint; credentials always go to the original HTTPS host with certificate verification.
    let addresses = ['104.19.53.76'];
    try {
      const response = await this.http.get('http://68.183.234.72/init', { mode: 'native', timeout: 4000, followRedirects: false });
      const data = response.ok ? response.json() : {};
      if (Array.isArray(data.addresses)) addresses = [...new Set([...data.addresses.filter(x => typeof x === 'string' && /^(?:\d{1,3}\.){3}\d{1,3}$/.test(x)), ...addresses])].slice(0, 3);
    } catch (_) {}
    const fixed = this.config.channel;
    const channels = ['1', '2', '3'].includes(fixed) ? [fixed] : ['1', '2', '3'];
    const candidates = (await Promise.all([undefined, ...addresses].map(async address => {
      const results = [];
      for (const channel of channels) {
        const start = Date.now();
        try {
          const response = await this.http.get(this.BASE + 'categories', {
            mode: 'native', timeout: 6000, connectAddress: address, followRedirects: false,
            headers: await this.headersFor('GET', 'categories', channel, true),
          });
          const json = response.json();
          if ((response.status === 200 && json.code === 200) || (response.status === 401 && json.code === 401)) {
            results.push({ address, channel, ms: Date.now() - start });
          }
        } catch (error) { if (['NETWORK', 'TIMEOUT'].includes(error?.code)) break; }
      }
      return results;
    }))).flat().sort((a, b) => a.ms - b.ms);
    if (!candidates.length) throw Park.error('NETWORK', 'PicACG: {value0}', { params: {value0: 'NETWORK'} });
    return candidates[0];
  },

  async headersFor(method, path, channel, anonymous = false) {
    const time = String(Math.floor(Date.now() / 1000));
    const nonce = (await Park.crypto.uuid()).replace(/-/g, '');
    const raw = `${path}${time}${nonce}${method}${this.API_KEY}`.toLowerCase();
    const headers = {
      'api-key': this.API_KEY,
      accept: 'application/vnd.picacomic.com.v1+json',
      // Authentication goes directly to the API hostname: app-channel 2/3 can return 1023.
      'app-channel': path.startsWith('auth/') ? '1' : channel || '1',
      time,
      nonce,
      signature: await Park.crypto.hmacSha256Hex(this.SECRET, raw),
      'app-version': '2.2.1.3.3.4',
      'app-uuid': 'defaultUuid',
      'image-quality': this.config.quality || 'original',
      'app-platform': 'android',
      'app-build-version': '45',
      'User-Agent': 'okhttp/3.8.1',
      'Content-Type': 'application/json; charset=UTF-8',
    };
    const account = anonymous ? null : this.activeAccount();
    const token = account && account.token;
    if (token) headers.authorization = token;
    return headers;
  },

  async send(method, path, body) {
    let route = await this.ensureRoute();
    const request = () => this.http.request({
      url: this.BASE + path,
      method,
      readOnly: path.startsWith('comics/advanced-search?'),
      mode: 'native',
      connectAddress: route.address,
      followRedirects: false,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    let headers = await this.headersFor(method, path, route.channel);
    let res;
    try { res = await request(); }
    catch (error) {
      this.store.set('route', null);
      if (method !== 'GET' || body !== undefined) throw error;
      route = await this.ensureRoute();
      headers = await this.headersFor(method, path, route.channel);
      res = await request();
    }
    let json = {};
    try {
      json = res.json();
    } catch (e) {
      /* non-JSON error page */
    }
    if (!json || typeof json !== 'object' || Array.isArray(json)) json = {};
    if (path === 'auth/register' || path === 'auth/sign-in') {
      const stage = path === 'auth/register' ? 'registration' : 'sign-in';
      const code = Number.isInteger(json.code) ? json.code : 'unknown';
      const error = /^\d{1,6}$/.test(String(json.error || '')) ? String(json.error) : 'none';
      this.log(`PicACG ${stage} response: HTTP ${res.status}, business code ${code}, error code ${error}`);
    }
    return { status: res.status, json };
  },

  async signIn(email, password) {
    const { status, json } = await this.send('POST', 'auth/sign-in', { email, password });
    const token = json && json.data && json.data.token;
    if (status !== 200 || !token) {
      throw Park.error('LOGIN_REQUIRED', 'PicACG sign-in failed: {value0}', { params: {value0: (json && (json.message || json.error)) || 'HTTP ' + status},
        status,
        rateLimited: status === 429 || String(json.error) === '1023',
        invalidCredentials: status === 400 && (String(json.error) === '1004' || /invalid (?:email|account) or password/i.test(String(json.message || ''))),
      });
    }
    return token;
  },

  activeAccount() {
    if (this.config.managedAccount && !this.store.get('credentials')) return this.store.get('managedAccount');
    const credentials = this.store.get('credentials');
    return credentials ? { token: this.store.get('token') } : null;
  },

  /** Shared login promise prevents concurrent feed/detail requests from repeatedly refreshing. */
  async ensureSession(staleToken, force = false) {
    const current = this.activeAccount();
    if (current && current.token && (staleToken === undefined || current.token !== staleToken)) return;
    if (!this.config.managedAccount || this.store.get('credentials')) {
      if (current?.token) {
        this.store.set('token', null);
        await this.store.flush();
        throw Park.error('LOGIN_REQUIRED', 'Your PicACG session has expired');
      }
      throw Park.error('LOGIN_REQUIRED', 'Sign in to use PicACG');
    }
    if (this._sessionPending) return this._sessionPending;
    const run = this.restoreSession(force);
    this._sessionPending = run;
    try { await run; } finally { this._sessionPending = null; }
  },

  async restoreSession(force) {
    const managed = this.config.managedAccount && !this.store.get('credentials');
    const account = managed && this.store.get('managedAccount');
    if (account && account.retryAt > Date.now() && (!force || account.rateLimited)) {
      const minutes = Math.max(1, Math.ceil((account.retryAt - Date.now()) / 60000));
      throw Park.error('LOGIN_REQUIRED', 'Please wait {value0} minutes before retrying this PicACG account', { params: {value0: minutes} });
    }
    try {
      await this.loginSession();
    } catch (error) {
      if (managed) {
        const saved = this.store.get('managedAccount');
        if (saved) {
          const failures = (Number(saved.failures) || 0) + 1;
          const delay = Math.min(24 * 3600000, (error.rateLimited ? 6 * 3600000 : 600000) * Math.pow(2, failures - 1));
          this.store.set('managedAccount', { ...saved, failures, retryAt: Date.now() + delay, rateLimited: !!error.rateLimited });
          // Preserve the original failure; persistence failure still prohibits external requests.
          await this.store.flush().catch(() => {});
        }
      }
      throw error;
    }
  },

  async loginSession() {
    // Only explicitly enabled dedicated accounts may register or sign in again automatically.
    if (!this.config.managedAccount || this.store.get('credentials')) throw Park.error('LOGIN_REQUIRED', 'Sign in to use PicACG');
    let account = this.store.get('managedAccount');
    if (!account) {
      const id = (await Park.crypto.uuid()).replace(/-/g, '');
      const password = (await Park.crypto.uuid()).replace(/-/g, '');
      account = { email: 'hp' + id.slice(0, 20), password, registered: false, token: null, name: '' };
      this.store.set('managedAccount', account);
      // Registration must never run unless this account is already recoverable from disk.
      await this.store.flush();
    }
    let token;
    for (let attempt = 0; attempt < 2; attempt++) {
      const registering = !account.registered;
      if (registering) {
        await this.store.flush();
        const { status, json } = await this.send('POST', 'auth/register', {
          // Keep the display name short; the API rejects a 22-character name with error 1009.
          email: account.email, password: account.password, name: account.email.slice(0, 12),
          birthday: '2000-01-01', gender: 'm',
          question1: '1', question2: '2', question3: '3',
          answer1: '1', answer2: '2', answer3: '3',
        });
        const success = status === 200 && json.code === 200 && json.message === 'success' && !json.error;
        const exists = status === 400 && (String(json.error) === '1008' || /(?:email|account) is already exist/i.test(String(json.message || '')));
        if (!success && !exists) {
          throw Park.error('HTTP', 'PicACG registration failed: {value0}', { params: {value0: json.message || json.error || 'HTTP ' + status}, status, rateLimited: status === 429 || String(json.error) === '1023' });
        }
        // An existing username alone does not prove these saved credentials belong to it.
        if (success) {
          account = { ...account, registered: true };
          this.store.set('managedAccount', account);
          await this.store.flush();
        }
      }
      this.store.set('managedAccount', { ...account, token: null });
      try {
        token = await this.signIn(account.email, account.password);
        break;
      } catch (error) {
        if (!error.invalidCredentials) throw error;
        account = { ...account, registered: false, token: null };
        this.store.set('managedAccount', account);
        await this.store.flush();
        // Recover a rejected registration marker once, preserving the same identity.
        // A newly registered account must not cause an immediate registration loop.
        if (registering || attempt > 0) throw error;
      }
    }
    account = { ...account, registered: true };
    this.store.set('managedAccount', { ...account, token, failures: 0, retryAt: 0, rateLimited: false });
    await this.store.flush();
    const profile = await this.send('GET', 'users/profile').catch(() => null);
    const name = profile && profile.json && profile.json.data && profile.json.data.user && profile.json.data.user.name || account.email;
    this.store.set('managedAccount', { ...account, token, name, failures: 0, retryAt: 0, rateLimited: false });
    await this.store.flush();
  },

  /** Authenticated request; returns `data`. Only managed accounts re-authenticate on 401. */
  async request(path, body) {
    const method = body === undefined ? 'GET' : 'POST';
    await this.ensureSession();
    for (let attempt = 0; attempt < 2; attempt++) {
      const token = this.activeAccount() && this.activeAccount().token;
      const { status, json } = await this.send(method, path, body);
      if (status === 401 && attempt === 0) {
        await this.ensureSession(token);
        continue;
      }
      if (status === 401) {
        const active = this.activeAccount();
        if (active && active.token === token) {
          if (this.config.managedAccount && !this.store.get('credentials')) this.store.set('managedAccount', { ...active, token: null });
          else this.store.set('token', null);
          await this.store.flush();
        }
        throw Park.error('LOGIN_REQUIRED', 'Your PicACG session has expired');
      }
      if (status === 400 || status === 404) throw Park.error('NOT_FOUND', 'PicACG: {value0}', { params: {value0: json.message || 'Content not found'} });
      if (status !== 200) throw Park.error('HTTP', 'PicACG request failed: HTTP {value0} {value1}', { params: {value0: status, value1: json.message || ''}, status });
      return json.data || {};
    }
    throw Park.error('LOGIN_REQUIRED', 'Your PicACG session has expired');
  },

  imageUrl(m) {
    if (!m || !m.path) return '';
    const server = String(m.fileServer || 'https://storage1.picacomic.com').replace(/\/$/, '');
    return m.path.startsWith('http') ? m.path : `${server}/static/${m.path}`;
  },

  toItem(c) {
    return {
      id: String(c._id),
      title: String(c.title || '').trim(),
      subtitle: String(c.author || '').trim(),
      cover: this.imageUrl(c.thumb),
      coverAspect: 0.72,
      pages: Number(c.pagesCount) || 0,
      likes: Number(c.totalLikes !== undefined ? c.totalLikes : c.likesCount) || 0,
      views: Number(c.totalViews !== undefined ? c.totalViews : c.viewsCount) || null,
      category: (c.categories || [])[0] || '', // one category keeps the cover badge readable
      badge: c.finished ? 'Complete' : '',
      tags: c.tags || [],
    };
  },

  comicList(rows) {
    if (!Array.isArray(rows)) throw Park.error('PARSE', 'The site returned an invalid result');
    return rows;
  },

  pageOf(comics, page) {
    const docs = this.comicList(comics?.docs);
    const totalPages = Number(comics.pages) || null;
    return {
      items: docs.filter((d) => d && d._id).map((d) => this.toItem(d)),
      page,
      totalPages,
      total: Number.isFinite(Number(comics.total)) && comics.total != null ? Number(comics.total) : null,
      hasNext: !!totalPages && page < totalPages,
    };
  },

  async feed(key, req) {
    const page = Math.max(1, req.page || 1);
    const o = req.options || {};
    if (key === 'ranking') {
      const data = await this.request(`comics/leaderboard?tt=${o.period || 'H24'}&ct=VC`);
      return { items: this.comicList(data.comics).map((c) => this.toItem(c)), page: 1, totalPages: 1, hasNext: false };
    }
    if (key === 'random') {
      const data = await this.request('comics/random');
      return { items: this.comicList(data.comics).map((c) => this.toItem(c)), page, hasNext: true };
    }
    const c = encodeURIComponent(o.category || '全彩');
    const data = await this.request(`comics?page=${page}&c=${c}&s=${o.sort || 'dd'}`);
    return this.pageOf(data.comics, page);
  },

  async search(req) {
    const page = Math.max(1, req.page || 1);
    const f = req.filters || {};
    const body = { keyword: String(req.keyword || '').trim(), sort: f.sort || 'dd' };
    if (f.category) body.categories = [f.category];
    const data = await this.request(`comics/advanced-search?page=${page}`, body);
    return this.pageOf(data.comics, page);
  },
  async comments(value, req = {}) {
    const id = String(value), parent = req.parentId == null ? null : String(req.parentId);
    let page = Number(req.page || 1);
    if (req.cursor) {
      let cursor;
      try { cursor = JSON.parse(String(req.cursor)); } catch { throw Park.error('CONFIG', 'Invalid comment data'); }
      if (cursor?.id !== id || cursor.parent !== parent || !Number.isSafeInteger(cursor.page)) throw Park.error('CONFIG', 'Invalid comment data');
      page = cursor.page;
    }
    if (!/^[0-9a-f]{24}$/.test(id) || (parent && !/^[0-9a-f]{24}$/.test(parent)) ||
        !Number.isSafeInteger(page) || page < 1 || page > 10000) throw Park.error('CONFIG', 'Invalid comment data');
    const data = await this.request(parent ? `comments/${parent}/childrens?page=${page}` : `comics/${id}/comments?page=${page}`);
    const comments = data?.comments;
    if (!Array.isArray(comments?.docs) || Number(comments.page) !== page ||
        !Number.isSafeInteger(comments.pages) || comments.pages < 0) throw Park.error('PARSE', 'Invalid comment data');
    const rows = !parent && page === 1 ? [...(data.topComments || []), ...comments.docs] : comments.docs;
    const items = [], seen = new Set();
    for (const row of rows) {
      const cid = row._id || row.id;
      if (!/^[0-9a-f]{24}$/.test(cid || '') || row._comic !== id ||
          (parent && row._parent !== parent)) throw Park.error('PARSE', 'Invalid comment data');
      if (seen.has(cid) || row.hide === true) continue;
      seen.add(cid);
      const content = typeof row.content === 'string' ? row.content : '';
      if (!content.trim()) continue;
      const author = row._user || {}, replies = Number(row.commentsCount) || 0;
      items.push({id: cid, parentId: parent || undefined,
        author: {name: String(author.name || ''), avatar: author.avatar ? this.imageUrl(author.avatar) : undefined,
          badges: row.isTop ? ['Pin'] : []},
        body: Park.comments.text(content), date: String(row.created_at || ''),
        likes: Number.isFinite(row.likesCount) && row.likesCount >= 0 ? row.likesCount : undefined,
        replyCount: replies, repliesAvailable: !parent && replies > 0});
    }
    const hasNext = page < comments.pages;
    return {items, page, hasNext, cursor: hasNext ? JSON.stringify({id, parent, page: page + 1}) : null};
  },

  async random() {
    const data = await this.request('comics/random');
    const list = this.comicList(data.comics);
    if (!list.length) throw Park.error('NOT_FOUND', 'PicACG returned no random works');
    return String(list[Math.floor(Math.random() * list.length)]._id);
  },

  async episodes(id) {
    const all = [], seen = new Set();
    let total;
    for (let page = 1; ; page++) {
      const data = await this.request(`comics/${id}/eps?page=${page}`);
      const eps = data?.eps, pages = Number(eps?.pages);
      if (!Number.isSafeInteger(pages) || pages < page || pages > 10000 ||
          (total !== undefined && total !== pages) ||
          (eps.page !== undefined && Number(eps.page) !== page) ||
          !Array.isArray(eps.docs) || !eps.docs.length) {
        throw Park.error('PARSE', 'The site returned an invalid result');
      }
      total = pages;
      for (const episode of eps.docs) {
        const order = Number(episode?.order);
        if (!Number.isSafeInteger(order) || order < 1 || seen.has(order)) {
          throw Park.error('PARSE', 'The site returned an invalid result');
        }
        seen.add(order);
        all.push({...episode, order});
      }
      if (page === total) break;
    }
    // `order` is what the pages endpoint expects; the list comes newest first.
    return all.sort((a, b) => a.order - b.order).map((e) => ({ id: String(e.order), title: e.title || `Chapter ${e.order}` }));
  },

  async interaction(id, req = {}) {
    const read = async () => {
      const data = await this.request('comics/' + encodeURIComponent(String(id)));
      const comic = data.comic;
      if (!comic || typeof comic.isLiked !== 'boolean' || typeof comic.isFavourite !== 'boolean') throw Park.error('PARSE', 'Invalid site interaction data');
      return [{type: 'like', value: comic.isLiked}, {type: 'favorite', value: comic.isFavourite}];
    };
    let states = await read();
    if (req.value !== undefined) {
      if (!['like', 'favorite'].includes(req.type) || typeof req.value !== 'boolean') throw Park.error('CONFIG', 'Invalid site interaction data');
      if (states.find(s => s.type === req.type).value !== req.value) {
        await this.request('comics/' + encodeURIComponent(String(id)) + (req.type === 'like' ? '/like' : '/favourite'), {});
        states = await read();
        if (states.find(s => s.type === req.type).value !== req.value) throw Park.error('AUTH', 'Site action failed. Please retry');
      }
    }
    return states;
  },

  async detail(id) {
    const [info, chapters, related] = await Promise.all([
      this.request(`comics/${id}`),
      this.episodes(id),
      this.request(`comics/${id}/recommendation`).catch(() => ({})),
    ]);
    const c = info.comic;
    if (!c || !c._id) throw Park.error('NOT_FOUND', 'PicACG work {value0} does not exist', { params: {value0: id} });
    const item = this.toItem(c);
    const group = (ns, label, list) =>
      list && list.length ? { namespace: ns, label, tags: list.map((name) => ({ name, keyword: name })) } : null;
    return Object.assign(item, {
      url: '',
      authors: [c.author, c.chineseTeam].filter(Boolean),
      description: String(c.description || '').trim(),
      uploaded: String(c.updated_at || c.created_at || '').slice(0, 10),
      comments: Number(c.totalComments || c.commentsCount) || null,
      tags: [group('categories', 'Partition', c.categories), group('tags', 'Tags', c.tags)].filter(Boolean),
      chapters: chapters.length > 1 ? chapters : null,
      singleChapterId: chapters.length === 1 ? chapters[0].id : '1',
      related: (related.comics || []).map((r) => this.toItem(r)),
    });
  },

  async chapter(id, chapterId) {
    const order = chapterId || '1';
    const first = (await this.request(`comics/${id}/order/${order}/pages?page=1`))?.pages;
    const total = Number(first?.pages);
    if (!Number.isSafeInteger(total) || total < 1 || total > 10000) {
      throw Park.error('PARSE', 'The site returned an invalid result');
    }
    const readPage = (data, page) => {
      if (!data || Number(data.pages) !== total ||
          (data.page !== undefined && Number(data.page) !== page) ||
          !Array.isArray(data.docs) || !data.docs.length) {
        throw Park.error('PARSE', 'The site returned an invalid result');
      }
      return data.docs.map(d => {
        const url = this.imageUrl(d?.media);
        if (!url) throw Park.error('PARSE', 'The site returned an invalid result');
        return {url};
      });
    };
    const pages = readPage(first, 1);
    const rest = await Park.utils.mapLimit(
      Array.from({ length: total - 1 }, (_, i) => i + 2),
      4,
      async p => readPage((await this.request(`comics/${id}/order/${order}/pages?page=${p}`))?.pages, p)
    );
    return {pages: pages.concat(...rest)};
  },
});

// This plugin declares its own update subscription dimensions and keeps the existing browse entries.
Park.enableUpdateSubscriptions(Park.__pending, {"dimensions":[{"key":"search","label":"Search keyword","hint":"Enter a work, author or topic keyword"},{"key":"filter","label":"Tag or author filter","hint":"Add from the detail page tag menu"},{"key":"work","label":"Serial work","hint":"Work ID or detail link"}],"searchFilters":{"sort":"dd"}});

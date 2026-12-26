Park.register({
  key: 'fansly', name: 'Fansly', version: '0.0.19', minAppVersion: '0.13.6', type: 'video', category: 'shortvideo',
  color: '#00AFF0', description: 'Public short videos are available anonymously; sensitive content requires sign-in', language: 'en',
  homepage: 'https://fansly.com/explore/foryou', domains: ['fansly.com'],
  network: {mode: 'native', vpnHint: true},
  media: {mode: 'native', scope: 'session', origin: 'https://fansly.com'},
  idPattern: '^[0-9]{15,21}$', defaultFeed: 'recommend',
  feeds: [{key: 'recommend', label: 'Recommended'}],
  searchFilters: [{key: 'tag', label: 'Tags', type: 'select', default: '', dynamic: true, keywordDependent: true, values: []}],
  API: 'https://apiv3.fansly.com/api/v1', PAGE_SIZE: 10,
  apiUrl(path, params = {}) {
    const u = new URL(this.API + path);
    for (const [key, value] of Object.entries({...params, 'ngsw-bypass': 'true'})) u.searchParams.set(key, String(value));
    return u.href;
  },
  clientCheck(path, clientId = '') {
    // Fansly's web interceptor hashes the request path and device ID with this cyrb53 key.
    const value = 'necvac-govry3-tybkYz_' + path + '_' + clientId;
    let h1 = 3735928559, h2 = 1103547991;
    for (let i = 0; i < value.length; i++) {
      const code = value.charCodeAt(i);
      h1 = Math.imul(h1 ^ code, 2654435761);
      h2 = Math.imul(h2 ^ code, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
    h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
    h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
  },
  clientTimestamp() {
    // The web app ultimately replaces the initial random timestamp with deviceService/sessionService.getNowTs;
    // anonymous requests encode the device ID, and signed-in requests encode the session ID instead.
    const identity = String((this.store.get('fanslyToken') && this.store.get('fanslySessionId')) || this.store.get('fanslyClientId') || '');
    if (!/^[0-9]{15,21}$/.test(identity)) throw Park.error('PARSE', 'Fansly returned invalid data');
    const prefix = String(Date.now() + (this.serverTimeOffset_ || 0)).slice(0, -4);
    let suffix = String(Number(identity.slice(-2, -1)) ^ Number(prefix.slice(-1)));
    if (suffix.length < 2) suffix += identity.slice(-1);
    let middle = String(Number(identity.slice(-1)) ^ Number(prefix.slice(-2, -1)));
    if (middle.length < 2) middle += identity.slice(-3, -2);
    const next = Number(prefix + middle + suffix);
    if (this.timestampIdentity_ !== identity) this.clientTimestamp_ = 0;
    this.timestampIdentity_ = identity;
    this.clientTimestamp_ = Math.max(this.clientTimestamp_ || 0, next);
    return this.clientTimestamp_;
  },
  async initializeClient() {
    if (!this.clientInitialization_) this.clientInitialization_ = (async () => {
      if (!this.clockInitialized_) {
        const version = await this.api('/versioning', {}, false);
        if (!Number.isSafeInteger(version.ts) || version.ts <= 0) throw Park.error('PARSE', 'Fansly returned invalid data');
        const offset = version.ts - Date.now();
        this.serverTimeOffset_ = Math.abs(offset) > 30000 ? offset : 0;
        this.clockInitialized_ = true;
      }
      if (!/^[0-9]{15,21}$/.test(String(this.store.get('fanslyClientId') || ''))) {
        const id = await this.api('/device/id', {}, false);
        if (typeof id !== 'string' || !/^[0-9]{15,21}$/.test(id)) throw Park.error('PARSE', 'Fansly returned invalid data');
        this.store.set('fanslyClientId', id);
      }
    })();
    try { await this.clientInitialization_; }
    finally { this.clientInitialization_ = null; }
  },
  async api(path, params, initialize = true) {
    if (initialize) await this.initializeClient();
    const url = this.apiUrl(path, params);
    const token = this.store.get('fanslyToken');
    const clientId = this.store.get('fanslyClientId') || '';
    const sessionId = this.store.get('fanslySessionId') || '';
    const headers = {Accept: 'application/json'};
    if (initialize) Object.assign(headers, {
      'fansly-client-ts': String(this.clientTimestamp()),
      'fansly-client-check': this.clientCheck(new URL(url).pathname, clientId),
    });
    if (initialize && clientId) headers['fansly-client-id'] = clientId;
    if (initialize && sessionId) headers['fansly-session-id'] = sessionId;
    if (initialize && typeof token === 'string' && token) headers.authorization = token;
    const r = await this.http.get(url, {timeout: 30000, headers});
    if (!r.ok) throw Park.error(r.status === 401 || r.status === 403 ? 'LOGIN_REQUIRED' : 'HTTP',
      r.status === 401 || r.status === 403 ? 'Sign in to Fansly to view this content' : 'Fansly request failed', {status: r.status});
    let data;
    try { data = r.json(); } catch (_) { throw Park.error('PARSE', 'Fansly returned invalid data'); }
    if (data?.success !== true || !data.response ||
        (typeof data.response !== 'object' && !(path === '/device/id' && typeof data.response === 'string'))) {
      const unauthorized = [401, 403].includes(Number(data?.error?.code));
      throw Park.error(unauthorized ? 'LOGIN_REQUIRED' : 'PARSE',
        unauthorized ? 'Sign in to Fansly to view this content' : 'Fansly returned invalid data');
    }
    return data.response;
  },
  validId(value) {
    const id = String(value || '');
    if (!/^[0-9]{15,21}$/.test(id)) throw Park.error('NOT_FOUND', 'Invalid video ID');
    return id;
  },
  cleanUrl(value) {
    // The media CDN changes hosts, so only require a public HTTPS address; playback is authorized per session.
    try {
      const url = new URL(String(value).trim(), 'https://cdn3.fansly.com');
      return Park.url.parse(url.href, 'https://cdn3.fansly.com', [url.hostname])?.href || '';
    } catch (_) { return ''; }
  },
  remember(entries) {
    const saved = this.store.get('media') || {};
    for (const entry of entries) if (entry?.id && entry?.media) saved[entry.id] = entry;
    const ids = Object.keys(saved);
    for (const id of ids.slice(0, Math.max(0, ids.length - 300))) delete saved[id];
    this.store.set('media', saved);
  },
  work(suggestion, data) {
    const offer = String(suggestion?.mediaOfferId || '');
    const media = data?.accountMedia?.find(x => String(x.id) === offer);
    const postId = String(suggestion?.correlationId || '');
    const post = data?.posts?.find(x => String(x.id) === postId);
    if (!media?.media || Number(media.media.type) !== 2 || !/^video\//i.test(String(media.media.mimetype || '')) ||
        !/^[0-9]{15,21}$/.test(offer)) return null;
    const raw = media.media;
    const sensitive = (Number(raw?.flags) & 128) !== 0;
    const loggedIn = this.store.get('fanslyLoggedIn') === true;
    const variants = Array.isArray(raw.variants) ? raw.variants : [];
    const location = this.cleanUrl(raw.locations?.[0]?.location || '');
    // access false means a subscription or purchase is required, which signing in alone cannot unlock; anonymous requests get no playback URL for sensitive videos.
    const paid = media.access !== true;
    const access = !paid && media.deleted !== true &&
      (!sensitive || loggedIn) && !!location && /^video\/(?:mp4|quicktime)$/.test(raw.mimetype);
    const needsLogin = !paid && !loggedIn && !access;
    const preview = variants.find(v => v.type === 3) || variants.find(v => v.type === 1) || variants.find(v => v.type === 4);
    const cover = this.cleanUrl(preview?.locations?.[0]?.location || '');
    const account = data?.accounts?.find(x => String(x.id) === String(media.accountId));
    // The title is single-line text; line breaks in the post body are kept in description.
    const title = String(post?.content || account?.displayName || account?.username || 'Fansly video').replace(/\s+/g, ' ').trim().slice(0, 160).replace(/[\uD800-\uDBFF]$/, '');
    const tags = (suggestion.postTags || []).map(x => x?.tag).filter(x => typeof x === 'string' && x.length < 80);
    const entry = {id: offer, accountId: String(media.accountId || ''), access, paid, needsLogin, sensitive, fetchedAt: Date.now(),
      media: {id: String(raw.id || ''), type: Number(raw.type), mimetype: String(raw.mimetype || ''),
        location} };
    const work = {id: offer, title, description: String(post?.content || '').trim(),
      subtitle: account?.displayName || account?.username || '', uploader: account?.username || '',
      cover, coverAspect: 9 / 16, url: 'https://fansly.com/post/' + postId,
      locked: !access, loginRequired: needsLogin, tags: tags.map(name => ({name, keyword: name})),
      mediaKind: 'video', chapters: null};
    if (/^[0-9]{15,21}$/.test(postId) && Array.isArray(post?.attachments) &&
        post.attachments.some(a => a?.contentType === 1 && a.contentId === offer)) {
      entry.postId = postId;
    }
    entry.preview = work;
    return {entry, work};
  },
  async list(tagIds, after, limit, action) {
    const response = await this.api('/contentdiscovery/media/suggestionsnew', {
      before: 0, after, tagIds: (tagIds || []).join(','), limit, offset: 0,
    });
    if (!Array.isArray(response.mediaOfferSuggestions)) throw Park.error('PARSE', 'Fansly returned invalid data');
    if (!response.mediaOfferSuggestions.length) {
      if (!this.store.get('fanslyToken')) throw Park.error('LOGIN_REQUIRED', 'Sign in to Fansly to view this content');
      this.log({action, reason: 'UPSTREAM_EMPTY'});
      return {items: [], hasNext: false};
    }
    if (!Array.isArray(response.aggregationData?.accountMedia)) throw Park.error('PARSE', 'Fansly returned invalid data');
    // Recommendations keep only videos that are playable, or playable after sign-in; paywalled content cannot be watched in the app.
    const items = response.mediaOfferSuggestions.map(s => this.work(s, response.aggregationData))
      .filter(x => x && (x.entry.access || x.entry.needsLogin));
    if (!items.length) this.log({action, reason: 'NO_VIDEO'});
    this.remember(items.map(x => x.entry));
    const cursor = String(response.mediaOfferSuggestions[response.mediaOfferSuggestions.length - 1]?.id || '');
    if (!/^[0-9]{15,21}$/.test(cursor)) throw Park.error('PARSE', 'Fansly returned invalid data');
    // The recommendation API pages by cursor, so a short page does not mean the end; image posts must also advance the cursor.
    return {items, hasNext: true, cursor};
  },
  async feed(key, req = {}) {
    if (key !== 'recommend') throw Park.error('CONFIG', 'Unknown recommendation feed');
    const page = Math.max(1, Math.floor(Number(req.page) || 1));
    if (page > 1 && !req.cursor) throw Park.error('CONFIG', 'Load recommendations in order');
    const cursor = req.cursor ? this.validId(req.cursor) : '0';
    const result = await this.list([], cursor, this.PAGE_SIZE, 'feed');
    return {items: result.items.map(x => x.work), page, hasNext: result.hasNext,
      cursor: result.hasNext ? result.cursor : undefined};
  },
  async searchTags(keyword) {
    const query = String(keyword || '').trim().replace(/^#/, '').slice(0, 100).replace(/[\uD800-\uDBFF]$/, '');
    if (!query) return [];
    const response = await this.api('/search/mediaoffersuggestiontags', {query, limit: 10, offset: 0});
    const rows = response.searchResults?.mediaOfferSuggestionTags;
    if (!Array.isArray(rows)) throw Park.error('PARSE', 'Fansly returned invalid data');
    const seen = new Set();
    return rows.slice(0, 10).map(x => ({id: String(x.id || ''), tag: String(x.tag || x.label || '').trim(), label: String(x.label || x.tag || '').replace(/\s+/g, ' ').trim()}))
      .filter(x => /^[0-9]{15,21}$/.test(x.id) && x.tag && x.tag.length <= 100 && !/[\x00-\x1f\x7f]/.test(x.tag + x.label) && x.label && x.label.length <= 256 && !seen.has(x.tag.toLowerCase()) && seen.add(x.tag.toLowerCase()));
  },
  async searchSuggestions(keyword) {
    return (await this.searchTags(keyword)).map(x => ({keyword: x.tag, label: x.label}));
  },
  async filterOptions(req) {
    if (req.scope !== 'search' || req.filter !== 'tag') throw Park.error('CONFIG', 'Invalid filter parameters');
    return [{value: '', label: 'Default'}, ...(await this.searchTags(req.keyword)).map(x => ({value: x.tag, label: x.label}))];
  },
  async search(req = {}) {
    const query = String(req.keyword || '').trim().replace(/^#/, '').slice(0, 100).replace(/[\uD800-\uDBFF]$/, '');
    if (!query) return {items: [], page: 1, hasNext: false};
    if (Number(req.page) > 1 && !req.cursor) throw Park.error('CONFIG', 'Load search results in order');
    const after = req.cursor ? this.validId(req.cursor) : '0';
    const rows = await this.searchTags(query), selected = String(req.filters?.tag || '');
    const match = selected ? rows.find(x => x.tag === selected) : rows.find(x => x.tag.toLowerCase() === query.toLowerCase()) || rows[0];
    if (selected && !match) throw Park.error('CONFIG', 'Invalid filter parameters');
    if (!match?.id) return {items: [], page: Math.max(1, Number(req.page) || 1), hasNext: false};
    const result = await this.list([String(match.id)], after, this.PAGE_SIZE, 'search');
    return {items: result.items.map(x => x.work), page: Math.max(1, Number(req.page) || 1),
      hasNext: result.hasNext, cursor: result.hasNext ? result.cursor : undefined};
  },
  async loadMedia(id) {
    id = this.validId(id);
    const previous = (this.store.get('media') || {})[id];
    if (previous && Date.now() - previous.fetchedAt < 60000) return previous;
    const rows = await this.api('/account/media', {ids: id});
    if (!Array.isArray(rows)) throw Park.error('PARSE', 'Fansly returned invalid data');
    const media = rows.find(row => String(row.id) === id);
    const result = this.work({mediaOfferId: id}, {accountMedia: media ? [media] : []});
    if (!result) throw Park.error('NOT_FOUND', 'Video not found or deleted');
    result.entry.preview = {...result.work, ...previous?.preview,
      cover: result.work.cover || previous?.preview?.cover || '',
      locked: !result.entry.access, loginRequired: result.entry.needsLogin};
    if (!previous) result.entry.preview.url = 'https://fansly.com/media/' + id;
    this.remember([result.entry]);
    return result.entry;
  },
  async detail(id) {
    return (await this.loadMedia(id)).preview;
  },
  async comments(value, req = {}) {
    const mediaId = this.validId(value), page = Number(req.page || 1);
    if (!Number.isInteger(page) || page < 1 || req.cursor || !['default', ''].includes(req.sort || 'default')) {
      throw Park.error('CONFIG', 'Invalid pagination parameters');
    }
    let contextPost = '';
    if (req.context?.url) {
      try {
        const url = new URL(req.context.url);
        if (url.protocol !== 'https:' || url.hostname !== 'fansly.com' || url.username || url.password || url.port) {
          throw new Error();
        }
        contextPost = /^\/post\/([0-9]{15,21})\/?$/.exec(url.pathname)?.[1] || '';
      } catch (_) { throw Park.error('CONFIG', 'Invalid video ID'); }
    }
    // The recommendation response already confirms media ownership through post attachments. When that context is missing, mismatched or expired, still verify with the original site.
    const cached = (this.store.get('media') || {})[mediaId];
    let postId = contextPost;
    const age = Date.now() - cached?.fetchedAt;
    const verified = postId && cached?.id === mediaId && cached.postId === postId && age >= 0 && age < 60000;
    if (!verified) {
      const locations = await this.api('/mediaoffers/mediaoffers', {locationType: 1001, mediaOfferId: mediaId});
      if (!Array.isArray(locations?.data)) throw Park.error('PARSE', 'Fansly returned invalid data');
      const location = locations.data.find(row => String(row.mediaOfferId) === mediaId &&
        row.locationType === 1001 && /^[0-9]{15,21}$/.test(String(row.correlationId || '')) &&
        (!contextPost || row.correlationId === contextPost));
      if (!location) throw Park.error('NOT_FOUND', 'Video not found or deleted');
      postId = String(location.correlationId);
    }
    const parentId = String(req.parentId || '');
    let targetId = postId;
    if (parentId) {
      const parts = parentId.split('/');
      if (parts.length !== 2 || parts[0] !== postId) throw Park.error('CONFIG', 'Invalid video ID');
      targetId = this.validId(parts[1]);
      const parent = await this.api('/post', {ids: targetId});
      if (!Array.isArray(parent?.posts)) throw Park.error('PARSE', 'Fansly returned invalid data');
      if (!parent.posts.some(row => row.id === targetId && row.inReplyToRoot === postId)) {
        throw Park.error('NOT_FOUND', 'Video not found or deleted');
      }
    }
    // The official site returns all replies to the parent comment at once; the UI's "More" only raises the local display count.
    if (page > 1) return {items: [], page, hasNext: false};
    const data = await this.api('/post/' + targetId + '/replies');
    if (!Array.isArray(data?.posts) || !Array.isArray(data.accounts)) throw Park.error('PARSE', 'Fansly returned invalid data');
    const accounts = new Map(data.accounts.map(row => [String(row.id), row])), seen = new Set();
    const items = [];
    for (const row of data.posts) {
      if (row.inReplyTo !== targetId || row.inReplyToRoot !== postId || row.id === postId || seen.has(row.id)) continue;
      const id = this.validId(row.id), user = accounts.get(String(row.accountId)) || {};
      if (typeof row.content !== 'string' || !Array.isArray(row.attachments)) throw Park.error('PARSE', 'Fansly returned invalid data');
      seen.add(id);
      const body = Park.comments.text(row.content);
      for (const attachment of row.attachments) {
        // Only show images the API has authorized; paid or unsupported attachments keep the link to the original comment.
        const media = data.accountMedia?.find(item => item.id === attachment.contentId && item.access === true && !item.deleted);
        if (attachment.contentType !== 2001 || media?.media?.type !== 1 || !/^image\//.test(media.media.mimetype || '')) continue;
        const url = Park.comments.url(media.media.locations?.[0]?.location || media.media.location);
        if (url) body.push({type: 'image', url});
      }
      if (row.attachments.length && !body.length) {
        const url = 'https://fansly.com/post/' + id;
        body.push({type: 'link', text: url, url});
      }
      if (!body.length) continue;
      const replyCount = Math.max(0, Number(row.replyCount) || 0), timestamp = Number(row.createdAt) * 1000;
      items.push({id: postId + '/' + id, author: {
        name: typeof user.displayName === 'string' && user.displayName ? user.displayName : typeof user.username === 'string' ? user.username : '',
        url: /^[a-zA-Z0-9_.-]{1,100}$/.test(user.username || '') ? 'https://fansly.com/' + user.username : undefined,
        avatar: Park.comments.url(user.avatar?.locations?.[0]?.location || user.avatar?.location) || undefined,
      }, body, parentId: parentId || undefined, replyCount, repliesAvailable: replyCount > 0,
      likes: Math.max(0, Number(row.likeCount) || 0),
      date: Number.isFinite(timestamp) && timestamp > 0 && timestamp < 8640000000000000 ? new Date(timestamp).toISOString() : undefined});
    }
    return {items, page, hasNext: false, total: items.length};
  },
  async videos(id) {
    id = this.validId(id);
    const entry = await this.loadMedia(id);
    if (!entry.access) {
      if (entry.paid) throw Park.error('UNSUPPORTED', 'Subscribe or purchase on Fansly to watch this video');
      if (this.store.get('fanslyLoggedIn') !== true) throw Park.error('LOGIN_REQUIRED', 'Sign in to Fansly to view this content');
      throw Park.error('UNSUPPORTED', 'No playback URL is available for this video');
    }
    const mp4 = entry.media.location;
    if (!mp4) throw Park.error('UNSUPPORTED', 'No playback URL is available for this video');
    return [{url: mp4, format: 'mp4', label: 'MP4', preferred: true, headers: {Referer: 'https://fansly.com/'}}];
  },
  account: {type: 'cookies', title: 'Sign in to Fansly', hint: 'Complete sign-in on Fansly, then return to the app. Fansly controls access to sensitive content.',
    loginUrl: 'https://fansly.com/', cookieUrl: 'https://fansly.com/', requiredCookies: ['session_active_session'],
    loginDomains: ['twitter.com', 'x.com', 'accounts.google.com', 'id.twitch.tv', 'www.twitch.tv'],
    localStorageKeys: ['session_active_session', 'device_device_id'],
    async login(values) {
      let session;
      try { session = JSON.parse(String(values?.session_active_session || '')); } catch (_) { session = null; }
      const token = typeof session?.token === 'string' ? session.token.trim() : '';
      if (!token || token.length > 4096 || typeof session?.id !== 'string' || !/^[0-9]{15,21}$/.test(session.id)) {
        throw Park.error('LOGIN_REQUIRED', 'Sign in to Fansly to view this content');
      }
      const previous = this.store.get('fanslyToken');
      const previousSessionId = this.store.get('fanslySessionId');
      const previousClientId = this.store.get('fanslyClientId');
      const previousLoggedIn = this.store.get('fanslyLoggedIn') === true;
      this.store.set('fanslyToken', token);
      this.store.set('fanslySessionId', typeof session?.id === 'string' ? session.id : null);
      const clientId = String(values?.device_device_id || '').trim();
      this.store.set('fanslyClientId', /^[0-9]{15,21}$/.test(clientId) ? clientId : null);
      try {
        const status = await this.account.status.call(this);
        if (!status.loggedIn) throw Park.error('LOGIN_REQUIRED', 'Sign in to Fansly to view this content');
        this.store.set('media', {});
        return {name: status.name};
      } catch (error) {
        this.store.set('fanslyToken', previous || null);
        this.store.set('fanslySessionId', previousSessionId || null);
        this.store.set('fanslyClientId', previousClientId || null);
        this.store.set('fanslyLoggedIn', previousLoggedIn);
        throw error;
      }
    },
    async status() {
      const token = this.store.get('fanslyToken');
      if (typeof token !== 'string' || !token) {
        this.store.set('fanslyLoggedIn', false);
        return {loggedIn: false, name: '', configured: false};
      }
      try {
        const response = await this.api('/account/me');
        const account = response.account;
        const loggedIn = !!account && /^[0-9]{15,21}$/.test(String(account.id || '')) &&
          typeof account.username === 'string' && !!account.username.trim();
        const name = String(account?.displayName || account?.username || 'Fansly');
        this.store.set('fanslyLoggedIn', loggedIn);
        return {loggedIn, name: loggedIn ? name : '', configured: true};
      } catch (error) {
        if (error?.code === 'LOGIN_REQUIRED') {
          this.store.set('fanslyLoggedIn', false);
          return {loggedIn: false, name: '', configured: true};
        }
        throw error;
      }
    },
    async logout() {
      await this.cookies.clear('https://fansly.com/');
      this.store.set('fanslyToken', null);
      this.store.set('fanslySessionId', null);
      this.store.set('fanslyClientId', null);
      this.store.set('fanslyLoggedIn', false);
      this.store.set('media', {});
    }},
});

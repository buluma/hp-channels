Park.register({
  key: 'cam4', name: 'CAM4', version: '0.0.15', minAppVersion: '0.13.6', type: 'video', category: 'live', language: 'en',
  chat: {domains: ['identitytoolkit.googleapis.com', 'cam4.firebaseio.com', ...Array.from({length: 10}, (_, i) => 'cam4-' + (i + 1) + '.firebaseio.com')]},
  color: '#ff5a5f', description: 'Public live rooms', homepage: 'https://www.cam4.com/',
  domains: ['cam4.com'], network: {mode: 'auto', origin: 'https://www.cam4.com', vpnHint: true},
  media: {mode: 'native', scope: 'session', origin: 'https://www.cam4.com'},
  imageHeaders: {Referer: 'https://www.cam4.com/'}, idPattern: '^[A-Za-z0-9_]{1,80}$',
  defaultFeed: 'popular', feeds: [{key: 'popular', label: 'Popular', options: [{key: 'gender', label: 'Categories', default: 'female', dynamic: true, values: []}]}],
  async filterOptions(req) {
    if (req.scope !== 'feed' || req.feed !== 'popular' || req.filter !== 'gender') throw Park.error('CONFIG', 'Invalid filter parameters');
    const r = this.http.ensureOk(await this.http.get('https://www.cam4.com/')), doc = Park.html.parse(r.body), values = new Map();
    for (const a of doc.querySelectorAll('a[href]')) {
      let u; try { u = new URL(a.getAttribute('href'), 'https://www.cam4.com'); } catch (_) { continue; }
      const m = u.origin === 'https://www.cam4.com' && /^\/(female|male|transgender|couple)$/.exec(u.pathname);
      if (m && Park.html.text(a)) values.set(m[1], Park.html.text(a));
    }
    if (values.size < 2) throw Park.error('PARSE', 'Failed to parse category list');
    return [...values].map(([value,label]) => ({value,label}));
  },
  validId(value) { const id = String(value || ''); if (!/^[A-Za-z0-9_]{1,80}$/.test(id)) throw Park.error('NOT_FOUND', 'Live room not found'); return id; },
  item(row) {
    const id = String(row?.username || ''), cover = String(row?.preview?.poster || '');
    if (!/^[A-Za-z0-9_]{1,80}$/.test(id) || row.showType !== 'PUBLIC_SHOW') return null;
    return {id, title: id, cover, coverAspect: 16 / 9, views: Number.isFinite(row.viewers) ? row.viewers : undefined,
      url: 'https://www.cam4.com/' + id, mediaKind: 'video', chapters: null};
  },
  async list(page = 1, gender = 'female') {
    if (!['female', 'male', 'transgender', 'couple'].includes(gender)) throw Park.error('CONFIG', 'Invalid filter parameters');
    const r = await this.http.post('https://www.cam4.com/graph', {readOnly: true, json: {query: 'query getTrendingCamsData($input: BroadcastsInput) { broadcasts(input: $input) {total items {id username showType viewers preview {src poster}}} }', variables: {input: {cursor: {first: 20, offset: (page - 1) * 20}, filters: [], gender, orderBy: 'trending'}}}, timeout: 30000});
    if (!r.ok) throw Park.error('HTTP', 'Live request failed', {status: r.status});
    let data; try { data = r.json(); } catch (_) { throw Park.error('PARSE', 'Invalid live data'); }
    const rows = data?.data?.broadcasts?.items;
    if (!Array.isArray(rows)) throw Park.error('PARSE', 'Invalid live data');
    return {items: rows.map(x => this.item(x)).filter(Boolean), page, hasNext: page * 20 < Number(data.data.broadcasts.total)};
  },
  async feed(key, req = {}) { if (key !== 'popular') throw Park.error('CONFIG', 'Unknown live feed'); return this.list(Math.max(1, Math.floor(Number(req.page) || 1)), String(req.options?.gender || 'female')); },
  publicUrl(value, base = this.BASE) {
    // CDN hosts change, so only require a public HTTPS address; work identity is still validated by the site domain.
    try { const url = new URL(String(value).trim(), base); return Park.url.parse(url.href, base, [url.hostname]); } catch (_) { return null; }
  },
  async detail(value) {
    const id = this.validId(value), r = await this.http.get('https://www.cam4.com/rest/v1.0/profile/' + encodeURIComponent(id) + '/streamInfo', {timeout: 30000});
    if (r.status === 404) throw Park.error('NOT_FOUND', 'Live room not found'); if (!r.ok) throw Park.error('HTTP', 'Live request failed', {status: r.status});
    // An offline room answers 204 with no body.
    if (r.status === 204) throw Park.error('UNSUPPORTED', 'No playable live stream is available', {diagnostics: {reason: 'OFFLINE'}});
    let d; try { d = r.json(); } catch (_) { throw Park.error('PARSE', 'Invalid live data'); }
    const media = this.publicUrl(d?.cdnURL || d?.edgeURL, 'https://www.cam4.com'); if (!media) throw Park.error('UNSUPPORTED', 'No playable live stream is available');
    return {id, title: id, url: 'https://www.cam4.com/' + id, cover: '', description: '', tags: [], chapters: null, mediaKind: 'video'};
  },
  async liveChat(value) {
    const id = this.validId(value).toLowerCase();
    const response = this.http.ensureOk(await this.http.get('https://api.cam4.com/webchat/requestAccess', {
      params: {r: Date.now(), roomname: id, chat_history_limit: '0'}, headers: {Referer: 'https://www.cam4.com/' + id},
    }));
    const raw = response.json(), access = raw.data || raw;
    const shard = Park.url.parse(access.shard, undefined, this.chat.domains.filter(x => x.endsWith('.firebaseio.com')));
    if (!shard || !this.chat.domains.includes(shard.hostname) || typeof access.firebase_token_v2 !== 'string' || typeof access.firebase_app_config?.apiKey !== 'string') throw Park.error('PARSE', 'Invalid live data');
    const result = await this.chatHttp.request({url: 'https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=' + encodeURIComponent(access.firebase_app_config.apiKey), method: 'POST', json: {token: access.firebase_token_v2, returnSecureToken: true}});
    const token = result.json().idToken;
    if (typeof token !== 'string' || !token) throw Park.error('PARSE', 'Invalid live data');
    const target = new URL('/c/' + id + '.json', shard.href);
    target.searchParams.set('auth', token);
    return {transport: 'sse', url: target.href, state: {initial: true, current: {}}};
  },
  liveChatEvent(state, event) {
    const out = {state: {...state}, messages: []};
    if (event.type !== 'message') return out;
    if (event.event === 'cancel' || event.event === 'auth_revoked') return {...out, error: true};
    if (!['put', 'patch'].includes(event.event)) return out;
    let value; try { value = JSON.parse(event.data); } catch (_) { throw Park.error('PARSE', 'Invalid live data'); }
    const previous = state.current || {};
    let current;
    if (value.path === '/') current = event.event === 'patch' ? {...previous, ...(value.data || {})} : value.data || {};
    else if (value.path === '/m' || value.path === '/p') current = {...previous, [value.path.slice(1)]: value.data};
    else return out;
    let pending = {...state.pending};
    if (value.path === '/' && event.event === 'put') pending = {m: true, p: true};
    else if (value.path === '/') {
      if (Object.hasOwn(value.data || {}, 'm')) pending.m = true;
      if (Object.hasOwn(value.data || {}, 'p')) pending.p = true;
    } else pending[value.path.slice(1)] = true;
    out.state = {initial: false, current, pending}; out.connected = true;
    // p identifies actual light chat messages; notices and gifts have separate payloads.
    if (typeof current.m !== 'string' || !current.m.trim() || typeof current.p !== 'string' || current.gid) return out;
    if (current.m === previous.m && current.p === previous.p) return out;
    // Firebase may update the body and the compressed author separately; wait until both parts of the same update arrive before showing it, to avoid attaching the previous author.
    if (!pending.m || !pending.p) return out;
    out.state.pending = {};
    const parts = current.p.split('$');
    if (parts.length < 3) return out;
    const author = parts[1], stamp = parts[2];
    out.messages.push({id: current.p + ':' + current.m, text: current.m.slice(0, 2000), author: author.slice(0, 100), isHistory: state.initial !== false, serverTime: stamp});
    return out;
  },
  async videos(value) {
    const id = this.validId(value), r = await this.http.get('https://www.cam4.com/rest/v1.0/profile/' + encodeURIComponent(id) + '/streamInfo', {timeout: 30000});
    if (!r.ok) throw Park.error(r.status === 404 ? 'NOT_FOUND' : 'HTTP', r.status === 404 ? 'Live room not found' : 'Live request failed', {status: r.status});
    if (r.status === 204) throw Park.error('UNSUPPORTED', 'No playable live stream is available', {diagnostics: {reason: 'OFFLINE'}});
    let d; try { d = r.json(); } catch (_) { throw Park.error('PARSE', 'Invalid live data'); }
    const url = this.publicUrl(d?.cdnURL || d?.edgeURL, 'https://www.cam4.com')?.href;
    if (!url) throw Park.error('UNSUPPORTED', 'No playable live stream is available');
    return [{url, format: 'hls', label: 'Live', preferred: true, headers: {Referer: 'https://www.cam4.com/'}}];
  },
});


Park.register({
  key: 'soop', name: 'SOOP', version: '0.0.13', minAppVersion: '0.9.2', type: 'video', category: 'live', language: 'ko',
  color: '#0569FF', description: 'Korean sexy dance and bikini streams filtered by original tags',
  homepage: 'https://www.sooplive.co.kr/', domains: ['sooplive.co.kr', 'sooplive.com'],
  network: {mode: 'auto', origin: 'https://play.sooplive.co.kr', vpnHint: true},
  chat: {domains: ['*.sooplive.com:8001', '*.sooplive.com:8041']},
  imageHeaders: {Referer: 'https://play.sooplive.co.kr/'},
  media: {mode: 'native', scope: 'session', origin: 'https://play.sooplive.co.kr'},
  idPattern: '^[A-Za-z0-9_]{1,64}/[1-9]\\d{0,11}$',
  linkPatterns: ['play\\.sooplive\\.(?:co\\.kr|com)/([A-Za-z0-9_]{1,64}/[1-9]\\d{0,11})(?:[/?#]|$)'],
  defaultFeed: 'sexy',
  feeds: [
    {key: 'sexy', label: 'Sexy streams'}, {key: 'sexyDance', label: 'Sexy dance'},
    {key: 'bikini', label: 'Bikini'},
  ],
  BASE: 'https://live.sooplive.co.kr', PLAY: 'https://play.sooplive.co.kr/',

  validId(value) {
    const id = String(value || '');
    if (!/^[A-Za-z0-9_]{1,64}\/[1-9]\d{0,11}$/.test(id)) throw Park.error('NOT_FOUND', 'Live room is offline or unavailable');
    return id;
  },
  async json(url, options = {}, post = false) {
    const request = {...options, readOnly: true, headers: {Referer: this.PLAY, ...options.headers}, timeout: 15000};
    const r = post ? await this.http.post(url, request) : await this.http.get(url, request);
    if (!r.ok) throw Park.error('HTTP', 'Live request failed', {status: r.status});
    try { return r.json(); } catch (_) { throw Park.error('PARSE', 'Invalid live data'); }
  },
  cover(value) {
    // The live screenshot CDN changes hosts; only require a public HTTPS URL.
    try { const u = new URL(String(value).trim(), this.PLAY); return Park.url.parse(u.href, this.PLAY, [u.hostname])?.href || ''; } catch (_) { return ''; }
  },
  tags(values) {
    const tags = (Array.isArray(values) ? values : []).filter(x => typeof x === 'string' && x.trim())
      .map(x => ({name: x.trim(), keyword: x.trim()}));
    return tags.length ? [{namespace: 'tag', label: 'Tags', tags}] : [];
  },
  matchesFocus(row) {
    // The site's keyword search already selects the topic, so accept every room in the real-person webcam and music/dance categories. Requiring tag combinations as well left most pages empty (HP-167).
    return [130000, 30001].includes(Number(row?.broad_cate_no ?? row?.CATE));
  },
  item(row) {
    const id = String(row?.user_id || '') + '/' + String(row?.broad_no || '');
    const cover = this.cover(row?.broad_thumb || row?.broad_img);
    if (!/^[A-Za-z0-9_]{1,64}\/[1-9]\d{0,11}$/.test(id) || !row?.broad_title) return null;
    if (!this.anonymous(row)) return null;
    if (!this.matchesFocus(row)) return null;
    // The uploader is the account ID; vault uploads file recordings under it, while the nickname can change (HP-165).
    return {id, title: String(row.broad_title), cover, coverAspect: 16 / 9,
      url: this.PLAY + id, authors: row.user_nick ? [String(row.user_nick)] : [], uploader: String(row.user_id),
      views: Number(row.total_view_cnt) || 0, tags: this.tags(row.hash_tags), mediaKind: 'video', chapters: null};
  },
  page(value) { return Math.max(1, Math.floor(Number(value) || 1)); },
  anonymous(row) {
    return row.is_password !== 'Y' && !(Number(row.subscription_only) > 0) && !(Number(row.broad_grade) > 0);
  },
  list(rows, page, hasNext) {
    if (!Array.isArray(rows)) throw Park.error('PARSE', 'Invalid live data');
    // Empty pages are allowed after filtering; keep paging by the original site's hasNext and do not report no matches as a parse failure.
    if (rows.some(row => !row || typeof row !== 'object' || !row.user_id || !row.broad_no || !row.broad_title)) {
      throw Park.error('PARSE', 'Invalid live data');
    }
    const items = rows.map(row => this.item(row)).filter(Boolean);
    if (rows.length && !items.length && rows.some(row => this.matchesFocus(row) && this.anonymous(row))) {
      throw Park.error('PARSE', 'Invalid live data');
    }
    return {items, page, hasNext};
  },
  async feed(key, req = {}) {
    const queries = {sexy: '섹시', sexyDance: '섹시댄스', bikini: '비키니'};
    if (!Object.prototype.hasOwnProperty.call(queries, key)) throw Park.error('CONFIG', 'Unknown live feed');
    return this.search({...req, keyword: queries[key]});
  },
  async search(req = {}) {
    const page = this.page(req.page), keyword = String(req.keyword || '').trim();
    if (!keyword) return {items: [], page, hasNext: false};
    const data = await this.json('https://sch.sooplive.co.kr/api.php', {params: {
      m: 'liveSearch', v: '2.0', szKeyword: keyword, szOrder: 'view_cnt', nPageNo: page, nListCnt: 20,
    }});
    if (String(data?.RESULT) !== '1' || typeof data.HAS_MORE_LIST !== 'boolean') throw Park.error('PARSE', 'Invalid live data');
    return this.list(data.REAL_BROAD, page, data.HAS_MORE_LIST);
  },
  checkChannel(channel) {
    if (!channel || typeof channel !== 'object') throw Park.error('PARSE', 'Invalid live data');
    if (Number(channel.RESULT) === 0) throw Park.error('NOT_FOUND', 'Live room is offline or unavailable', {diagnostics: {reason: 'OFFLINE'}});
    if (Number(channel.RESULT) === -6) throw Park.error('LOGIN_REQUIRED', 'This room requires verification or a subscription on the original site');
    if (Number(channel.RESULT) < 0) throw Park.error('UNSUPPORTED', 'No playable live stream is available');
    if (Number(channel.RESULT) !== 1) throw Park.error('PARSE', 'Invalid live data');
    if (channel.BPWD === 'Y') throw Park.error('AUTH', 'This room requires a password');
    return channel;
  },
  async channel(value) {
    const id = this.validId(value), [bid, bno] = id.split('/');
    const data = await this.json(this.BASE + '/afreeca/player_live_api.php', {form: {bid}}, true);
    const channel = this.checkChannel(data?.CHANNEL);
    if (String(channel.BNO) !== bno || String(channel.BJID) !== bid || channel.BSTATUS !== 'BROADING') {
      throw Park.error('NOT_FOUND', 'Live room is offline or unavailable', {diagnostics: {reason: 'OFFLINE'}});
    }
    if (!this.matchesFocus(channel)) throw Park.error('UNSUPPORTED', 'This stream is outside the source content scope');
    return channel;
  },
  async detail(value) {
    const id = this.validId(value), channel = await this.channel(id);
    if (!channel.TITLE) throw Park.error('PARSE', 'Invalid live data');
    return {id, title: String(channel.TITLE), cover: this.cover('https://liveimg.sooplive.com/m/' + channel.BNO),
      coverAspect: 16 / 9, url: this.PLAY + id, authors: channel.BJNICK ? [String(channel.BJNICK)] : [], uploader: String(channel.BJID),
      tags: this.tags(channel.HASH_TAGS), mediaKind: 'video', chapters: null};
  },
  async chatPacket(service, body) {
    const length = unescape(encodeURIComponent(body)).length;
    return '\x1d\t' + String(service).padStart(4, '0') + String(length).padStart(6, '0') + '00' + await Park.crypto.uuid() + body;
  },
  async liveChat(value) {
    const id = this.validId(value), channel = await this.channel(id);
    if (Number(channel.GRADE) > 0) throw Park.error('LOGIN_REQUIRED', 'This room requires verification or a subscription on the original site');
    const host = String(channel.CHDOMAIN || '').toLowerCase(), room = String(channel.CHATNO || '');
    const ticket = String(channel.FTK || ''), port = Number(channel.CHPT);
    // The original site assigns nodes per room dynamically; authorization only covers fixed ports on single-level subdomains, and the business layer further constrains node names.
    if (!/^chat-[0-9a-f]{8}\.sooplive\.com$/.test(host) || ![8000, 8040].includes(port) ||
        !/^[1-9]\d{0,14}$/.test(room) || ticket.length > 16384 || /[\x00-\x1f\x7f]/.test(ticket)) {
      throw Park.error('PARSE', 'Invalid live data');
    }
    // The site reports the plain port; its secure one is the next number. It moved from 8040 to 8000 (HP-171).
    return {transport: 'websocket', url: 'wss://' + host + ':' + (port + 1) + '/Websocket/' + id.split('/')[0],
      headers: {Origin: 'https://play.sooplive.com', Referer: 'https://play.sooplive.com/'},
      protocols: ['chat'], binary: true, heartbeatIntervalMs: 60000,
      state: {id, room, ticket, stage: 'initial', seen: []}};
  },
  async liveChatEvent(state, event) {
    const out = {state: {...state, seen: [...(state.seen || [])]}, send: [], messages: []};
    if (event.type === 'open') {
      if (state.stage !== 'initial') return {...out, error: true};
      out.state.stage = 'login';
      out.send.push(await this.chatPacket(1, '\f\f\f16\f'));
      return out;
    }
    if (event.type === 'tick') {
      if (state.stage === 'connected') out.send.push(await this.chatPacket(0, '\f'));
      return out;
    }
    if (event.type !== 'message' || typeof event.data !== 'string') return out;
    const raw = event.data;
    if (raw.length < 51 || !/^\x1d\t\d{12}/.test(raw) ||
        Number(raw.slice(6, 12)) !== unescape(encodeURIComponent(raw.slice(50))).length || raw[50] !== '\f' || !raw.endsWith('\f')) {
      return {...out, error: true};
    }
    const code = Number(raw.slice(2, 6)), error = Number(raw.slice(12, 14));
    if (error || [3, 11, 88].includes(code)) return {...out, error: true};
    if (code === 1 && state.stage === 'login') {
      out.state.stage = 'joining';
      out.send.push(await this.chatPacket(2, '\f' + state.room + '\f' + state.ticket + '\f0\f\f\f'));
      delete out.state.ticket;
    } else if (code === 2 && state.stage === 'joining') {
      out.state.stage = 'connected';
      out.connected = true;
    }
    // Only accept public chat messages; room join lists, announcements, private messages, gifts and history notices are not turned into danmaku.
    if (code !== 5 || state.stage !== 'connected') return out;
    const fields = raw.slice(50).split('\f').slice(1, -1), messageId = raw.slice(14, 50);
    if (fields.length < 7 || ['1', '2'].includes(fields[3]) || !fields[0].trim() ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(messageId) ||
        out.state.seen.includes(messageId)) return out;
    out.state.seen.push(messageId);
    if (out.state.seen.length > 512) out.state.seen.shift();
    out.messages.push({id: state.id + ':' + messageId, text: fields[0].replace(/\r/g, '').slice(0, 2000), author: fields[5].slice(0, 100)});
    return out;
  },
  async videos(value) {
    const channel = await this.channel(value);
    const data = await this.json(this.BASE + '/afreeca/player_live_api.php', {form: {
      bno: channel.BNO, stream_type: 'common', type: 'aid', quality: 'master',
    }}, true);
    const token = this.checkChannel(data?.CHANNEL);
    if (typeof token.AID !== 'string' || !token.AID || typeof channel.CDN !== 'string' || !channel.CDN) {
      throw Park.error('UNSUPPORTED', 'No playable live stream is available');
    }
    const assigned = await this.json('https://livestream-manager.sooplive.com/broad_stream_assign.html', {params: {
      return_type: channel.CDN, broad_key: channel.BNO + '-common-master-hls',
    }});
    // The assigned live CDN is chosen by the original site; authorize per session and only validate public HTTPS and the HLS path.
    let url = null;
    try { const u = new URL(String(assigned?.view_url || ''), this.PLAY); url = Park.url.parse(u.href, this.PLAY, [u.hostname]); } catch (_) {}
    if (!url || !/\.m3u8$/i.test(url.pathname)) {
      throw Park.error('UNSUPPORTED', 'No playable live stream is available');
    }
    url.searchParams.set('aid', token.AID);
    return [{url: url.href, format: 'hls', label: 'Live', preferred: true, headers: {Referer: this.PLAY}}];
  },
});

Park.register({
  key: 'stripchat_asia', name: 'Stripchat Asian Live', version: '0.0.13', minAppVersion: '0.13.6', type: 'video', category: 'live',
  color: '#ff4d7d', description: 'Public Chinese and Asian live rooms', language: 'en', homepage: 'https://zh.stripchat.com/',
  domains: ['stripchat.com'], network: {mode: 'auto', origin: 'https://zh.stripchat.com', vpnHint: true},
  imageHeaders: {Referer: 'https://zh.stripchat.com/'},
  media: {mode: 'native', scope: 'session', origin: 'https://zh.stripchat.com'},
  chat: {domains: ['websocket-sp-v6.stripchat.com']},
  idPattern: '^[1-9]\\d{5,11}$',
  defaultFeed: 'asia', // This list is always Asia. The single choice tells the Web client's region selector so.
  feeds: [{key: 'asia', label: 'Asia', options: [{key: 'region', label: 'Region', default: 'asia', values: [{value: 'asia', label: 'Asia'}]}]}],
  BASE: 'https://zh.stripchat.com',
  validId(value) { const id=String(value||''); if(!/^[1-9]\d{5,11}$/.test(id)) throw Park.error('NOT_FOUND','Invalid live room ID'); return id; },
  async json(path) {
    const r=await this.http.get(this.BASE+path,{headers:{Referer:this.BASE+'/'},timeout:20000});
    if(!r.ok) throw Park.error(r.status===404?'NOT_FOUND':'HTTP',r.status===404?'Live room not found':'Live request failed',{status:r.status});
    try{return r.json();}catch(_){throw Park.error('PARSE','Invalid live data');}
  },
  isAsian(row, context = '') {
    const gender = String(row?.broadcastGender || row?.gender || '').toLowerCase();
    if (!['female', 'females'].includes(gender)) return false;
    const country = String(row?.country || '').toLowerCase();
    if (/^(?:cn|tw|jp|kr|hk|mo|sg|my)$/.test(country)) return true;
    const tags = [
      ...(Array.isArray(row?.tags) ? row.tags : []),
      ...(Array.isArray(row?.lastTagsAliases) ? row.lastTagsAliases : []),
      ...(Array.isArray(row?.tagGroups) ? row.tagGroups.flatMap(x => x?.tags || []) : []),
      String(context || '')
    ].join(' ').toLowerCase();
    return /(?:chinese|japanese|korean|taiwan|asian|hong[ -]?kong|singapore|malaysia|中国|中文|日本|韩国|台湾|亞洲|亚洲)/i.test(tags);
  },
  cover(value) {
    // The preview image CDN changes hosts, so only require a public HTTPS address.
    try {
      const base = 'https://static-proxy.strpst.com';
      const url = new URL(String(value).trim(), base);
      return Park.url.parse(url.href, base, [url.hostname])?.href || '';
    } catch (_) { return ''; }
  },
  item(row, context = '') {
    const id=String(row?.id||''), cover=this.cover(row?.previewUrlThumbSmall||row?.previewUrlThumbBig||row?.avatarUrl);
    if(!/^[1-9]\d{5,11}$/.test(id)||!row?.username||row.status!=='public'||row.isLive!==true||!this.isAsian(row, context)) return null;
    return {id,title:String(row.username),cover,coverAspect:16/9,url:this.BASE+'/'+encodeURIComponent(row.username),mediaKind:'video',views:Number(row.viewersCount)||undefined,chapters:null};
  },
  async feed(key,req={}) {
    if(key!=='asia') throw Park.error('CONFIG','Unknown live feed');
    const page=Math.max(1,Math.floor(Number(req.page)||1));
    const tags = ['tagLanguageChinese', 'tagLanguageJapanese', 'tagLanguageKorean'];
    const responses = await Promise.all(tags.map(async tag => {
      const filter = encodeURIComponent(JSON.stringify([[tag]]));
      const data = await this.json('/api/front/models?limit=20&offset='+((page-1)*20)+'&primaryTag=girls&filterGroupTags='+filter);
      if (!Array.isArray(data?.models)) throw Park.error('PARSE','Invalid live data');
      return {tag, data};
    }));
    const entries = responses.flatMap(({tag, data}) => data.models.map(row => ({row, context: tag})));
    if(!entries.length&&!responses.some(({data}) => Number.isFinite(Number(data?.totalCount)))) throw Park.error('PARSE','Invalid live data');
    const unique = new Map();
    for (const entry of entries) {
      const item = this.item(entry.row, entry.context);
      if (item && !unique.has(item.id)) unique.set(item.id, item);
    }
    this.remember(entries.map(entry => entry.row).filter(row => unique.has(String(row?.id||''))));
    return {items:[...unique.values()],page,hasNext:responses.some(({data}) => data.models.length === 20)};
  },
  // The single-room API is often hit by Cloudflare challenges; the list API already gives the stream name and the site's current playback host, so cache them briefly and use them directly.
  remember(rows) {
    const saved = this.store.get('rooms') || {};
    for (const row of rows) {
      const id = String(row?.id || ''), stream = String(row?.streamName || id);
      if (!/^[1-9]\d{5,11}$/.test(id) || !/^\d{6,12}$/.test(stream)) continue;
      delete saved[id];
      saved[id] = {title: String(row.username), cover: this.cover(row?.previewUrlThumbSmall || row?.previewUrlThumbBig || row?.avatarUrl),
        stream, hls: String(row?.hlsPlaylist || ''), at: Date.now()};
    }
    const ids = Object.keys(saved);
    for (const id of ids.slice(0, Math.max(0, ids.length - 300))) delete saved[id];
    this.store.set('rooms', saved);
  },
  cachedRoom(id) {
    const room = (this.store.get('rooms') || {})[id];
    return room && Date.now() - room.at < 15 * 60 * 1000 ? room : null;
  },
  async room(value) {
    const id = this.validId(value), data = await this.json('/api/front/v2/models/' + id + '/cam');
    const profile = data?.user, user = profile?.user, cam = data?.cam;
    if (!user || String(user.id) !== id || user.isDeleted === true) throw Park.error('NOT_FOUND', 'Live room not found');
    // The Asia scope is decided by the list's language tags; single-room data often lacks country and tags, so do not re-check it, or rooms from the list could not be opened.
    if (user.status !== 'public' || user.isLive !== true || cam?.isCamAvailable !== true) {
      throw Park.error('UNSUPPORTED', 'Live room is currently unavailable', {diagnostics: {reason: 'OFFLINE'}});
    }
    return {id, user, cam};
  },
  async detail(value, preview) {
    const id = this.validId(value);
    // The web client passes only the room ID and reuses the validated preview from the public list; the single-room API is often blocked by the site's firewall.
    const cached = this.cachedRoom(id);
    if (cached && cached.title && !preview) preview = {id, title: cached.title, cover: cached.cover};
    if (preview?.id === id && preview.title && cached) {
      return {id,title:String(preview.title),cover:this.cover(preview.cover),coverAspect:16/9,url:this.BASE+'/'+encodeURIComponent(preview.title),description:'',authors:[],tags:[],chapters:null,mediaKind:'video'};
    }
    const {user} = await this.room(value);
    return {id,title:String(user.username||user.name||id),cover:this.cover(user.previewUrlThumbBig||user.previewUrlThumbSmall),coverAspect:16/9,url:this.BASE+'/'+encodeURIComponent(user.username||id),description:String(user.description||''),authors:[],tags:[],chapters:null,mediaKind:'video'};
  },
  async liveChat(value) {
    // Chat rechecks the public room every time instead of substituting the playback cache for current access.
    const {id, user} = await this.room(value);
    const config = await this.json('/api/front/v3/config/initial-dynamic?requestPath=' + encodeURIComponent('/' + user.username));
    const auth = config?.initialDynamic?.websocket;
    let target; try { target = new URL(auth?.url); } catch (_) { throw Park.error('PARSE', 'Invalid live data'); }
    if (target.protocol !== 'wss:' || !this.chat.domains.includes(target.hostname) || target.port || target.username || target.password || target.hash ||
        target.pathname !== '/connection/websocket' || !Park.url.parse(target.href.replace(/^wss:/, 'https:'), undefined, this.chat.domains) ||
        typeof auth?.token !== 'string' || !auth.token || auth.token.length > 16384) throw Park.error('PARSE', 'Invalid live data');
    const history = await this.json('/api/front/v2/models/' + id + '/chat');
    if (!Array.isArray(history?.messages)) throw Park.error('PARSE', 'Invalid live data');
    // Keep only history identities; neither replay room-entry history nor put message bodies into protocol state.
    const seen = [...new Set(history.messages.slice(-100).filter(m => String(m?.modelId) === id)
      .map(m => String(m?.id || '')).filter(x => x && x.length <= 256))];
    return {transport: 'websocket', url: target.href, state: {roomId: id, channel: 'newChatMessage@' + id, token: auth.token, seen, stage: 'initial'}};
  },
  liveChatEvent(state, event) {
    const out = {state: {...state, seen: [...(state.seen || [])]}, send: [], messages: []};
    if (event.type === 'open') {
      if (state.stage !== 'initial' || typeof state.token !== 'string' || !state.token) return {...out, error: true};
      out.send.push(JSON.stringify({id: 1, connect: {token: state.token}}));
      delete out.state.token;
      out.state.stage = 'connecting';
      return out;
    }
    if (event.type !== 'message' || typeof event.data !== 'string') return out;
    for (const line of event.data.split('\n').filter(Boolean).slice(0, 100)) {
      let packet; try { packet = JSON.parse(line); } catch (_) { continue; }
      if (!packet || typeof packet !== 'object' || Array.isArray(packet)) continue;
      if (!Object.keys(packet).length) {
        if (!out.send.includes('{}')) out.send.push('{}');
        continue;
      }
      if (packet.error || packet.push?.disconnect || (packet.push?.unsubscribe && packet.push.channel === state.channel)) return {...out, error: true, messages: []};
      if (packet.id === 1 && packet.connect && out.state.stage === 'connecting') {
        out.state.stage = 'subscribing';
        out.send.push(JSON.stringify({id: 2, subscribe: {channel: state.channel}}));
      } else if (packet.id === 2 && packet.subscribe && out.state.stage === 'subscribing') {
        out.state.stage = 'connected';
        out.connected = true;
      }
      if (out.state.stage !== 'connected' || packet.push?.channel !== state.channel) continue;
      const m = packet.push.pub?.data?.message;
      if (!m || String(m.modelId) !== state.roomId || m.type !== 'text' || m.isDeleted || typeof m.details?.body !== 'string' || !m.details.body.trim()) continue;
      const id = String(m.id || '');
      if (!id || id.length > 256 || out.state.seen.includes(id)) continue;
      out.state.seen.push(id);
      if (out.state.seen.length > 512) out.state.seen.shift();
      out.messages.push({id: state.roomId + ':' + id, text: m.details.body.slice(0, 2000)});
    }
    return out;
  },
  async hlsDomains() {
    // The site config provides HLS fallback domains; switch to them when the primary domain is unavailable, like the site's own player.
    const cached = this.store.get('hlsDomains');
    if (cached && Date.now() - cached.at < 6 * 3600 * 1000) return cached.domains;
    let fallback = [];
    try {
      const config = JSON.stringify(await this.json('/api/front/v3/config/static'));
      fallback = JSON.parse(config.match(/"fallbackDomains":(\[[^\]]*\])/)?.[1] || '[]')
        .filter(d => typeof d === 'string' && /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(d));
    } catch (_) {}
    const domains = [...new Set([...fallback, 'doppiocdn.org'])];
    this.store.set('hlsDomains', {at: Date.now(), domains});
    return domains;
  },
  async videos(value) {
    const id = this.validId(value), cached = this.cachedRoom(id);
    const stream = cached ? cached.stream : String((await this.room(value)).cam.streamName || id);
    if(!/^\d{6,12}$/.test(stream)) throw Park.error('PARSE','Invalid live data');
    // Prefer the playback host from the site's list, then the fallback domains from the site config.
    let current = '';
    try { const u = new URL(cached?.hls || ''); if (u.protocol === 'https:' && /^[a-z0-9.-]+$/i.test(u.hostname)) current = u.hostname; } catch (_) {}
    const hosts = [...new Set([current, ...(await this.hlsDomains()).map(domain => 'edge-hls.' + domain)].filter(Boolean))];
    // Public protocol parameter of the site's native player; the master playlist passes it on to each quality. Same-named variants are mirrors, and the app takes the first available one in order.
    return hosts.map((host, index) => ({
      url:'https://'+host+'/hls/'+stream+'/master/'+stream+'_auto.m3u8?pkey=B0p93vi8Uj6AYyZb',
      format:'hls',label:'Live',preferred:index===0,headers:{Referer:this.BASE+'/'},
    }));
  }
});

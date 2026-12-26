Park.register({
  key: 'xlovecam', name: 'XloveCam', version: '0.0.12', minAppVersion: '0.13.6', type: 'video', category: 'live', language: 'en',
  chat: {domains: ['spg1-eu-nl.wlresources.com']},
  color: '#990000', description: 'Public live rooms', homepage: 'https://www.xlovecam.com/en/', domains: ['xlovecam.com'],
  network: {mode: 'native', origin: 'https://www.xlovecam.com', vpnHint: true},
  media: {mode: 'native', scope: 'session', origin: 'https://www.xlovecam.com'},
  imageHeaders: {Referer: 'https://www.xlovecam.com/en/'}, idPattern: '^[A-Za-z0-9_-]{2,80}$', defaultFeed: 'popular', feeds: [{key: 'popular', label: 'Popular', options: [
    {key: 'group', label: 'Categories', default: '10', dynamic: true, values: []},
    {key: 'category', label: 'Categories', default: '', dynamic: true, dependsOn: ['group'], values: []},
  ]}],
  async filterOptions(req) {
    if (req.scope !== 'feed' || req.feed !== 'popular') return [];
    const data = await this.page('/en/'), groups = data?.online?.filter?.data;
    if (!Array.isArray(groups)) throw Park.error('PARSE', 'Invalid live data');
    const usable = g => Array.isArray(g.itemList) && g.itemList.some(x => /^\/en\/models\/[a-z0-9-]+\/$/.test(x.uri));
    if (req.filter === 'group') return groups.filter(usable).map(g => ({value: String(g.id), label: g.title}));
    if (req.filter !== 'category') return [];
    const group = groups.find(g => String(g.id) === String(req.values?.group || '10'));
    return [{value: '', label: 'All'}, ...(group?.itemList || []).filter(x => /^\/en\/models\/[a-z0-9-]+\/$/.test(x.uri)).map(x => ({value: x.uri, label: x.title}))];
  },
  parse(html) { const m = String(html).match(/<script[^>]+id=["']app-data["'][^>]*>([\s\S]*?)<\/script>/i); if (!m) throw Park.error('PARSE', 'Invalid live data'); try { return JSON.parse(m[1]); } catch (_) { throw Park.error('PARSE', 'Invalid live data'); } },
  item(x) { const id = String(x?.nickname || ''), cover = String(x?.profileImg || ''), hls = String(x?.hlsPlaylist || ''); if (!/^[A-Za-z0-9_-]{2,80}$/.test(id) || !cover || !hls || x.showType !== 1) return null; return {id, title: id, cover, coverAspect: 4/3, rating: Number(x.rating) || undefined, url: 'https://www.xlovecam.com/en/model/' + encodeURIComponent(id.toLowerCase()) + '/', mediaKind: 'video', chapters: null}; },
  async page(path) { const r = await this.http.get('https://www.xlovecam.com' + path, {timeout: 30000}); if (!r.ok) throw Park.error('HTTP', 'Live request failed', {status: r.status}); return this.parse(r.body); },
  rows(data) { const rows = data?.online?.performerList?.performerList; if (!Array.isArray(rows)) throw Park.error('PARSE', 'Invalid live data'); return rows.map(x => this.item(x)).filter(Boolean); },
  async feed(key, req = {}) {
    if (key !== 'popular') throw Park.error('CONFIG', 'Unknown live feed');
    const path = String(req.options?.category || '/en/');
    if (path !== '/en/' && !/^\/en\/models\/[a-z0-9-]{1,100}\/$/.test(path)) throw Park.error('CONFIG', 'Invalid filter parameters');
    const page = Math.max(1, Number(req.page) || 1), data = await this.page(path);
    let result = data?.online?.performerList;
    if (page > 1) {
      let next; try { next = JSON.parse(String(req.cursor || '')); } catch (_) { throw Park.error('CONFIG', 'Invalid live pagination'); }
      if (next?.path !== path || !Number.isInteger(next?.from) || next.from < 25 || next.from > 10000 || !Number.isInteger(next.time)) throw Park.error('CONFIG', 'Invalid live pagination');
      delete next.path;
      const token = data?.Config?.csrfProtectionToken;
      if (typeof token !== 'string' || !token) throw Park.error('PARSE', 'Invalid live data');
      const input = {config: {filter: data?.online?.filter?.selected || {}, nickname: '', favorite: 0, recent: 0, vip: 0, sort: {id: data?.online?.sort?.selected || 35}}, offset: {from: next.from, length: 25}, origin: 'btn-more', stat: 0, data: next, csrfProtectionToken: token};
      const pairs = [];
      function add(path, value) { if (value && typeof value === 'object') { for (const [k, v] of Object.entries(value)) add(path ? path + '[' + k + ']' : k, v); } else if (value !== undefined) pairs.push(encodeURIComponent(path) + '=' + encodeURIComponent(value == null ? '' : String(value))); }
      for (const [k, v] of Object.entries(input)) add(k, v);
      const r = await this.http.post('https://www.xlovecam.com/performerAction/onlineList/?x-req=' + page + '&x-off-s=' + next.from, {readOnly: true, body: pairs.join('&'), headers: {'Content-Type': 'application/x-www-form-urlencoded', 'X-Requested-With': 'XMLHttpRequest', Referer: 'https://www.xlovecam.com/en/'}, timeout: 30000});
      if (!r.ok) throw Park.error('HTTP', 'Live request failed', {status: r.status});
      try { result = r.json()?.content; } catch (_) { throw Park.error('PARSE', 'Invalid live data'); }
    }
    if (!Array.isArray(result?.performerList)) throw Park.error('PARSE', 'Invalid live data');
    const next = result.nextQuery, hasNext = result.moreItemAvailable === true && Number.isInteger(next?.from) && Number.isInteger(next?.time);
    return {items: result.performerList.map(x => this.item(x)).filter(Boolean), page, hasNext, cursor: hasNext ? JSON.stringify({path, from: next.from, time: next.time, off: next.off ?? null}) : null};
  },
  performer(data, id) { const p = data?.chat?.performerInfo?.performer || data?.bioPageData?.performer; if (!p || String(p.nickname || '').toLowerCase() !== id.toLowerCase()) return null; const stream = p.liveStreamInfo || p.streamInfo || {}; return {nickname: p.nickname, profileImg: p.profileImg || stream.profileImg, hlsPlaylist: stream.hlsPlaylist || p.hlsPlaylistFree, rating: stream.rating, showType: stream.showType ?? p.showType, online: p.online ?? p.isOnline}; },
  async detail(value) { const id = String(value || ''); if (!/^[A-Za-z0-9_-]{2,80}$/.test(id)) throw Park.error('NOT_FOUND', 'Live room not found'); const data = await this.page('/en/model/' + encodeURIComponent(id.toLowerCase()) + '/'); const x = this.performer(data, id); if (!x) throw Park.error('NOT_FOUND', 'Live room is offline or unavailable'); if (x.showType !== 1 || !(x.online === 1 || x.online === true)) throw Park.error('NOT_FOUND', 'Live room is offline or unavailable', {diagnostics: {reason: 'OFFLINE'}}); const row = this.item(x) || {id, title: id, cover: String(x.profileImg || ''), url: 'https://www.xlovecam.com/en/model/' + encodeURIComponent(id.toLowerCase()) + '/', mediaKind: 'video', chapters: null}; return {...row, tags: [], description: ''}; },
  async liveChat(value) {
    const id = String(value || '');
    if (!/^[A-Za-z0-9_-]{2,80}$/.test(id)) throw Park.error('NOT_FOUND', 'Live room not found');
    const data = await this.page('/en/model/' + encodeURIComponent(id.toLowerCase()) + '/');
    const auth = data?.chat?.performerInfo?.performer?.rtmpWs;
    let target; try { target = new URL(auth?.websocketUrl); } catch (_) { throw Park.error('PARSE', 'Invalid live data'); }
    if (target.protocol !== 'wss:' || !this.chat.domains.includes(target.hostname) || !Park.url.parse(target.href.replace(/^wss:/, 'https:'), undefined, this.chat.domains) ||
        !['nickname','tokenAccessControl','securityPayload','channelToJoin'].every(key => typeof auth[key] === 'string' && auth[key])) throw Park.error('PARSE', 'Invalid live data');
    return {transport: 'websocket', url: target.href, state: {auth: {nickname: auth.nickname, tokenAccessControl: auth.tokenAccessControl, securityPayload: auth.securityPayload, channelToJoin: auth.channelToJoin}}};
  },
  liveChatEvent(state, event) {
    const out = {state: {...state}, send: [], messages: []};
    if (event.type === 'open') {
      const a = state.auth;
      if (!a) return {...out, error: true};
      out.send.push(JSON.stringify({cmd: 1, argList: [a.nickname, a.tokenAccessControl, a.securityPayload, a.channelToJoin], msg: 'WebChatSocket/1.0', tag: 256}));
      out.state = {channel: a.channelToJoin, authenticated: false};
      return out;
    }
    if (event.type !== 'message' || typeof event.data !== 'string') return out;
    for (const line of event.data.split('\n').filter(Boolean).slice(0, 100)) {
      let m; try { m = JSON.parse(line); } catch (_) { continue; }
      if (m.cmd === 1 && !out.state.authenticated && Array.isArray(m.argList) && m.argList.length) {
        out.state.authenticated = true;
        out.send.push(JSON.stringify({cmd: 4, argList: [out.state.channel], tag: 512}));
      } else if (m.cmd === 4) out.connected = true;
      else if (m.cmd === 11) out.send.push(JSON.stringify({cmd: 12, tag: m.tag, msg: m.msg}));
      else if (m.cmd === 13) out.error = true;
      else if (m.cmd === 2 && !m.argIntList?.[0] && typeof m.msg === 'string' && m.msg.trim() && typeof m.uid === 'string' && typeof m.prefix === 'string' && m.prefix.includes('!')) {
        if (out.state.channel && m.argList?.[0] !== out.state.channel) continue;
        out.messages.push({id: m.uid, text: m.msg.slice(0, 2000), author: m.prefix.split('!')[0].slice(0, 100), isHistory: Number(m.ts) > 0});
      }
    }
    return out;
  },
  publicUrl(value, base = this.BASE) {
    // CDN hosts change, so only require a public HTTPS address; work identity is still validated by the site domain.
    try { const url = new URL(String(value).trim(), base); return Park.url.parse(url.href, base, [url.hostname]); } catch (_) { return null; }
  },
  async videos(value) { const id = String(value || ''); if (!/^[A-Za-z0-9_-]{2,80}$/.test(id)) throw Park.error('NOT_FOUND', 'Live room not found'); const data = await this.page('/en/model/' + encodeURIComponent(id.toLowerCase()) + '/'); const x = this.performer(data, id); const url = this.publicUrl(x?.hlsPlaylist, 'https://www.xlovecam.com')?.href; if (x && (x.showType !== 1 || !(x.online === 1 || x.online === true))) throw Park.error('UNSUPPORTED', 'No playable live stream is available', {diagnostics: {reason: 'OFFLINE'}}); if (!url) throw Park.error('UNSUPPORTED', 'No playable live stream is available'); return [{url, format: 'hls', label: 'Live', preferred: true, headers: {Referer: 'https://www.xlovecam.com/en/'}}]; },
});


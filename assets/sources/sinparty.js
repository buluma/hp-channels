Park.register({
  key: 'sinparty', name: 'SinParty', version: '0.0.12', minAppVersion: '0.13.6', type: 'video', category: 'live', language: 'en',
  color: '#e83e8c', description: 'Public rooms hosted by this site', homepage: 'https://sinparty.com/', domains: ['sinparty.com'],
  network: {mode: 'native', origin: 'https://sinparty.com', vpnHint: true},
  media: {mode: 'native', scope: 'session', origin: 'https://sinparty.com'},
  chat: {domains: ['realtime.ably.io']},
  imageHeaders: {Referer: 'https://sinparty.com/'}, idPattern: '^user[0-9a-f]{8,64}$', defaultFeed: 'popular', feeds: [{key: 'popular', label: 'Popular'}],
  // The uploader is the account in the room address; vault uploads file recordings under it, while a listed title can be a display name (HP-165).
  item(x) { if (!x?.creator_user_hash || !x?.model_hash || !x?.slug || (x.live_status !== true && x.isLive !== true) || x.type !== 'public') return null; const cover = String(x.thumbnail_url || ''); if (!cover) return null; return {id: String(x.creator_user_hash), title: String(x.title || x.slug), cover, coverAspect: 16/9, subtitle: String(x.country || ''), uploader: String(x.slug), views: Number.isFinite(x.viewers) ? x.viewers : undefined, url: 'https://sinparty.com' + String(x.live_url || '/' + x.slug), mediaKind: 'video', chapters: null}; },
  async api(path, options = {}) { const r = await this.http.get('https://api.sinparty.com/v2/web/live-cams/web-rtc' + path, {...options, timeout: 30000}); if (!r.ok) throw Park.error('HTTP', 'Live request failed', {status: r.status}); try { return r.json()?.data; } catch (_) { throw Park.error('PARSE', 'Invalid live data'); } },
  async feed(key, req = {}) {
    if (key !== 'popular') throw Park.error('CONFIG', 'Unknown live feed');
    const page = Math.max(1, Number(req.page) || 1);
    if (page > 1) return {items: [], page, hasNext: false};
    const data = await this.api('', {params: {page: 1}});
    if (!Array.isArray(data?.items)) throw Park.error('PARSE', 'Invalid live data');
    const candidates = data.items.map(x => this.item(x)).filter(Boolean), items = [];
    // The recommendation index may lag; check room status before display, limit concurrency and keep the recommended order.
    for (let offset = 0; offset < candidates.length; offset += 4) {
      const batch = await Promise.all(candidates.slice(offset, offset + 4).map(async item => {
        const room = await this.api('/' + encodeURIComponent(item.id));
        if (room?.user_hash !== item.id || room.isLive !== true || room.type !== 'public' ||
            !this.publicUrl(room.playback_url, 'https://sinparty.com')) return null;
        return item;
      }));
      items.push(...batch.filter(Boolean));
    }
    return {items, page, hasNext: false};
  },
  publicUrl(value, base = this.BASE) {
    // CDN hosts change, so only require a public HTTPS URL; work identity is still validated by the site domain.
    try { const url = new URL(String(value).trim(), base); return Park.url.parse(url.href, base, [url.hostname]); } catch (_) { return null; }
  },
  async detail(value) { const id = String(value || ''); if (!/^user[0-9a-f]{8,64}$/.test(id)) throw Park.error('NOT_FOUND', 'Live room not found'); const d = await this.api('/' + encodeURIComponent(id)); if (d?.user_hash !== id) throw Park.error('NOT_FOUND', 'Live room is offline or unavailable'); if (!d.isLive || d.type !== 'public') throw Park.error('NOT_FOUND', 'Live room is offline or unavailable', {diagnostics: {reason: 'OFFLINE'}}); const path = String(d.live_url || ''), account = path.split('/').filter(Boolean).pop(); return {id, title: account || id, ...(account ? {uploader: account} : {}), cover: String(d.thumbnail_url || d.snapshot || ''), coverAspect: 16 / 9, url: Park.url.parse(path, 'https://sinparty.com', this.domains)?.href || '', mediaKind: 'video', chapters: null, description: String(d.details || ''), tags: []}; },
  async chatToken(body) {
    const r = await this.http.post('https://api.sinparty.com/v2/broadcasting/auth', {json: body, readOnly: true, headers: {Referer: 'https://sinparty.com/'}, timeout: 30000});
    if (!r.ok) throw Park.error('HTTP', 'Live request failed', {status: r.status});
    let token; try { token = r.json()?.token; } catch (_) { /* reported below */ }
    if (typeof token !== 'string' || !token) throw Park.error('PARSE', 'Invalid live data');
    return token;
  },
  // Guests first get a general token, then exchange it for one that covers the room's channel.
  async liveChat(value) {
    const id = String(value || ''); if (!/^user[0-9a-f]{8,64}$/.test(id)) throw Park.error('NOT_FOUND', 'Live room not found');
    const d = await this.api('/' + encodeURIComponent(id));
    if (d?.user_hash !== id) throw Park.error('NOT_FOUND', 'Live room is offline or unavailable');
    if (!d.isLive || d.type !== 'public') throw Park.error('NOT_FOUND', 'Live room is offline or unavailable', {diagnostics: {reason: 'OFFLINE'}});
    const channel = 'private:room.events.' + id;
    const token = await this.chatToken({token: await this.chatToken({}), channel_name: channel, source: '', creator_user_id: d.user_id});
    return {transport: 'websocket', url: 'wss://realtime.ably.io/?' + new URLSearchParams({access_token: token, format: 'json', heartbeats: 'true', v: '2'}), headers: {Origin: 'https://sinparty.com'}, state: {channel}};
  },
  // Message bodies are HTML; tips, private messages and messages to one person are left out.
  chatMessage(data, name) {
    const message = data?.message;
    if (name !== 'App\\Events\\ChatMessageSent' || message?.type !== 'live_stream_public' || message.direct_to || typeof message.body !== 'string') return null;
    return {id: String(message.id ?? ''), text: Park.html.text(Park.html.parse('<html><body>' + message.body.slice(0, 20000) + '</body></html>').body).trim().slice(0, 2000), author: String(message.sender?.title || '').slice(0, 100)};
  },
  // The site's chat runs on Ably. Actions: 4 connected, 10 attach, 11 attached, 15 message; 6, 8, 9 and 13 end the connection or the channel.
  liveChatEvent(state, event) {
    const out = {state: {...state}, send: [], messages: []};
    if (event.type !== 'message') return out;
    let packet; try { packet = JSON.parse(event.data); } catch (_) { throw Park.error('PARSE', 'Invalid live data'); }
    if ([6, 8, 9, 13].includes(packet?.action)) return {...out, error: true};
    if (packet?.action === 4 && !state.joined) { out.state.joined = true; out.send.push(JSON.stringify({action: 10, channel: state.channel})); }
    if (packet?.channel !== state.channel) return out;
    if (packet.action === 11) out.connected = true;
    if (packet.action === 15) for (const row of Array.isArray(packet.messages) ? packet.messages : []) {
      let data; try { data = JSON.parse(row.data); } catch (_) { continue; }
      const message = this.chatMessage(data, row.name);
      if (message?.text) out.messages.push(message);
    }
    return out;
  },
  async videos(value) { const id = String(value || ''); if (!/^user[0-9a-f]{8,64}$/.test(id)) throw Park.error('NOT_FOUND', 'Live room not found'); const d = await this.api('/' + encodeURIComponent(id)); const url = this.publicUrl(d?.playback_url, 'https://sinparty.com')?.href; if (d?.user_hash === id && (d.isLive !== true || d.type !== 'public')) throw Park.error('UNSUPPORTED', 'No playable live stream is available', {diagnostics: {reason: 'OFFLINE'}}); if (!url || d?.user_hash !== id) throw Park.error('UNSUPPORTED', 'No playable live stream is available'); return [{url, format: 'hls', label: 'Live', preferred: true, headers: {Referer: 'https://sinparty.com/'}}]; },
});


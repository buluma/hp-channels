Park.register({
  key: 'swag_shortvideo', name: 'SWAG Short Videos', version: '0.0.10', minAppVersion: '0.13.6', type: 'video', category: 'shortvideo',
  color: '#e83e8c', description: 'Adult short videos from Taiwan and Japan with native playback', language: 'zh-Hant',
  homepage: 'https://swag.live/', domains: ['swag.live'],
  network: {mode: 'native', origin: 'https://swag.live', vpnHint: true},
  media: {mode: 'native', scope: 'session', origin: 'https://swag.live'},
  imageHeaders: {Referer: 'https://swag.live/'},
  imageNetwork: {mode: 'browser', origin: 'https://public.swag.live', domains: ['public.swag.live']},
  idPattern: '^[a-f0-9]{24}$', linkPatterns: ['swag\\.live/(?:post|message)/([a-f0-9]{24})(?:[/?#]|$)'],
  defaultFeed: 'recommend', feeds: [{key: 'recommend', label: 'Recommended'}],
  API: 'https://api.swag.live', PUBLIC: 'https://public.swag.live', BASE: 'https://swag.live',
  validId(value) {
    const id = String(value || '').toLowerCase();
    if (!/^[a-f0-9]{24}$/.test(id)) throw Park.error('NOT_FOUND', 'Invalid video ID');
    return id;
  },
  async api(path, options = {}) {
    const r = await this.http.get(this.API + path, {headers: {Referer: this.BASE + '/', 'Accept-Language': 'zh-TW', ...(options.headers || {})}, timeout: 20000});
    if (!r.ok) throw Park.error(r.status === 404 ? 'NOT_FOUND' : 'HTTP', r.status === 404 ? 'Video not found' : 'Short video request failed', {status: r.status});
    try { return {data: r.json(), headers: r.headers || {}, url: r.url}; } catch (_) { throw Park.error('PARSE', 'Invalid short video data'); }
  },
  isAsia(row) {
    const values = [...(Array.isArray(row?.categories) ? row.categories : []), ...(Array.isArray(row?.hashtags) ? row.hashtags : []), String(row?.caption || ''), String(row?.text || '')].join(' ').toLowerCase();
    return /taiwan|japan|japanese|korea|korean|china|chinese|hong ?kong|台灣|台湾|日本|韓國|韩国|中國|中国/.test(values);
  },
  isFreeShort(row) {
    return row && row.sfw === false && String(row.type || '') === 'short' && Number(row.unlockPrice || row.unlock_price || 0) === 0 &&
      Array.isArray(row.assets) && row.assets.some(x => /^video\/(?:mp4|quicktime)$/i.test(String(x?.['content-type'] || '')) && typeof x.url === 'string');
  },
  cover(row) {
    // The cover CDN changes hosts, so only require a public HTTPS address.
    const value = row?.metadata?.thumbnail_url || row?.metadata?.thumbnail_blurred_url || '';
    try { const u = new URL(String(value).trim(), this.PUBLIC); return Park.url.parse(u.href, this.PUBLIC, [u.hostname])?.href || ''; } catch (_) { return ''; }
  },
  async work(id, preview) {
    const value = this.validId(id), {data} = await this.api('/messages/' + value);
    if (!this.isFreeShort(data) || !this.isAsia(data)) {
      if (Number(data?.unlockPrice || 0) > 0) throw Park.error('LOGIN_REQUIRED', 'The video must be unlocked on the original site');
      throw Park.error('UNSUPPORTED', 'Video is currently unavailable');
    }
    const rawTitle = typeof data.caption === 'object' ? data.caption?.text : data.caption;
    const title = String(rawTitle || data.text || preview?.title || value).replace(/\s+/g, ' ').trim().slice(0, 160).replace(/[\uD800-\uDBFF]$/, '') || value;
    const cover = this.cover(data);
    if (!cover) throw Park.error('PARSE', 'Invalid short video data');
    return {id: value, title, cover, coverAspect: 16 / 9, url: this.BASE + '/post/' + value, description: title,
      tags: (Array.isArray(data.hashtags) ? data.hashtags : []).filter(x => typeof x === 'string' && x.trim()).map(name => ({name: name.trim(), keyword: name.trim()})),
      duration: Number(data.duration || data.assets?.find(x => x.duration)?.duration) || undefined, views: Number(data.metadata?.views) || undefined,
      uploaded: data.postedAt ? new Date(Number(data.postedAt) * 1000).toISOString() : undefined, chapters: null, mediaKind: 'video'};
  },
  async list(path, page, previewItems = []) {
    const {data} = await this.api(path + (path.includes('?') ? '&' : '?') + 'limit=20&page=' + page);
    if (!Array.isArray(data)) throw Park.error('PARSE', 'Invalid short video data');
    const items = [];
    for (const row of data) {
      const id = String(row?.id || '');
      if (!/^[a-f0-9]{24}$/.test(id)) continue;
      try {
        const work = await this.work(id, previewItems.find(x => x.id === id));
        items.push(work);
      } catch (error) {
        // Only excluded or removed works may be skipped. Transport and parser
        // failures must remain retryable instead of becoming an empty page.
        if (!['NOT_FOUND', 'UNSUPPORTED', 'LOGIN_REQUIRED'].includes(error?.code)) throw error;
      }
    }
    return {items, page, hasNext: data.length === 20};
  },
  async feed(key, req = {}) {
    if (key !== 'recommend') throw Park.error('CONFIG', 'Unknown video feed');
    return this.list('/feeds/shorts_curated', Math.max(1, Math.floor(Number(req.page) || 1)));
  },
  async detail(id, preview) { return this.work(id, preview); },
  async videos(id) {
    const value = this.validId(id);
    const {data} = await this.api('/messages/' + value);
    if (!this.isFreeShort(data) || !this.isAsia(data)) throw Park.error('UNSUPPORTED', 'Video is currently unavailable');
    const asset = data.assets.find(x => x.aes === true && /^video\/(?:mp4|quicktime)$/i.test(String(x['content-type'] || '')) &&
      /^[a-f0-9]{24}$/.test(String(x.id || '')) && x.url === '/assets/' + x.id + '/manifest.m3u8');
    if (!asset) throw Park.error('UNSUPPORTED', 'Video is currently unavailable');
    const clientId = await Park.crypto.uuid(), sessionId = await Park.crypto.uuid();
    const keyEncryptionKey = await Park.crypto.sha256Hex(clientId + sessionId);
    const masterUrl = this.PUBLIC + asset.url;
    const master = await this.mediaText(masterUrl);
    const lines = master.split(/\r?\n/).map(x => x.trim()).filter(Boolean);
    if (lines[0] !== '#EXTM3U') throw Park.error('PARSE', 'Invalid short video data');
    const variants = [];
    for (let i = 0; i < lines.length; i++) {
      if (!lines[i].startsWith('#EXT-X-STREAM-INF:')) continue;
      const size = lines[i].match(/(?:^|,)RESOLUTION=\d+x(\d+)/);
      const next = lines[i + 1] || '';
      if (!size || !/^[a-z0-9_-]+\.m3u8$/i.test(next) || /(?:^|,)(?:AUDIO|VIDEO|SUBTITLES)=/.test(lines[i])) {
        throw Park.error('PARSE', 'Invalid short video data');
      }
      variants.push({url: new URL(next, masterUrl).href, quality: Number(size[1])});
    }
    if (!variants.length || variants.length > 8) throw Park.error('PARSE', 'Invalid short video data');
    const keys = {};
    const sources = [];
    for (const variant of variants) {
      const text = await this.mediaText(variant.url);
      if (!text.startsWith('#EXTM3U') || !text.split(/\r?\n/).includes('#EXT-X-ENDLIST')) {
        throw Park.error('PARSE', 'Invalid short video data');
      }
      const output = [];
      const variantKeys = {};
      for (const line of text.split(/\r?\n/)) {
        if (!line.startsWith('#EXT-X-KEY:')) { output.push(line); continue; }
        const match = line.match(/^#EXT-X-KEY:METHOD=AES-128,URI="https:\/\/mock\.url\/messages\/<message_id>\/assets\/([a-f0-9]{24})\/key",IV=0x([0-9a-f]{32})$/i);
        if (!match || match[1] !== asset.id) throw Park.error('PARSE', 'Invalid short video data');
        const path = '/messages/' + value + '/assets/' + asset.id + '/key';
        const keyUrl = this.API + path;
        if (!keys[keyUrl]) {
          const response = await this.api(path, {headers: {'X-Client-ID': clientId, 'X-Session-ID': sessionId}});
          const wrapped = response.data;
          if (!/^[a-f0-9]{24}$/i.test(String(wrapped.nonce || '')) || !/^[a-f0-9]{64}$/i.test(String(wrapped.wrapped_key || ''))) {
            throw Park.error('PARSE', 'Invalid short video data');
          }
          const bytes = await Park.crypto.aesGcmDecrypt(wrapped.wrapped_key, keyEncryptionKey, wrapped.nonce);
          if (bytes.length !== 16) throw Park.error('PARSE', 'Invalid short video data');
          keys[keyUrl] = btoa(String.fromCharCode(...bytes));
        }
        variantKeys[keyUrl] = keys[keyUrl];
        output.push('#EXT-X-KEY:METHOD=AES-128,URI="' + keyUrl + '",IV=0x' + match[2]);
      }
      if (!Object.keys(variantKeys).length) throw Park.error('PARSE', 'Invalid short video data');
      sources.push({url: variant.url, quality: variant.quality, label: variant.quality + 'P', format: 'hls',
        headers: {Referer: this.BASE + '/'}, hls: {manifest: output.join('\n'), keys: variantKeys}});
    }
    sources.sort((a, b) => b.quality - a.quality);
    sources[0].preferred = true;
    return sources;
  },
  async mediaText(url) {
    const parsed = new URL(url);
    if (!Park.url.site(this, url) || parsed.search ||
        !/^\/assets\/[a-f0-9]{24}\/[a-z0-9_-]+\.m3u8$/i.test(parsed.pathname)) {
      throw Park.error('PARSE', 'Invalid short video data');
    }
    const response = await this.http.get(url, {timeout: 20000, headers: {Referer: this.BASE + '/'}});
    if (!response.ok) throw Park.error('HTTP', 'Short video request failed', {status: response.status});
    if (!response.body || response.body.length > 2 * 1024 * 1024) throw Park.error('PARSE', 'Invalid short video data');
    return response.body;
  }
});

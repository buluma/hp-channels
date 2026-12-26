/* Read the recommendation data provided by the site's pages; media uses native transport. */
Park.register({
  key: 'tikporn', name: 'Tik.porn', version: '0.0.15', minAppVersion: '0.13.6', type: 'video', category: 'shortvideo',
  color: '#FF427B', description: 'Vertical video recommendations with continuous playback and search', language: 'en',
  homepage: 'https://tik.porn/', domains: ['tik.porn'],
  network: {mode: 'browser', origin: 'https://tik.porn', vpnHint: true},
  imageHeaders: {Referer: 'https://image-cdn.tik.porn/'},
  imageNetwork: {mode: 'browser', origin: 'https://image-cdn.tik.porn', domains: ['image-cdn.tik.porn']},
  media: {mode: 'native', scope: 'session', origin: 'https://tik.porn'},
  idPattern: '^[1-9]\\d{0,11}$', linkPatterns: ['tik\\.porn/video/([1-9]\\d{0,11})(?:[/?#]|$)'],
  defaultFeed: 'recommend', feeds: [{key: 'recommend', label: 'Recommended'}], searchHint: 'Search titles or tags',
  BASE: 'https://tik.porn',
  validId(value) {
    const id = String(value);
    if (!/^[1-9]\d{0,11}$/.test(id)) throw Park.error('NOT_FOUND', 'Invalid video code');
    return id;
  },
  async page(path) {
    const r = await this.http.get(this.BASE + path, {origin: this.BASE, timeout: 30000});
    if (r.status === 404) throw Park.error('NOT_FOUND', 'Video not found');
    if (!r.ok) throw Park.error('HTTP', 'Short video request failed');
    const u = new URL(r.url || this.BASE + path);
    if (r.body.length > 4 * 1024 * 1024) throw Park.error('PARSE', 'Could not parse short video data');
    const text = Park.html.parse(r.body).querySelector('#__NEXT_DATA__')?.textContent;
    try {
      const p = JSON.parse(text).props.pageProps;
      if (!p || typeof p !== 'object') throw new Error();
      return p;
    } catch (_) { throw Park.error('PARSE', 'Could not parse short video data'); }
  },
  item(v) {
    const id = String(v?.id ?? v?.video_id ?? '');
    if (!/^[1-9]\d{0,11}$/.test(id)) return null;
    const title = v.metadata?.title || v.action_name || v.texts?.title;
    if (!title) return null;
    const cover = this.publicUrl(v.poster || v.poster_url)?.href || '';
    return {id, title, cover, coverAspect: 9/16, url: this.BASE + '/video/' + id,
      duration: v.duration ? String(v.duration) : undefined, likes: Number(v.likes ?? v.like_count) || null,
      views: Number(v.views ?? v.view_count) || null};
  },
  cursor(ids, next) {
    return JSON.stringify({ids: [...new Set(ids)].slice(-200), next: this.validId(next)});
  },
  async feed(key, req = {}) {
    if (key !== 'recommend') throw Park.error('CONFIG', 'Unknown video list');
    const page = Math.max(1, Math.floor(Number(req.page) || 1));
    if (!req.cursor) {
      const p = await this.page('/'), videos = p.videos?.data;
      if (!Array.isArray(videos)) throw Park.error('PARSE', 'Could not parse short video data');
      const rows = [...videos, ...(Array.isArray(p.initialRelatedVideos?.data) ? p.initialRelatedVideos.data : [])];
      const items = [...new Map(rows.map(v => this.item(v)).filter(Boolean).map(v => [v.id, v])).values()];
      if (!items.length) throw Park.error('PARSE', 'Could not parse short video data');
      return {items, page, hasNext: true, cursor: this.cursor(items.map(v => v.id), items[items.length - 1].id)};
    }
    let c;
    try { c = JSON.parse(req.cursor); } catch (_) { throw Park.error('CONFIG', 'Invalid short video pagination'); }
    if (!c || !Array.isArray(c.ids) || !c.ids.length || c.ids.length > 200
      || c.ids.some(id => typeof id !== 'string' || !/^[1-9]\d{0,11}$/.test(id))
      || typeof c.next !== 'string' || !c.ids.includes(c.next)) throw Park.error('CONFIG', 'Invalid short video pagination');
    const p = await this.page('/video/' + this.validId(c.next)), rows = p.initialRelatedVideos?.data;
    if (!Array.isArray(rows)) throw Park.error('PARSE', 'Could not parse short video data');
    const items = [...new Map(rows.map(v => this.item(v)).filter(v => v && !c.ids.includes(v.id)).map(v => [v.id, v])).values()];
    const hasNext = items.length > 0;
    return {items, page, hasNext, cursor: hasNext ? this.cursor([...c.ids, ...items.map(i => i.id)], items[items.length - 1].id) : undefined};
  },
  async search(req = {}) {
    const keyword = String(req.keyword || '').trim(), page = Math.max(1, Math.floor(Number(req.page) || 1));
    if (!keyword) return {items: [], page: 1, hasNext: false};
    // The home page removes page=1 after loading, so use the canonical address directly to keep the host from waiting on a rewritten navigation address.
    // It also rewrites capitals, spaces and percent codes, so send the search in the form the site keeps (HP-164).
    const term = new URLSearchParams({s: keyword.toLowerCase().replace(/\s+/g, ' ')}).toString().toLowerCase();
    const path = '/?' + term + (page > 1 ? '&page=' + page : '');
    let data = (await this.page(path)).initialVideoResults;
    // Server-side rendering occasionally returns null. Reload the same public search page only once; an empty array is a valid result.
    if (data === null) data = (await this.page(path)).initialVideoResults;
    if (!data || !Array.isArray(data.data) || !data.pagination || Number(data.pagination.page) !== page) throw Park.error('PARSE', 'Could not parse short video data');
    return {items: data.data.map(v => this.item(v)).filter(Boolean), page,
      hasNext: data.pagination.hasMore === true, totalPages: Number(data.pagination.totalPages) || undefined};
  },
  async video(id) {
    id = this.validId(id);
    const p = await this.page('/video/' + id), video = p.firstVideo;
    if (!video || String(video.id) !== id) throw Park.error('NOT_FOUND', 'Video not found');
    return video;
  },
  async comments(value, req = {}) {
    const id = this.validId(value), page = Math.max(1, Math.floor(Number(req.page) || 1));
    if (req.parentId || (req.sort && req.sort !== 'default')) throw Park.error('UNSUPPORTED', 'This comment operation is unavailable');
    if (page > 1) return {items: [], page, hasNext: false};
    const url = this.BASE + '/video/' + id, response = this.http.ensureOk(await this.http.get(url, {origin: this.BASE, timeout: 30000}));
    const doc = Park.html.parse(response.body), area = doc.querySelector('[class*="topComments"]');
    if (!area) throw Park.error('PARSE', 'Invalid comment data');
    const items = [], seen = new Set();
    for (const row of area.querySelectorAll('[id^="comment"]')) {
      const id = /^comment(\d+)$/.exec(row.id)?.[1], body = Park.comments.html(row.querySelector('[class*="commentText"]')?.innerHTML || '', url);
      if (!id || seen.has(id) || !body.length) continue;
      const author = row.querySelector('[class*="commentName"]'); seen.add(id);
      items.push({id, author: {name: Park.html.text(author), url: Park.comments.url(author?.getAttribute('href'), url),
        avatar: Park.comments.url(row.querySelector('[class*="commentAvatar"] img')?.getAttribute('src'), url)}, body,
        date: Park.html.text(row.querySelector('[class*="commentHeader"] > span:last-child')),
        likes: Number(Park.html.text(row.querySelector('[class*="numberLikes"]'))) || 0,
        replyCount: Number(/\d+/.exec(Park.html.text(row.querySelector('[class*="commentReplyCounter"]')))?.[0]) || 0});
    }
    if (!items.length) throw Park.error('PARSE', 'Invalid comment data');
    return {items, page, hasNext: false};
  },
  async detail(id) {
    const video = await this.video(id), seen = new Set(), tags = [];
    for (const tag of [video.action, ...(Array.isArray(video.tags) ? video.tags : [])]) {
      const name = typeof tag?.name === 'string' ? tag.name.trim() : '';
      if (!name || name.length > 240 || seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());
      tags.push({name, keyword: name});
    }
    return {...this.item(video), tags: tags.length ? [{namespace: 'tag', label: 'Tags', tags}] : [], chapters: null};
  },
  publicUrl(value, base = this.BASE) {
    // CDN hosts change, so only require a public HTTPS address; item identity is still validated against the site domain.
    try { const url = new URL(String(value).trim(), base); return Park.url.parse(url.href, base, [url.hostname]); } catch (_) { return null; }
  },
  mediaUrl(value) {
    const u = this.publicUrl(value);
    return u && /\.(?:mp4|m3u8)$/i.test(u.pathname) ? u.href : null;
  },
  async videos(id) {
    const v = await this.video(id), result = [];
    for (const s of [v.source, ...(Array.isArray(v.sources) ? v.sources : [])]) {
      const url = this.mediaUrl(s?.src);
      if (!url || result.some(s => s.url === url)) continue;
      const format = /\.m3u8$/i.test(new URL(url).pathname) ? 'hls' : 'mp4';
      result.push({url, quality: 0, label: 'Original quality', format,
        headers: {Referer: this.BASE + '/'}, preferred: result.length === 0});
    }
    if (!result.length) throw Park.error('UNSUPPORTED', 'No playable URL is available for this video');
    return result;
  },
});

// This plugin declares its own update subscription dimensions and keeps the existing browse entries.
Park.enableUpdateSubscriptions(Park.__pending, {"dimensions":[{"key":"search","label":"Search keyword","hint":"Enter a work, author or topic keyword"},{"key":"filter","label":"Tag or author filter","hint":"Add from the detail page tag menu"}]});

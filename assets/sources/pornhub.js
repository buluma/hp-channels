/* Extract playback URLs from page JSON and official MP4 metadata. */
Park.register({
  key: 'pornhub', name: 'Pornhub', version: '0.0.22', minAppVersion: '0.13.6', type: 'video', category: 'adult',
  color: '#FF9900', description: 'Adult videos with recommendations, search and multiple playback qualities',
  homepage: 'https://www.pornhub.com', domains: ['pornhub.com'], language: 'en',
  network: {mode: 'auto', origin: 'https://www.pornhub.com', vpnHint: true},
  imageHeaders: {Referer: 'https://www.pornhub.com/'},
  media: {mode: 'native', scope: 'session', origin: 'https://www.pornhub.com'},
  linkPatterns: ['pornhub\\.com/view_video\\.php\\?(?:[^#]*&)?viewkey=([a-z0-9]{5,64})(?:&|#|$)'],
  idPattern: '^[a-z0-9]{5,64}$', idExample: '6aa2dcb8c56d1',
  defaultFeed: 'recommend', feeds: [
    {key: 'recommend', label: 'Recommended'},
    {key: 'categories', label: 'Categories', options: [{key: 'category', label: 'Categories', type: 'select', default: '', dynamic: true, values: []}]},
  ], searchHint: 'Search titles or tags',
  settings: [{key: 'quality', type: 'select', label: 'Default quality', default: '1080', options: [
    {value: '1080', label: '1080P'}, {value: '720', label: '720P'}, {value: '480', label: '480P'}, {value: '240', label: '240P'}]}],
  BASE: 'https://www.pornhub.com',
  validId(id) {
    const value = String(id);
    if (!/^[a-z0-9]{5,64}$/.test(value)) throw Park.error('NOT_FOUND', 'Invalid video code');
    return value;
  },
  siteUrl(value) { return !!Park.url.site(this, value); },
  pageUrl(value, kind) {
    let u;
    try { u = new URL(value, this.BASE); } catch (_) { throw Park.error('CONFIG', 'Invalid video list URL'); }
    return u.href;
  },
  mediaUrl(value) { return Park.url.parse(value, this.BASE)?.href || ''; },
  async load(url, headers = {}) {
    // HP-262: without a language, the site puts an advertisement of 3 to 4 MB into most pages for a server.
    const r = await this.http.get(url, {headers: {'Accept-Language': 'en-US,en;q=0.9', ...headers}, timeout: 30000});
    if (r.status === 404) throw Park.error('NOT_FOUND', 'Video not found');
    if (!r.ok) throw Park.error('HTTP', 'Adult video request failed', {status: r.status, url: r.url || url});
    const finalUrl = Park.url.response(this, r, url);
    if (r.body.length > 12 * 1024 * 1024) throw Park.error('PARSE', 'The video page is too large');
    // HP-261: some pages hold a whole advertising video or picture of 3 to 4 MB, which takes seconds to parse. Nothing here reads it.
    const html = r.body.replace(/<script>window\.zone_\d+=[\s\S]*?<\/script>/g, '');
    return {html, url: finalUrl.href};
  },
  async getPage(url) {
    const page = await this.load(url);
    return {...page, doc: Park.html.parse(page.html)};
  },
  cards(doc, {requireCover = true} = {}) {
    const items = [], seen = new Set();
    for (const c of doc.querySelectorAll('li[data-video-vkey]')) {
      const a = c.querySelector('.title a[href]') || c.querySelector('a[href*="view_video.php"]'), img = c.querySelector('img');
      const m = a && /(?:\?|&)viewkey=([a-z0-9]{5,64})(?:&|$)/.exec(a.getAttribute('href') || '');
      const title = Park.html.text(a), cover = img && (img.getAttribute('data-image') || img.getAttribute('src'));
      const image = /^https:\/\//.test(cover || '') ? cover : undefined;
      // The site's own short WebM hover clip; the app plays it on card hover.
      const clip = img && img.getAttribute('data-mediabook') || '', previewVideo = /^https:\/\//.test(clip) ? clip : undefined;
      if (!m || !title || (requireCover && !image) || seen.has(m[1])) continue;
      seen.add(m[1]); items.push({id: m[1], title, cover: image, coverAspect: 16/9, duration: Park.html.text(c.querySelector('.duration')),
        views: Park.utils.parseCount(Park.html.text(c.querySelector('.views var, .videoViews'))), uploader: Park.html.text(c.querySelector('.usernameWrap a, .uploaderLink')), previewVideo});
    }
    return items;
  },
  async listing(url, req, kind) {
    const page = Math.max(1, Math.floor(Number(req.page) || 1));
    url = this.pageUrl(req.cursor || url, kind);
    if (!req.cursor && page > 1) { const u = new URL(url); u.searchParams.set('page', page); url = u.href; }
    const {doc, url: finalUrl} = await this.getPage(url);
    let cursor;
    for (const a of doc.querySelectorAll('.pagination a[href], .pagination3 a[href]')) {
      const u = new URL(a.getAttribute('href'), finalUrl);
      if (Number(u.searchParams.get('page')) === page + 1) { cursor = this.pageUrl(u.href, kind); break; }
    }
    return {items: this.cards(doc), page, hasNext: !!cursor, cursor};
  },
  async feed(key, req) {
    if (key === 'categories') {
      const category = String(req.options?.category || '');
      if (!category) return this.listing(this.BASE + '/recommended', req, 'feed');
      if (!/^\/categories\/[a-z0-9_-]+$/.test(category) && !/^\/video\?c=\d{1,6}$/.test(category)) throw Park.error('CONFIG', 'Invalid video category');
      return this.listing(this.BASE + category, req, 'search');
    }
    if (key !== 'recommend') throw Park.error('CONFIG', 'Unknown video list');
    return this.listing(this.BASE + '/recommended', req, 'feed');
  },
  async filterOptions(request) {
    if (request.scope !== 'feed' || request.feed !== 'categories' || request.filter !== 'category') return [];
    const {doc} = await this.getPage(this.BASE + '/categories');
    const options = [{value: '', label: 'All'}], seen = new Set();
    for (const link of doc.querySelectorAll('a[href]')) {
      const href = link.getAttribute('href') || '';
      if (!/^\/categories\/[a-z0-9_-]+$/.test(href) && !/^\/video\?c=\d{1,6}$/.test(href)) continue;
      const label = Park.html.text(link).replace(/\s+[\d,]+\s+Videos?\s*$/i, '').trim();
      if (!label || seen.has(href)) continue;
      seen.add(href);
      options.push({value: href, label});
      if (options.length > 500) throw Park.error('PARSE', 'Failed to parse category list');
    }
    if (options.length === 1) throw Park.error('PARSE', 'No video categories found');
    return options;
  },
  searchFilters: [{key: 'sort', label: 'Sort', default: '', values: [{value: '', label: 'Relevance'}, {value: 'mr', label: 'Latest'}, {value: 'mv', label: 'Most viewed'}, {value: 'tr', label: 'Score'}, {value: 'lg', label: 'Duration'}]},
    {key: 'period', label: 'Period', default: 'a', values: [{value: 'a', label: 'Any'}, {value: 't', label: 'Today'}, {value: 'w', label: 'This week'}, {value: 'm', label: 'This month'}, {value: 'y', label: 'This year'}]},
    {key: 'production', label: 'Type', default: '', values: [{value: '', label: 'Any'}, {value: 'professional', label: 'Professional'}, {value: 'homemade', label: 'Homemade'}]}],
  async search(req) {
    const keyword = String(req.keyword || '').trim();
    if (!keyword) return {items: [], page: 1, hasNext: false};
    const sort = String(req.filters?.sort || '');
    if (!["", "mr", "mv", "tr", "lg"].includes(sort)) throw Park.error('CONFIG', 'Invalid filter parameters');
    const period = String(req.filters?.period || 'a');
    if (!["a", "t", "w", "m", "y"].includes(period)) throw Park.error('CONFIG', 'Invalid filter parameters');
    const production = String(req.filters?.production || '');
    if (!["", "professional", "homemade"].includes(production)) throw Park.error('CONFIG', 'Invalid filter parameters');
    const params = new URLSearchParams({search: keyword});
    if (sort) params.set('o', sort);
    if (period !== 'a') params.set('t', period);
    if (production) params.set('p', production);
    return this.listing(this.BASE + '/video/search?' + params, req, 'search');
  },
  async comments(value, req = {}) {
    const work = this.validId(value), page = Math.max(1, Math.floor(Number(req.page) || 1));
    if (req.parentId) throw Park.error('UNSUPPORTED', 'This comment operation is unavailable');
    const sort = req.sort || 'default';
    if (!['default', 'newest', 'popular'].includes(sort)) throw Park.error('CONFIG', 'Invalid comment parameters');
    const sorts = [{value: 'newest', label: 'Latest'}, {value: 'popular', label: 'Popular'}];
    if (page > 1) return {items: [], page, hasNext: false, sorts};
    const url = this.BASE + '/view_video.php?viewkey=' + work, detail = await this.getPage(url);
    // Desktop details already embed comments; the standalone API may return the same detail page, so the sort order cannot be confirmed.
    const desktop = detail.doc.querySelector('#cmtContent');
    let area = desktop;
    if (desktop) {
      if (sort !== 'default') throw Park.error('UNSUPPORTED', 'This comment operation is unavailable');
      // Only when the desktop page title explicitly shows zero and the container is empty can we confirm there are no comments.
      if (!desktop.firstElementChild && !Park.html.text(desktop) &&
          Park.html.text(detail.doc.querySelector('.cmtHeader h2 > span')) === '(0)') {
        return {items: [], page, hasNext: false, sorts: []};
      }
    } else {
      const internal = /\/comment\/show\?id=(\d+)/.exec(detail.html)?.[1];
      if (!internal) throw Park.error('PARSE', 'Invalid comment data');
      const response = this.http.ensureOk(await this.http.get(this.BASE + '/comment/show', {params: {id: internal, popular: sort === 'popular' ? 1 : 0, what: 'video', page: 1}, headers: {Referer: url}}));
      area = Park.html.parse(response.body).querySelector('#commentsWrapper');
    }
    if (!area) throw Park.error('PARSE', 'Invalid comment data');
    const items = [], seen = new Set();
    for (const row of area.querySelectorAll(desktop ? '.commentBlock > .topCommentBlock' : '.commentBlock[data-id]')) {
      const id = desktop ? /(?:^|\s)commentTag([a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})(?:\s|$)/i.exec(row.parentElement.className)?.[1] : row.getAttribute('data-id');
      if (!id || seen.has(id) || row.closest('#commentClone,.commentClone,[hidden]')) continue;
      const content = row.querySelector('.commentMessage'), body = Park.comments.html(content?.innerHTML || '', url);
      if (!body.length) continue;
      const author = row.querySelector('.usernameLink'), parentId = row.getAttribute('data-parent-id'); seen.add(id);
      items.push({id, parentId: parentId || undefined, author: {name: Park.html.text(author), url: Park.comments.url(author?.getAttribute('href'), url),
        avatar: Park.comments.url(row.querySelector('.userLink img')?.getAttribute('src'), url)}, body,
        date: Park.html.text(row.querySelector('.date')), likes: Number(Park.html.text(row.querySelector('[class*="thumbsUpVote"]'))) || 0});
    }
    if (!items.length) throw Park.error('PARSE', 'Invalid comment data');
    return {items, page, hasNext: false, sorts: desktop ? [] : sorts};
  },
  resolveContentLink(value) {
    const url = Park.url.site(this, value);
    if (!url) return null;
    if (/^\/(?:channels|model|pornstar|users)\/[a-z0-9_-]+(?:\/videos)?\/?$/i.test(url.pathname) && !url.search && !url.hash) {
      return {type: 'search', url: this.creatorVideos(url.href).href, authorPlaylist: true};
    }
    return null;
  },
  async searchLink(value, req = {}) {
    const author = this.creatorVideos(value);
    const page = Math.max(1, Math.floor(Number(req.page) || 1));
    const url = req.cursor ? Park.url.site(this, req.cursor) : new URL(author);
    if (!url || url.pathname.toLowerCase() !== author.pathname.toLowerCase()) {
      throw Park.error('CONFIG', 'Invalid video list URL');
    }
    if (!req.cursor && page > 1) url.searchParams.set('page', page);
    const {doc, url: finalUrl} = await this.getPage(url.href);
    if (new URL(finalUrl).pathname.toLowerCase().replace(/\/$/, '') !== author.pathname.toLowerCase()) {
      throw Park.error('PARSE', 'Invalid video list URL');
    }
    const grid = doc.querySelector('#showAllChanelVideos') || doc.querySelector('#mostRecentVideosSection') ||
      doc.querySelector('#videoLists') || doc.querySelector('.videosListing .pageWrapper ul.videoList') ||
      doc.querySelector('#videosSection') ||
      doc.querySelector('ul.videos.videosGridWrapper');
    if (!grid) throw Park.error('PARSE', 'Invalid media data');
    const items = this.cards(grid, {requireCover: false});
    const links = doc.querySelectorAll('link[rel="next"][href], .page_next a[href], a[rel="next"][href], .pagination a[href], .pagination3 a[href], nav[class*="pagination"] a[href]');
    let cursor, laterPage = false;
    for (const a of links) {
      const next = Park.url.site(this, a.getAttribute('href'), finalUrl);
      if (!next || next.pathname.toLowerCase().replace(/\/$/, '') !== author.pathname.toLowerCase()) continue;
      const number = Number(next.searchParams.get('page') || a.getAttribute('data-page'));
      if (number > page) laterPage = true;
      if (number === page + 1) { cursor = next.href; break; }
    }
    if (!cursor && laterPage) {
      const next = new URL(finalUrl);
      next.searchParams.set('page', page + 1);
      cursor = next.href;
    }
    return {items, page, hasNext: !!cursor, cursor};
  },
  creatorVideos(value) {
    const url = Park.url.site(this, value);
    const match = url && /^(\/(?:channels|model|pornstar|users)\/[a-z0-9_-]+)(?:\/videos)?\/?$/i.exec(url.pathname);
    if (!match) throw Park.error('CONFIG', 'Invalid video list URL');
    return new URL(match[1] + '/videos', url.origin);
  },
  async detail(id) {
    id = this.validId(id);
    const {doc, url} = await this.getPage(this.BASE + '/view_video.php?viewkey=' + id);
    const title = Park.html.text(doc.querySelector('h1.title')) || doc.querySelector('meta[property="og:title"]')?.getAttribute('content');
    const cover = doc.querySelector('meta[property="og:image"]')?.getAttribute('content');
    if (!title || !cover) throw Park.error('PARSE', 'Could not parse adult video details');
    const tags = [], seen = new Set();
    for (const a of doc.querySelectorAll('.video-detailed-info a[href*="/video/search"], .abovePlayerButtons a[href*="/video/search"]')) {
      const u = new URL(a.getAttribute('href'), this.BASE), keyword = u.searchParams.get('search'), name = Park.html.text(a);
      if (this.siteUrl(u) && keyword && name && !seen.has(keyword)) { seen.add(keyword); tags.push({name, keyword}); }
    }
    const author = doc.querySelector('.userInfoContainer .usernameWrapper a[href], .userRow .usernameWrap a[href], .video-info-row .usernameWrap a[href]');
    const authorUrl = author && Park.url.site(this, author.getAttribute('href'));
    return {id, title, cover, coverAspect: 16/9, url, description: Park.html.text(doc.querySelector('.videoDescription')),
      authors: [Park.html.text(author)].filter(Boolean),
      ...(authorUrl && /^\/(?:channels|model|pornstar|users)\/[a-z0-9_-]+\/?$/i.test(authorUrl.pathname) ? {authorSearch: {url: authorUrl.href}} : {}),
      tags: tags.length ? [{namespace: 'tag', label: 'Tags', tags}] : [], related: this.cards(doc).filter(i => i.id !== id)};
  },
  playerData(html) {
    const m = /\bvar\s+flashvars_\d+\s*=\s*/.exec(html);
    if (!m) throw Park.error('UNSUPPORTED', 'No MP4 quality is available for this video');
    const start = m.index + m[0].length;
    let depth = 0, quoted = false, escape = false;
    for (let end = start; end < html.length; end++) {
      const c = html[end];
      if (quoted) { if (escape) escape = false; else if (c === '\\') escape = true; else if (c === '"') quoted = false; }
      else if (c === '"') quoted = true;
      else if (c === '{') depth++;
      else if (c === '}' && --depth === 0) {
        try { return JSON.parse(html.slice(start, end + 1)); } catch (_) { break; }
      }
    }
    throw Park.error('PARSE', 'Could not parse adult video playback data');
  },
  async videos(id) {
    const path = '/view_video.php?viewkey=' + this.validId(id), {html, url: referer} = await this.load(this.BASE + path);
    const data = this.playerData(html), entries = Array.isArray(data.mediaDefinitions) ? data.mediaDefinitions : [];
    const endpoint = entries.find(i => i && i.format === 'mp4' && typeof i.videoUrl === 'string');
    let u;
    try { u = new URL(endpoint?.videoUrl); } catch (_) { throw Park.error('UNSUPPORTED', 'No MP4 quality is available for this video'); }
    if (!this.siteUrl(u) || u.pathname !== '/video/get_media') throw Park.error('UNSUPPORTED', 'No MP4 quality is available for this video');
    const {html: payload} = await this.load(u.href, {Referer: referer});
    let qualities;
    try { qualities = JSON.parse(payload); } catch (_) { throw Park.error('PARSE', 'Could not parse adult video playback data'); }
    const videos = [], seen = new Set();
    for (const e of Array.isArray(qualities) ? qualities : []) {
      if (!e || typeof e !== 'object') continue;
      const url = this.mediaUrl(e.videoUrl), quality = Number(e.quality);
      if (!url || !Number.isInteger(quality) || quality < 144 || quality > 4320 || seen.has(quality)) continue;
      seen.add(quality); videos.push({quality, label: quality + 'P', url, headers: {Referer: referer}});
    }
    videos.sort((a, b) => b.quality - a.quality);
    if (!videos.length) throw Park.error('UNSUPPORTED', 'No MP4 quality is available for this video');
    (videos.find(v => v.quality <= (Number(this.config.quality) || 1080)) || videos[0]).preferred = true;
    return videos;
  },
});

// This plugin declares its own update subscription dimensions and keeps the existing browse entries.
Park.enableUpdateSubscriptions(Park.__pending, {"dimensions":[{"key":"search","label":"Search keyword","hint":"Enter a work, author or topic keyword"},{"key":"filter","label":"Tag or author filter","hint":"Add from the detail page tag menu"}]});

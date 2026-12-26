/* Extract same-site MP4 metadata from static JSON; the player script is not executed. */
Park.register({
  key: 'thumbzilla', name: 'Thumbzilla', version: '0.0.16', minAppVersion: '0.13.6', type: 'video', category: 'adult', color: '#FF9900',
  description: 'Adult videos with popular lists, search and multi-quality MP4 playback', homepage: 'https://www.thumbzilla.com',
  domains: ['thumbzilla.com'], language: 'en',
  network: {mode: 'auto', origin: 'https://www.thumbzilla.com', vpnHint: true}, imageHeaders: {Referer: 'https://www.thumbzilla.com/'},
  media: {mode: 'native', scope: 'session', origin: 'https://www.thumbzilla.com'},
  linkPatterns: ['thumbzilla\\.com/watch/(\\d+)/'], idPattern: '^\\d{1,15}$',
  rankings: [{key: 'popular', label: 'Popular', category: 'adult', metric: 'Most viewed', feed: 'popular'}],
  defaultFeed: 'popular', feeds: [
    {key: 'popular', label: 'Popular'},
    {key: 'categories', label: 'Categories', options: [{key: 'category', label: 'Categories', type: 'select', default: '', dynamic: true, values: []}]},
  ], searchHint: 'Search titles or tags',
  BASE: 'https://www.thumbzilla.com',
  validId(id) {
    if (!/^\d{1,15}$/.test(String(id))) throw Park.error('NOT_FOUND', 'Invalid video code');
    return String(id);
  },
  siteUrl(value) { return Park.url.site(this, value); },
  pageUrl(value, kind) {
    const u = this.siteUrl(value), path = kind === 'feed' ? '/most_viewed/' : '/search/';
    if (!u || (kind === 'search' && !/^\/search\/(?:views\/|rating\/|date\/|duration\/)?$/.test(u.pathname) && !/^\/category\/[a-z0-9_-]+\/$/i.test(u.pathname)) ||
        (kind === 'feed' && u.pathname !== path) ||
        (u.searchParams.has('page') && !/^[1-9]\d{0,5}$/.test(u.searchParams.get('page')))) throw Park.error('CONFIG', 'Invalid video list URL');
    return u.href;
  },
  async getPage(url) {
    const r = await this.http.get(url, {timeout: 30000});
    if (r.status === 404) throw Park.error('NOT_FOUND', 'Video not found');
    if (!r.ok) throw Park.error('HTTP', 'Adult video request failed');
    const finalUrl = Park.url.response(this, r, url);
    if (r.body.length > 4 * 1024 * 1024) throw Park.error('PARSE', 'The video page is too large');
    const doc = Park.html.parse(r.body);
    if (finalUrl.pathname === '/' && new URL(url).pathname !== '/') {
      const notice = Park.html.text(doc.querySelector('body'));
      if (/disable access to our website/i.test(notice) && /verify your age|age verification/i.test(notice)) {
        throw Park.error('BLOCKED', 'Access restricted');
      }
    }
    return {html: r.body, doc, url: finalUrl.href};
  },
  // Image and video CDNs change hosts, so only require a public HTTPS address; playback is authorized per session.
  coverUrl(value) { return ((value, base) => { try { const u = new URL(String(value).trim(), base); return Park.url.parse(u.href, base, [u.hostname]); } catch (_) { return null; } })(value, this.BASE)?.href || ''; },
  cards(doc) {
    const items = [], seen = new Set();
    for (const card of doc.querySelectorAll('article.video-box')) {
      const a = card.querySelector('a[data-testid="plw_video_thumbnail_link"]'), img = a?.querySelector('img');
      const u = a && this.siteUrl(a.getAttribute('href')), match = u && /^\/watch\/(\d{1,15})\/$/.exec(u.pathname);
      const title = Park.html.text(card.querySelector('a.video-title-text')) || card.getAttribute('aria-label');
      const cover = img?.getAttribute('data-src') || img?.getAttribute('src');
      // The site's own short hover clip, a signed MP4 address: phones get it as data-webm, desktop browsers as data-mediabook.
      const clip = img?.getAttribute('data-mediabook') || img?.getAttribute('data-webm') || '';
      if (!match || !title || seen.has(match[1])) continue;
      seen.add(match[1]);
      items.push({id: match[1], title, cover: this.coverUrl(cover), coverAspect: 16/9,
        duration: Park.html.text(card.querySelector('.video-duration')),
        uploader: Park.html.text(card.querySelector('.author-title-text')),
        previewVideo: /^https:\/\/[^?#]+\.(?:mp4|webm)\/?(?:[?#]|$)/i.test(clip) ? clip : undefined});
    }
    return items;
  },
  async listing(url, req, kind) {
    const page = Math.max(1, Math.floor(Number(req.page) || 1));
    if (page > 1 && !req.cursor) throw Park.error('CONFIG', 'Load video list pages in order');
    const {doc, url: finalUrl} = await this.getPage(this.pageUrl(req.cursor || url, kind));
    let cursor;
    for (const a of doc.querySelectorAll('a[href]')) {
      if (Park.html.text(a) !== String(page + 1)) continue;
      try {
        const next = this.pageUrl(new URL(a.getAttribute('href'), finalUrl).href, kind);
        if (Number(new URL(next).searchParams.get('page')) === page + 1) { cursor = next; break; }
      } catch (_) {}
    }
    return {items: this.cards(doc), page, hasNext: !!cursor, cursor};
  },
  async feed(key, req) {
    if (key === 'categories') {
      const category = String(req.options?.category || '');
      if (!category) return this.listing(this.BASE + '/most_viewed/', req, 'feed');
      if (!/^\/[a-z0-9_-]+$/.test(category)) throw Park.error('CONFIG', 'Invalid video category');
      return this.listing(this.BASE + '/category' + category + '/', req, 'search');
    }
    if (key !== 'popular') throw Park.error('CONFIG', 'Unknown video list');
    return this.listing(this.BASE + '/most_viewed/', req, 'feed');
  },
  async filterOptions(request) {
    if (request.scope !== 'feed' || request.feed !== 'categories' || request.filter !== 'category') return [];
    const {doc} = await this.getPage(this.BASE + '/categories/');
    const options = [{value: '', label: 'All'}], seen = new Set();
    for (const link of doc.querySelectorAll('a[href^="/category/"]')) {
      const href = link.getAttribute('href'), match = /^\/category\/([a-z0-9_-]+)\/$/i.exec(href || '');
      const label = Park.html.text(link);
      if (!match || !label || seen.has(match[1].toLowerCase())) continue;
      seen.add(match[1].toLowerCase()); options.push({value: '/' + match[1], label});
      if (options.length > 500) throw Park.error('PARSE', 'Failed to parse category list');
    }
    if (options.length === 1) throw Park.error('PARSE', 'No video categories found');
    return options;
  },
  searchFilters: [{key: 'sort', label: 'Sort', default: '', values: [{value: '', label: 'Relevance'}, {value: 'views', label: 'Most viewed'}, {value: 'rating', label: 'Score'}, {value: 'date', label: 'Latest'}, {value: 'duration', label: 'Duration'}]}],
  async search(req) {
    const keyword = String(req.keyword || '').trim();
    if (!keyword) return {items: [], page: 1, hasNext: false};
    const sort = String(req.filters?.sort || '');
    if (!["", "views", "rating", "date", "duration"].includes(sort)) throw Park.error('CONFIG', 'Invalid filter parameters');
    return this.listing(this.BASE + '/search/' + (sort ? sort + '/' : '') + '?query=' + encodeURIComponent(keyword), req, 'search');
  },
  async detail(id) {
    id = this.validId(id);
    const {doc, url} = await this.getPage(this.BASE + '/watch/' + id + '/');
    const title = doc.querySelector('meta[property="og:title"]')?.getAttribute('content');
    const cover = doc.querySelector('meta[property="og:image"]')?.getAttribute('content');
    if (!title) throw Park.error('PARSE', 'Could not parse adult video details');
    return {id, title, cover: this.coverUrl(cover), coverAspect: 16/9, url, tags: [], authors: [],
      related: this.cards(doc).filter(item => item.id !== id)};
  },
  mediaUrl(value) { return this.coverUrl(value); },
  async videos(id) {
    const {html, url: referer} = await this.getPage(this.BASE + '/watch/' + this.validId(id) + '/');
    let endpoint;
    for (const match of html.matchAll(/mediaDefinitions?"?\s*:\s*(\[.*?\])/g)) {
      let entries;
      try { entries = JSON.parse(match[1]); } catch (_) { continue; }
      for (const entry of entries) {
        const u = entry.format === 'mp4' && this.siteUrl(entry.videoUrl);
        if (u && u.pathname === '/media/mp4/' && u.searchParams.has('s')) { endpoint = u.href; break; }
      }
      if (endpoint) break;
    }
    if (!endpoint) throw Park.error('UNSUPPORTED', 'No MP4 quality is available for this video');
    const r = await this.http.get(endpoint, {headers: {Referer: referer}, timeout: 30000});
    if (!r.ok) throw Park.error('HTTP', 'Adult video request failed');
    if (!this.siteUrl(r.url || endpoint) || r.body.length > 128 * 1024) throw Park.error('PARSE', 'Could not parse adult video details');
    let entries;
    try { entries = JSON.parse(r.body); } catch (_) { throw Park.error('PARSE', 'Could not parse adult video details'); }
    if (!Array.isArray(entries)) throw Park.error('PARSE', 'Could not parse adult video details');
    const videos = [], seen = new Set();
    for (const entry of entries) {
      const url = entry.format === 'mp4' && this.mediaUrl(entry.videoUrl), quality = Number(entry.quality);
      if (!url || !Number.isInteger(quality) || quality < 1 || quality > 4320 || seen.has(quality)) continue;
      seen.add(quality); videos.push({quality, label: quality + 'P', url, format: 'mp4', headers: {Referer: referer}});
    }
    videos.sort((a, b) => b.quality - a.quality);
    if (!videos.length) throw Park.error('UNSUPPORTED', 'No MP4 quality is available for this video');
    videos[0].preferred = true;
    return videos;
  },
});

// This plugin declares its own update subscription dimensions and keeps the existing browse entries.
Park.enableUpdateSubscriptions(Park.__pending, {"dimensions":[{"key":"search","label":"Search keyword","hint":"Enter a work, author or topic keyword"},{"key":"filter","label":"Tag or author filter","hint":"Add from the detail page tag menu"}]});

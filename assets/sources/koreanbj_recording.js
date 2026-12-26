Park.register({
  key: 'koreanbj_recording', name: 'KoreanBJ.club Recordings', version: '0.0.12', minAppVersion: '0.13.6', type: 'video', category: 'recording',
  color: '#8d2738', description: 'Korean creator recordings with popular feeds, pagination, search and native playback', language: 'ko',
  homepage: 'https://ww1.koreanbj.club/', domains: ['koreanbj.club'],
  network: {mode: 'auto', vpnHint: true},
  media: {mode: 'native', scope: 'session', origin: 'https://ww1.koreanbj.club',
    referrerDomains: ['io12379storege.xyz']},
  imageHeaders: {Referer: 'https://ww1.koreanbj.club/'},
  idPattern: '^[A-Za-z0-9%._~-]{1,220}$',
  linkPatterns: ['koreanbj\\.club/video/([^/?#]+)'],
  defaultFeed: 'popular', feeds: [
    {key: 'popular', label: 'Popular'},
    {key: 'latest', label: 'Latest'},
  ],
  BASE: 'https://ww1.koreanbj.club',
  validId(value) {
    const id = String(value || '');
    if (!/^[A-Za-z0-9%._~-]{1,220}$/.test(id)) throw Park.error('NOT_FOUND', 'Recording not found');
    return id;
  },
  safeSiteUrl(value) {
    try {
      const url = new URL(value, this.BASE + '/');
      if (url.protocol !== 'https:' || url.username || url.password || url.port ||
          !/(^|\.)koreanbj\.club$/i.test(url.hostname)) return null;
      return url;
    } catch (_) { return null; }
  },
  async text(path) {
    const response = await this.http.get(this.BASE + path, {timeout: 20000, document: true});
    if (!response.ok) throw Park.error('HTTP', 'Recording request failed', {status: response.status});
    if (!response.body || response.body.length > 4 * 1024 * 1024) throw Park.error('PARSE', 'Invalid recording data');
    return response.body;
  },
  document(html) { return Park.html.parse(html); },
  card(article) {
    const anchor = article?.querySelector('a[href*="/video/"]');
    const image = article?.querySelector('.post-thumbnail img');
    if (!anchor || !image) return null;
    const url = this.safeSiteUrl(anchor.getAttribute('href'));
    const cover = this.safeSiteUrl(image.getAttribute('data-src') || image.getAttribute('data-original') || image.getAttribute('src'));
    const match = url?.pathname.match(/^\/video\/([^/]+)\/?$/);
    const title = String(anchor.getAttribute('title') || article.querySelector('.entry-header')?.textContent || '').trim();
    if (!url || !cover || !match || !title || /placeholder\.png$/i.test(cover.pathname)) return null;
    const duration = String(article.querySelector('.duration')?.textContent || '').trim();
    const viewsText = String(article.querySelector('.views')?.textContent || '').replace(/[^\d]/g, '');
    const views = viewsText ? Number(viewsText) : undefined;
    return {
      id: match[1], title, cover: cover.href, coverAspect: 16 / 9,
      url: url.href, mediaKind: 'video',
      ...(duration ? {duration} : {}), ...(Number.isFinite(views) ? {views} : {}),
    };
  },
  pagePath(path, page) {
    if (page <= 1) return path;
    const url = new URL(path, this.BASE + '/');
    url.pathname = url.pathname.replace(/\/$/, '') + '/page/' + page + '/';
    return url.pathname + url.search;
  },
  async list(path, page) {
    const doc = this.document(await this.text(this.pagePath(path, page)));
    const items = [...doc.querySelectorAll('article.loop-video')].map(article => this.card(article)).filter(Boolean);
    const sitePage = doc.querySelector('#searchform, .videos-list, article.loop-video') &&
      /korean\s*bj/i.test(String(doc.querySelector('title')?.textContent || ''));
    if (!sitePage || (!items.length && page === 1)) throw Park.error('PARSE', 'Invalid recording data');
    const hasNext = !!doc.querySelector('link[rel="next"], .pagination a.next, a.next.page-numbers');
    return {items, page, hasNext: hasNext && items.length > 0};
  },
  async feed(key, req = {}) {
    if (!this.feeds.some(feed => feed.key === key)) throw Park.error('CONFIG', 'Invalid recording data');
    const page = Math.max(1, Math.floor(Number(req.page) || 1));
    const path = key === 'popular' ? '/?filter=most-viewed' : '/?filter=latest';
    return this.list(path, page);
  },
  searchFilters: [{key: 'sort', label: 'Sort', default: 'latest', values: [{value: 'latest', label: 'Latest'}, {value: 'most-viewed', label: 'Most viewed'}, {value: 'longest', label: 'Duration'}]}],
  async search(req = {}) {
    const keyword = String(req.keyword || '').trim().slice(0, 80);
    if (!keyword) return {items: [], page: 1, hasNext: false};
    const page = Math.max(1, Math.floor(Number(req.page) || 1));
    const sort = String(req.filters?.sort || 'latest');
    if (!["latest", "most-viewed", "longest"].includes(sort)) throw Park.error('CONFIG', 'Invalid filter parameters');
    const params = new URLSearchParams({s: keyword, filter: sort});
    if (page > 1) params.set('paged', String(page));
    return this.list('/?' + params.toString(), page);
  },
  async comments(value, req = {}) {
    const id = this.validId(value), page = Math.max(1, Math.floor(Number(req.page) || 1));
    if (req.sort && req.sort !== 'default') throw Park.error('UNSUPPORTED', 'This comment operation is unavailable');
    if (page > 1) return {items: [], page, hasNext: false};
    const url = this.BASE + '/video/' + id + '/', doc = this.document(await this.text('/video/' + id + '/'));
    const area = doc.querySelector('#comments');
    if (!area) throw Park.error('PARSE', 'Invalid comment data');
    const items = [], map = new Map();
    for (const row of area.querySelectorAll('li.comment[id]')) {
      // Take only the current article; do not read li.textContent, which includes children.
      const id = /^comment-(\d+)$/.exec(row.id)?.[1], article = [...row.children].find(n => n.tagName === 'ARTICLE');
      const body = Park.comments.html(article?.querySelector('.comment-content')?.innerHTML || '', url);
      if (!id || !body.length || map.has(id)) continue;
      const author = article.querySelector('.fn'), parentId = row.parentElement?.closest('li.comment[id]')?.id.replace(/^comment-/, '');
      const item = {id, parentId, author: {name: Park.html.text(author), url: Park.comments.url(author?.querySelector('a')?.getAttribute('href'), url),
        avatar: Park.comments.url(article.querySelector('.avatar')?.getAttribute('src'), url)}, body, date: article.querySelector('time')?.getAttribute('datetime'), replies: []};
      map.set(id, item);
    }
    for (const item of map.values()) { const parent = map.get(item.parentId); if (parent) parent.replies.push(item); else items.push(item); }
    for (const item of map.values()) {item.replyCount = item.replies.length; item.repliesAvailable = item.replies.length > 0;}
    if (!items.length) throw Park.error('PARSE', 'Invalid comment data');
    return {items: req.parentId ? map.get(String(req.parentId))?.replies || [] : items, page, hasNext: false};
  },
  async detail(value, preview) {
    const id = this.validId(value);
    const url = this.BASE + '/video/' + id + '/';
    const doc = this.document(await this.text('/video/' + id + '/'));
    const title = String(doc.querySelector('h1')?.textContent || preview?.title || '').trim();
    let cover = this.safeSiteUrl(doc.querySelector('meta[property="og:image"]')?.getAttribute('content') || preview?.cover);
    if (!title || !cover) throw Park.error('NOT_FOUND', 'Recording not found');
    const duration = String(doc.querySelector('[itemprop="duration"]')?.getAttribute('content') || preview?.duration || '').trim();
    const tags = [...doc.querySelectorAll('.tags-list a')]
      .map(node => String(node.textContent || '').trim()).filter(Boolean)
      .map(name => ({name, keyword: name}));
    return {
      id, title, url, cover: cover.href, coverAspect: 16 / 9, mediaKind: 'video', chapters: null,
      ...(duration ? {duration} : {}),
      ...(tags.length ? {tags: [{namespace: 'tag', label: 'Tags', tags}]} : {}),
    };
  },
  async webVideo(value) {
    const id = this.validId(value);
    const url = new URL('/video/' + id + '/', this.BASE);
    if (url.pathname !== '/video/' + id + '/') throw Park.error('NOT_FOUND', 'Recording not found');
    return {url: url.href, frameDomains: ['io12379storege.xyz']};
  },
  async videos(value) {
    const id = this.validId(value);
    const detailUrl = this.BASE + '/video/' + id + '/';
    const detail = this.document(await this.text('/video/' + id + '/'));
    // Some recordings embed an MP4 player directly.
    for (const source of detail.querySelectorAll('video#player source[src]')) {
      let media;
      try { media = new URL(source.getAttribute('src')); } catch (_) { continue; }
      if (media.protocol === 'https:' && !media.username && !media.password && !media.port && !media.hash &&
          Park.url.parse(media.href, detailUrl, [media.hostname]) && /^\/videos\/[0-9]+\.mp4$/i.test(media.pathname)) {
        return [{url: media.href, format: 'mp4', label: 'Original quality', preferred: true, headers: {Referer: detailUrl}}];
      }
    }
    let embed;
    // The player iframe may be inserted by script only after a click; in that case the URL appears only in the structured data.
    const embeds = [
      ...[...detail.querySelectorAll('iframe[src]')].map(node => node.getAttribute('src')),
      ...[...detail.querySelectorAll('meta[itemprop="contentURL"]')].map(node => node.getAttribute('content')),
    ];
    for (const value of embeds) {
      let candidate;
      try { candidate = new URL(value, this.BASE + '/'); } catch (_) { continue; }
      if (candidate.protocol === 'https:' && !candidate.username && !candidate.password && !candidate.port && !candidate.hash &&
          ((candidate.hostname === 'ww1.koreanbj.club' && candidate.pathname === '/embed/player-6w.php' && candidate.searchParams.has('token')) ||
            (candidate.pathname === '/embed/kbj.php' && candidate.searchParams.has('url') && Park.url.parse(candidate.href, detailUrl, [candidate.hostname])))) {
        embed = candidate;
        break;
      }
    }
    if (!embed) {
      for (const script of detail.querySelectorAll('script:not([src])')) {
        // Only read the URL declared by the site's click handler; do not execute page scripts.
        const match = String(script.textContent || '').match(/\.setAttribute\(\s*['"]src['"]\s*,\s*['"](https:\/\/io12379storege\.xyz\/e\/[a-z0-9]+\/)['"]\s*\)/);
        if (match) { embed = new URL(match[1]); break; }
      }
    }
    if (!embed) {
      throw Park.error('UNSUPPORTED', 'No playable recording is available');
    }
    const response = await this.http.get(embed.href, {timeout: 20000, headers: {
      'User-Agent': 'Mozilla/5.0', Referer: detailUrl,
    }});
    if (!response.ok || !response.body || response.body.length > 1024 * 1024) {
      throw Park.error('HTTP', 'Recording request failed', {status: response.status});
    }
    const player = this.document(response.body);
    if (embed.hostname === 'io12379storege.xyz') {
      let config;
      try {
        const envelope = JSON.parse(player.querySelector('script[type="application/json"]')?.textContent || '');
        if (!Array.isArray(envelope) || envelope.length !== 1 || typeof envelope[0] !== 'string' || envelope[0].length > 128 * 1024) throw new Error();
        const encoded = envelope[0].replace(/[a-zA-Z]/g, char =>
          String.fromCharCode(char.charCodeAt(0) + (char.toLowerCase() <= 'm' ? 13 : -13)))
          .replace(/@\$|\^\^|~@|%\?|\*~|!!|#&/g, '');
        const shifted = Array.from(atob(encoded), char =>
          String.fromCharCode(char.charCodeAt(0) - 3)).reverse().join('');
        config = JSON.parse(atob(shifted));
      } catch (_) { throw Park.error('PARSE', 'Invalid recording data'); }
      let media;
      try { media = new URL(config.source); } catch (_) { throw Park.error('PARSE', 'Invalid recording data'); }
      if (media.protocol !== 'https:' || media.username || media.password || media.port || media.hash ||
          !Park.url.parse(media.href, embed.href, [media.hostname]) || !/\.m3u8$/i.test(media.pathname)) {
        throw Park.error('UNSUPPORTED', 'No playable recording is available');
      }
      return [{url: media.href, format: 'hls', label: 'Original quality', preferred: true,
        headers: {Referer: embed.href}}];
    }
    const scripts = [...player.querySelectorAll('script:not([src])')]
      .map(node => String(node.textContent || ''))
      .filter(script => /jwplayer\s*\(\s*["']player["']\s*\)\s*\.\s*setup\s*\(/.test(script)).join('\n');
    const fileMatch = scripts.match(/\bfile\s*:\s*["']((?:https?:\\?\/\\?\/)[^"']+)["']/i);
    if (!fileMatch) throw Park.error('UNSUPPORTED', 'No playable recording is available');
    const mediaText = fileMatch[1].replace(/\\\//g, '/');
    let media;
    try { media = new URL(mediaText); } catch (_) { throw Park.error('PARSE', 'Invalid recording data'); }
    if (media.protocol !== 'https:' || media.username || media.password || media.port || media.hash) {
      throw Park.error('UNSUPPORTED', 'No playable recording is available');
    }
    // Direct-link and manifest CDNs change hosts, so authorize per session and identify them by path only.
    if (/^\/self\/data\/[A-Za-z0-9_-]+\.mp4$/i.test(media.pathname)) {
      return [{url: media.href, format: 'mp4', label: 'Original quality', preferred: true,
        headers: {Referer: detailUrl}}];
    }
    if (!/\.(?:m3u8|txt)$/i.test(media.pathname)) {
      throw Park.error('UNSUPPORTED', 'No playable recording is available');
    }
    // CDN hosts rotate; the manifest and TS segments with disguised extensions are authorized for this session only, without widening the site's cookie permissions.
    return [{url: media.href, format: 'hls', label: 'Original quality', preferred: true,
      headers: {Referer: detailUrl}}];
  },
});

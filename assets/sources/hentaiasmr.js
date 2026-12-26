(() => {
  const BASE = 'https://hentaiasmr.moe';
  const CATEGORIES = {
    all: '', subtitled: 'category/' + encodeURIComponent('中文字幕'),
    chinese: 'category/chinese', english: 'category/english',
    otome: 'category/otome', erovoice: 'category/erovoice',
  };
  const options = [
    {key: 'category', label: 'Categories', default: 'all', values: [
      {value: 'subtitled', label: 'Chinese subtitles'}, {value: 'chinese', label: 'Chinese dubbing'},
      {value: 'english', label: 'English'}, {value: 'otome', label: 'Otome'},
      {value: 'erovoice', label: 'ASMR & Voice'}, {value: 'all', label: 'All'},
    ]},
    {key: 'sort', label: 'Sort', default: 'latest', values: [
      {value: 'latest', label: 'Latest'}, {value: 'popular', label: 'Popular'},
      {value: 'most-viewed', label: 'Views'}, {value: 'longest', label: 'Longest'},
      {value: 'random', label: 'Random'},
    ]},
    {key: 'tag', label: 'Tags', type: 'text', default: ''},
  ];

  Park.register({
    key: 'hentaiasmr', name: 'Hentai ASMR', version: '0.0.7', minAppVersion: '0.13.6',
    type: 'voice', category: 'asmr', color: '#765A80',
    description: 'Chinese voice works and translated doujin audio with multi-track subtitles',
    homepage: BASE, domains: ['hentaiasmr.moe'], network: {mode: 'auto', vpnHint: true},
    media: {mode: 'native', scope: 'session', origin: BASE},
    imageHeaders: {Referer: BASE + '/'},
    defaultFeed: 'browse', feeds: [{key: 'browse', label: 'Browse', options}],
    searchFilters: options.map(option => option.key === 'category' ? {...option, default: 'all'} : option),
    linkPatterns: ['hentaiasmr\\.moe/([^/?#]{1,600})\\.html'],
    idPattern: '^[Rr][Jj][0-9]{5,12}$', idExample: 'RJ01319555',

    validId(value) {
      const id = String(value || '');
      if (!/^(?:[a-z0-9._~-]|%[0-9a-f]{2}){1,600}$/i.test(id)) throw Park.error('NOT_FOUND', "This content doesn't exist or was removed");
      let decoded;
      try { decoded = decodeURIComponent(id); } catch (_) { throw Park.error('NOT_FOUND', "This content doesn't exist or was removed"); }
      if (!decoded || decoded === '.' || decoded === '..' || /[\x00-\x1f\x7f/\\?#]/.test(decoded)) throw Park.error('NOT_FOUND', "This content doesn't exist or was removed");
      return /^rj[0-9]+$/i.test(id) ? id.toLowerCase() : id;
    },
    safeMedia(raw, extensions) {
      let url;
      try { url = new URL(raw, BASE); } catch (_) {}
      if (!url || url.protocol !== 'https:' || url.username || url.password || url.port || url.hash) {
        throw Park.error('PARSE', 'Invalid media data');
      }
      const extension = url.pathname.split('.').pop().toLowerCase();
      if (!extensions.includes(extension)) throw Park.error('UNSUPPORTED', 'Unsupported media format');
      return {url: url.href, extension, identity: url.hostname + url.pathname};
    },
    cover(raw) {
      try {
        const url = new URL(raw, BASE);
        if (url.protocol === 'https:' && !url.username && !url.password && !url.port && !url.hash &&
            (url.hostname === 'hentaiasmr.moe' || url.hostname.endsWith('.hentaiasmr.moe') || url.hostname === 'blogger.googleusercontent.com')) return url.href;
      } catch (_) {}
      return '';
    },
    async page(path, params = {}) {
      const response = await this.http.get(BASE + path, {params});
      if (response.status === 404) throw Park.error('NOT_FOUND', "This content doesn't exist or was removed");
      if (!response.ok) throw Park.error('HTTP', 'HTTP {status}', {status: response.status, params: {status: response.status}});
      if (response.body.length > 4 * 1024 * 1024) throw Park.error('PARSE', 'Invalid media data');
      return response.body;
    },
    async listing(request, keyword = '') {
      const page = Math.max(1, Math.floor(Number(request.page) || 1));
      const selected = request.filters || request.options || {};
      const category = String(selected.category || 'all');
      const sort = String(selected.sort || 'latest');
      const tag = String(selected.tag || '').trim();
      if (!Object.prototype.hasOwnProperty.call(CATEGORIES, category) ||
          !['latest', 'popular', 'most-viewed', 'longest', 'random'].includes(sort) ||
          tag.length > 120 || /[\x00-\x1f\x7f/\\]/.test(tag)) throw Park.error('CONFIG', 'Invalid filter parameters');
      const section = tag && category === 'all' ? 'tag/' + encodeURIComponent(tag) : CATEGORIES[category];
      const path = '/' + (section ? section + '/' : '') + (page > 1 ? 'page/' + page + '/' : '');
      const doc = Park.html.parse(await this.page(path, {
        ...(keyword ? {s: keyword} : {}), ...(sort !== 'latest' ? {filter: sort} : {}),
        ...(tag && category !== 'all' ? {tag} : {}),
      }));
      const items = [], seen = new Set();
      for (const card of doc.querySelectorAll('article.loop-video')) {
        const link = card.querySelector('a[href][title]') || card.querySelector('a[href]');
        let url;
        try { url = new URL(link?.getAttribute('href') || '', BASE); } catch (_) { continue; }
        const match = /^\/((?:[a-z0-9._~-]|%[0-9a-f]{2}){1,600})\.html\/?$/i.exec(url.pathname);
        const title = link?.getAttribute('title') || Park.html.text(card.querySelector('.entry-header'));
        if (url.origin !== BASE || !match || !title) continue;
        let id;
        try { id = this.validId(match[1]); } catch (_) { continue; }
        if (seen.has(id)) continue;
        seen.add(id);
        const code = /\bRJ[0-9]{5,12}\b/i.exec(title)?.[0] || (/^rj[0-9]{5,12}$/i.test(id) ? id : '');
        const image = card.querySelector('img');
        items.push({id, title, cover: this.cover(image?.getAttribute('data-src') || image?.getAttribute('src') || ''),
          coverAspect: 1, mediaKind: 'voice', ...(code ? {workCode: code.toUpperCase()} : {}),
          duration: Park.html.text(card.querySelector('.duration')),
          ...(category === 'chinese' ? {voiceLanguageStatus: 'chineseSpoken'} : {}),
          ...(category === 'subtitled' ? {voiceLanguageStatus: 'chineseSubtitled'} : {})});
      }
      let hasNext = false, totalPages = page;
      for (const a of doc.querySelectorAll('.pagination a[href]')) {
        let next;
        try { next = new URL(a.getAttribute('href'), BASE); } catch (_) { continue; }
        if (next.origin !== BASE) continue;
        const number = Number(/\/page\/(\d+)\/?$/.exec(next.pathname)?.[1] || next.searchParams.get('paged') || 0);
        let nextSection, expected;
        try {
          nextSection = decodeURIComponent(next.pathname.replace(/\/page\/\d+\/?$/, '').replace(/\/$/, '') || '/');
          expected = decodeURIComponent(section ? '/' + section : '/');
        } catch (_) { continue; }
        if (nextSection === expected) {
          totalPages = Math.max(totalPages, number);
          if (number > page) hasNext = true;
        }
      }
      return {items, page, hasNext, totalPages};
    },
    async feed(key, request) {
      if (key !== 'browse') throw Park.error('CONFIG', 'Unknown list');
      return this.listing(request);
    },
    async search(request) {
      const keyword = String(request.keyword || '').trim();
      if (!keyword) return {items: [], page: 1, hasNext: false};
      if (keyword.length > 200) throw Park.error('CONFIG', 'Invalid filter parameters');
      return this.listing(request, keyword);
    },
    async readWork(value, preview) {
      const id = this.validId(value), html = await this.page('/' + id + '.html');
      const doc = Park.html.parse(html);
      const pageTitle = Park.html.text(doc.querySelector('h1.entry-title, h2.entry-title, h1, h2'));
      const title = pageTitle || preview?.title || '';
      if (!title) throw Park.error('PARSE', 'Invalid media data');
      let language = preview?.id === id ? preview.voiceLanguageStatus : undefined;
      for (const a of doc.querySelectorAll('#video-about .tags-list a[href]')) {
        let path;
        try { path = decodeURIComponent(new URL(a.getAttribute('href'), BASE).pathname).toLowerCase(); } catch (_) { continue; }
        if (path === '/category/chinese' || path === '/category/chinese/') language = 'chineseSpoken';
        if (path === '/category/中文字幕' || path === '/category/中文字幕/') language = 'chineseSubtitled';
      }
      const cover = this.cover(doc.querySelector('meta[property="og:image"]')?.getAttribute('content') || preview?.cover || '');
      const description = doc.querySelector('meta[name="description"]')?.getAttribute('content') || '';
      const parsed = [];
      const blocks = [...html.matchAll(/playlist\.push\(\s*\{([\s\S]*?)\}\s*\);/g)].map(match => match[1]);
      if (!blocks.length) {
        const single = /jwplayer\(\s*["']player["']\s*\)\.setup\(\s*\{([\s\S]*?)\}\s*\);/.exec(html);
        if (single) blocks.push(single[1]);
      }
      for (const block of blocks) {
        const files = [...block.matchAll(/\bfile\s*:\s*("(?:\\.|[^"\\])*")/g)].map(value => {
          try { return JSON.parse(value[1]); } catch (_) { throw Park.error('PARSE', 'Invalid media data'); }
        });
        if (!files.length) throw Park.error('PARSE', 'Invalid media data');
        // The single-track player is sometimes just an empty placeholder. Keep the site's details and let the catalog report the missing playback URL.
        if (pageTitle && blocks.length === 1 && files.length === 1 && files[0] === '') continue;
        const source = this.safeMedia(files[0], ['mp3', 'm4a', 'wav', 'flac', 'mp4', 'm3u8']);
        const captions = files.slice(1).map(file => this.safeMedia(file, ['vtt', 'srt', 'lrc']));
        const foundTitle = /\btitle\s*:\s*("(?:\\.|[^"\\])*")/.exec(block);
        let name = '';
        if (foundTitle) try { name = JSON.parse(foundTitle[1]); } catch (_) { throw Park.error('PARSE', 'Invalid media data'); }
        parsed.push({source, captions, name: String(name || 'Track ' + (parsed.length + 1))});
      }
      if (parsed.length > 500) throw Park.error('PARSE', 'Invalid media data');
      const identities = parsed.flatMap(track => [track.source.identity, ...track.captions.map(caption => caption.identity)]);
      const hashes = identities.length ? await Park.crypto.md5Hex(identities) : [];
      let offset = 0;
      const tracks = parsed.map(track => {
        const idPart = hashes[offset++];
        const subtitles = track.captions.map(caption => ({...caption, id: id + '/s/' + hashes[offset++]}));
        return {...track, id: id + '/t/' + idPart, subtitles};
      });
      return {id, title, cover, description, language, tracks};
    },
    async detail(id, preview) {
      const work = await this.readWork(id, preview);
      return {id: work.id, title: work.title, cover: work.cover, description: work.description,
        url: BASE + '/' + work.id + '.html', mediaKind: 'voice',
        ...(/^rj[0-9]{5,12}$/i.test(work.id) ? {workCode: work.id.toUpperCase()} : {}),
        ...(work.language ? {voiceLanguageStatus: work.language} : {}),
        voiceRoot: {id: work.id, name: work.title, type: 'directory'}};
    },
    async voiceDirectory(id, directory, options = {}) {
      id = this.validId(id);
      if (directory !== id) throw Park.error('NOT_FOUND', 'Directory not found');
      const work = await this.readWork(id);
      if (!work.tracks.length) throw Park.error('UNSUPPORTED', 'This work has no playback address available');
      const seen = new Set(), items = [];
      for (const track of work.tracks) {
        if (seen.has(track.id)) throw Park.error('PARSE', 'Invalid media data');
        seen.add(track.id);
        const kind = ['mp4', 'm3u8'].includes(track.source.extension) ? 'video' : 'audio';
        items.push({id: track.id, name: track.name + '.' + track.source.extension, type: kind,
          subtitleIds: track.subtitles.map(subtitle => subtitle.id)});
        for (const subtitle of track.subtitles) {
          if (seen.has(subtitle.id)) continue;
          seen.add(subtitle.id);
          items.push({id: subtitle.id, name: subtitle.id.split('/').pop() + '.' + subtitle.extension, type: 'subtitle',
            ...(work.language === 'chineseSubtitled' ? {subtitleLanguage: 'zh'} : {})});
        }
      }
      const page = Math.max(1, Math.floor(Number(options.page) || 1));
      return {items: items.slice((page - 1) * 100, page * 100), hasNext: page * 100 < items.length};
    },
    async voiceResource(id, nodeId) {
      const work = await this.readWork(id);
      for (const track of work.tracks) for (const subtitle of track.subtitles) {
        if (subtitle.id === nodeId) return {url: subtitle.url, format: subtitle.extension};
      }
      throw Park.error('NOT_FOUND', "This content doesn't exist or was removed");
    },
    async videos(id, episodeId) {
      const work = await this.readWork(id);
      if (!work.tracks.length) throw Park.error('UNSUPPORTED', 'This work has no playback address available');
      const track = work.tracks.find(value => value.id === episodeId);
      if (!track) throw Park.error('NOT_FOUND', "This content doesn't exist or was removed");
      return [{url: track.source.url, format: track.source.extension === 'm3u8' ? 'hls' : track.source.extension,
        label: 'Original quality', preferred: true, headers: {Referer: BASE + '/'}}];
    },
  });
})();

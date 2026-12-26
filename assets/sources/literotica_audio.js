(() => {
  const HOME = 'https://www.literotica.com';
  const SEARCH = 'https://search.literotica.com';
  const API = 'https://literotica.com/api/3';
  const searchFilters = [
    {key: 'where', label: 'Search in', default: 'text', values: [
      {value: 'text', label: 'Full text'}, {value: 'desc', label: 'Description'}, {value: 'tags', label: 'Tags'},
    ]},
    {key: 'sort', label: 'Sort', default: 'relevancy', values: [
      {value: 'relevancy', label: 'Relevance'}, {value: 'date', label: 'Date'},
      {value: 'vote', label: 'Score'}, {value: 'comments', label: 'Comments'},
    ]},
    {key: 'order', label: 'Order', default: 'desc', values: [
      {value: 'desc', label: 'Descending'}, {value: 'asc', label: 'Ascending'},
    ]},
    {key: 'period', label: 'Period', default: 'all', values: [
      {value: 'all', label: 'Any'}, {value: '1 week', label: '1 week'},
      {value: '1 month', label: '1 month'}, {value: '3 month', label: '3 months'},
      {value: '6 month', label: '6 months'}, {value: '1 year', label: '1 year'},
    ]},
    {key: 'direction', label: 'Date range', default: 'within', values: [
      {value: 'within', label: 'Within'}, {value: 'before', label: 'Before'},
    ]},
    {key: 'author', label: 'Author', type: 'text', default: ''},
    ...[['editor', "Editor's choice"], ['winner', 'Contest winners'], ['popular', 'Popular']].map(([key, label]) =>
      ({key, label, default: 'all', values: [{value: 'all', label: 'Any'}, {value: 'yes', label: 'Yes'}]})),
  ];
  Park.register({
    key: 'literotica_audio', name: 'Literotica Audio', version: '0.0.6', minAppVersion: '0.13.6',
    type: 'voice', category: 'asmr', color: '#AE3942',
    description: 'Original English audio and narrated stories with rankings and search',
    homepage: HOME + '/c/audio-sex-stories', domains: ['literotica.com'],
    network: {mode: 'auto', vpnHint: true},
    media: {mode: 'native', scope: 'session', origin: HOME},
    browseLayout: 'list', defaultFeed: 'rank', feeds: [
      {key: 'rank', label: 'Ranking', options: [
        {key: 'sort', label: 'Sort', default: 'top-rated', values: [
          {value: 'top-rated', label: 'Top rated'}, {value: 'most-read', label: 'Most played'},
        ]},
        {key: 'period', label: 'Period', default: 'all', values: [
          {value: 'all', label: 'All'}, {value: 'week', label: 'This week'},
          {value: 'month', label: 'This month'}, {value: 'year', label: 'Past year'},
        ]},
      ]},
      {key: 'recent', label: 'Latest'},
    ],
    searchFilters,
    validId(value) {
      const id = String(value || '');
      if (!/^[a-z0-9][a-z0-9-]{0,220}$/.test(id)) throw Park.error('NOT_FOUND', "This content doesn't exist or was removed");
      return id;
    },
    safePage(raw) {
      let url;
      try { url = new URL(raw, HOME); } catch (_) {}
      if (!url || url.protocol !== 'https:' || url.username || url.password || url.port || url.hash ||
          !['www.literotica.com', 'literotica.com', 'search.literotica.com'].includes(url.hostname)) throw Park.error('CONFIG', 'Invalid site link');
      return url;
    },
    safeAudio(raw) {
      let url;
      try { url = new URL(raw, HOME); } catch (_) {}
      if (!url || url.protocol !== 'https:' || url.username || url.password || url.port || url.hash) throw Park.error('PARSE', 'Invalid media data');
      const ext = url.pathname.split('.').pop().toLowerCase();
      if (!['mp3', 'm4a', 'mp4', 'm3u8'].includes(ext)) throw Park.error('UNSUPPORTED', 'Unsupported media format');
      return {url: url.href, format: ext === 'm3u8' ? 'hls' : ext};
    },
    async page(url, params = {}) {
      const target = this.safePage(url);
      const result = await this.http.get(target.href, {params, document: true});
      if (result.status === 404) throw Park.error('NOT_FOUND', "This content doesn't exist or was removed");
      if (!result.ok) throw Park.error('HTTP', 'HTTP {status}', {status: result.status, params: {status: result.status}});
      this.safePage(result.url || target.href);
      if (result.body.length > 4 * 1024 * 1024) throw Park.error('PARSE', 'Invalid media data');
      return Park.html.parse(result.body);
    },
    entries(doc) {
      const items = [], seen = new Set();
      for (const a of doc.querySelectorAll('a[href]')) {
        let url;
        try { url = this.safePage(new URL(a.getAttribute('href'), HOME).href); } catch (_) { continue; }
        const match = /^\/s\/([a-z0-9][a-z0-9-]{0,220})\/?$/.exec(url.pathname);
        if (!match || seen.has(match[1])) continue;
        const row = a.closest('[typeof="CreativeWork"],article,li,[class*="_item_"],[class*="story"]') || a.parentElement;
        if (!row?.querySelector('a[href*="/c/audio-sex-stories"]')) continue;
        const title = Park.html.text(a);
        if (!title || /^(?:Page \d+|Next|Previous)$/i.test(title)) continue;
        const authorNode = row.querySelector('[property~="author"],a[href*="/authors/"]');
        const author = authorNode?.querySelector('meta[property="name"]')?.getAttribute('content') ||
          Park.html.text(authorNode).replace(/^by\s+/i, '');
        seen.add(match[1]);
        items.push({id: match[1], title, cover: '', mediaKind: 'voice', language: 'en', voiceMediaForm: 'audioOnly',
          ...(author ? {authors: [author]} : {}),
          uploaded: row.querySelector('[property="datePublished"]')?.getAttribute('content') || ''});
      }
      return items;
    },
    async htmlListing(url, request, params = {}, audioSearch = false) {
      const page = Math.max(1, Math.floor(Number(request.page) || 1));
      let doc;
      for (let attempt = 0; attempt < (audioSearch ? 3 : 1); attempt++) {
        const candidate = await this.page(url, {...params, ...(page > 1 ? {page} : {})});
        if (audioSearch) {
          const state = [...candidate.querySelectorAll('script')].map(script => script.textContent || '')
            .find(text => text.includes('"search":{'));
          const search = state?.slice(state.indexOf('"search":{')) || '';
          // The site occasionally returns an empty initial state with no filter applied; it must not be treated as a real empty result.
          if (!/"filters"\s*:\s*\{[^{}]*"categories"\s*:\s*\[\s*39\s*\]/.test(search)) continue;
        }
        doc = candidate;
        break;
      }
      if (!doc) throw Park.error('PARSE', 'Invalid media data');
      const items = this.entries(doc);
      let hasNext = false;
      for (const a of doc.querySelectorAll('a[href]')) {
        let next;
        try { next = this.safePage(new URL(a.getAttribute('href'), url).href); } catch (_) { continue; }
        if (next.hostname !== new URL(url).hostname || next.pathname !== new URL(url).pathname) continue;
        if (Number(next.searchParams.get('page') || 0) > page) hasNext = true;
      }
      return {items, page, hasNext, ...(hasNext ? {cursor: String(page + 1)} : {})};
    },
    async feed(key, request) {
      if (key === 'recent') {
        const page = Math.max(1, Math.floor(Number(request.page) || 1));
        const response = await this.http.get(API + '/stories/new', {params: {params: JSON.stringify({category: 39, page, pageSize: 35, language: 1})}});
        if (!response.ok) throw Park.error('HTTP', 'HTTP {status}', {status: response.status, params: {status: response.status}});
        const data = response.json();
        if (!Array.isArray(data?.submissions) || !Number.isSafeInteger(data.meta?.submissions_count)) throw Park.error('PARSE', 'Invalid media data');
        const items = data.submissions.filter(value => value.type === 'audio' && value.language === 1).map(value => ({
          id: this.validId(value.url), title: String(value.title || ''), cover: '', mediaKind: 'voice', language: 'en',
          voiceMediaForm: 'audioOnly', authors: value.authorname ? [String(value.authorname)] : [],
          uploaded: String(value.date_approve || ''), subtitle: String(value.description || ''),
        }));
        return {items, page, total: data.meta.submissions_count, hasNext: page * 35 < data.meta.submissions_count};
      }
      if (key !== 'rank') throw Park.error('CONFIG', 'Unknown list');
      const sort = String(request.options?.sort || 'top-rated'), period = String(request.options?.period || 'all');
      if (!['top-rated', 'most-read'].includes(sort) || !['all', 'week', 'month', 'year'].includes(period)) throw Park.error('CONFIG', 'Invalid filter parameters');
      return this.htmlListing(HOME + '/top/audio/' + sort + '/audio-39', request, period === 'all' ? {} : {period});
    },
    async search(request) {
      const keyword = String(request.keyword || '').trim();
      if (!keyword) return {items: [], page: 1, hasNext: false};
      if (keyword.length > 200) throw Park.error('CONFIG', 'Invalid filter parameters');
      const selected = request.filters || request.options || {};
      const where = String(selected.where || 'text'), sort = String(selected.sort || 'relevancy');
      const order = String(selected.order || 'desc'), period = String(selected.period || 'all');
      const direction = String(selected.direction || 'within'), author = String(selected.author || '').trim();
      const editor = String(selected.editor || 'all'), winner = String(selected.winner || 'all');
      const popular = String(selected.popular || 'all');
      if (!['text', 'desc', 'tags'].includes(where) || !['relevancy', 'date', 'vote', 'comments'].includes(sort) ||
          !['desc', 'asc'].includes(order) || !['all', '1 week', '1 month', '3 month', '6 month', '1 year'].includes(period) ||
          !['within', 'before'].includes(direction) || author.length > 100 || /[\x00-\x1f\x7f]/.test(author) ||
          [editor, winner, popular].some(value => !['all', 'yes'].includes(value))) throw Park.error('CONFIG', 'Invalid filter parameters');
      return this.htmlListing(SEARCH + '/', request, {
        query: keyword, type: 'story', categories: '39',
        ...(where !== 'text' ? {where} : {}), ...(sort !== 'relevancy' ? {sort} : {}),
        ...(order !== 'desc' ? {sortOrder: order} : {}), ...(period !== 'all' ? {period} : {}),
        ...(period !== 'all' && direction === 'before' ? {timeDirection: 'before'} : {}),
        ...(author ? {author} : {}), ...(editor === 'yes' ? {editorsChoice: 'true'} : {}),
        ...(winner === 'yes' ? {winner: 'true'} : {}), ...(popular === 'yes' ? {popular: 'true'} : {}),
      }, true);
    },
    async work(value) {
      const id = this.validId(value), doc = await this.page(HOME + '/s/' + id);
      const title = Park.html.text(doc.querySelector('h1'));
      if (!title) throw Park.error('PARSE', 'Invalid media data');
      const audio = doc.querySelector('audio[src], audio source[src]')?.getAttribute('src') || '';
      if (!audio) throw Park.error('UNSUPPORTED', 'This work has no playback address available');
      const author = Park.html.text(doc.querySelector('a[rel="author"],a[href*="/authors/"]'));
      return {id, title, author, audio: this.safeAudio(audio), description: doc.querySelector('meta[name="description"]')?.getAttribute('content') || ''};
    },
    async detail(id) {
      const work = await this.work(id);
      return {id: work.id, title: work.title, cover: '', url: HOME + '/s/' + work.id,
        description: work.description, mediaKind: 'voice', language: 'en', voiceMediaForm: 'audioOnly',
        ...(work.author ? {authors: [work.author]} : {})};
    },
    async videos(id) {
      const work = await this.work(id);
      return [{...work.audio, label: 'Original quality', preferred: true, headers: {Referer: HOME + '/'}}];
    },
  });
})();

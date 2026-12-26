(function () {
  'use strict';
  const SITE = 'https://character-tavern.com';
  const CDN = 'ct-cards.storage.character-tavern.com';
  function path(id) {
    const value = String(id || '');
    if (!/^[A-Za-z0-9._~-]{1,80}\/[A-Za-z0-9._~-]{1,160}$/.test(value) ||
        value.split('/').some(x => x === '.' || x === '..')) throw Park.error('NOT_FOUND', 'Content not found');
    return value;
  }
  function detailUrl(id) { return SITE + '/character/' + path(id).split('/').map(encodeURIComponent).join('/'); }
  function safeImage(value, base) {
    try {
      const u = new URL(value, base);
      return u.protocol === 'https:' && u.hostname === CDN && !u.username && !u.password && !u.port ? u.href : '';
    } catch (_) { return ''; }
  }
  async function html(source, url) {
    const response = await source.http.get(url);
    source.http.ensureOk(response);
    if (response.body.length > 6 * 1024 * 1024) throw Park.error('PARSE', 'The site returned an invalid result');
    return Park.html.parse(response.body);
  }
  function list(doc, base, number) {
    const seen = new Set(), items = [];
    for (const a of doc.querySelectorAll('a[href]')) {
      let url;
      try { url = new URL(a.getAttribute('href'), base); } catch (_) { continue; }
      if (url.hostname !== 'character-tavern.com') continue;
      const match = /^\/character\/([^/]+)\/([^/]+)\/?$/.exec(url.pathname);
      if (!match || !a.querySelector('h3')) continue;
      let id;
      try { id = path(decodeURIComponent(match[1]) + '/' + decodeURIComponent(match[2])); } catch (_) { continue; }
      const title = Park.html.text(a.querySelector('h3'));
      if (!title || seen.has(id)) continue;
      seen.add(id);
      items.push({id, title, url: detailUrl(id), subtitle: Park.html.text(a.querySelector('p')),
        cover: safeImage(a.querySelector('img')?.getAttribute('src'), base),
        authors: [id.split('/')[0]], mediaKind: 'tavern', tavernKind: 'character'});
    }
    const hasNext = [...doc.querySelectorAll('a[href]')].some((a) => {
      try {
        const url = new URL(a.getAttribute('href'), base);
        return url.hostname === 'character-tavern.com' &&
          url.pathname === '/search/cards' &&
          Number(url.searchParams.get('page') || 1) > number;
      } catch (_) { return false; }
    });
    return {items, page: number, hasNext};
  }
  const sorts = new Set([
    'best', 'new_noteworthy', 'popular', 'most_liked',
    'hidden_gems', 'newest', 'recently_updated',
  ]);
  function filterText(value) {
    return String(value || '').trim().slice(0, 200);
  }
  function filterNumber(value) {
    const number = Number(value);
    return Number.isSafeInteger(number) && number > 0 ? number : 0;
  }
  function applyFilters(url, filters) {
    const sort = sorts.has(filters.sort) ? filters.sort : '';
    if (sort && sort !== 'best') url.searchParams.set('sort', sort);
    for (const key of ['tags', 'exclude_tags']) {
      const value = filterText(filters[key]);
      if (value) url.searchParams.set(key, value.split(/[\s,]+/).filter(Boolean).join(','));
    }
    for (const key of ['minimum_tokens', 'maximum_tokens']) {
      const value = filterNumber(filters[key]);
      if (value) url.searchParams.set(key, String(value));
    }
    if (filters.hasLorebook === true) url.searchParams.set('hasLorebook', 'true');
    if (filters.isOC === true) url.searchParams.set('isOC', 'true');
  }
  Park.register({
    key: 'character_tavern', name: 'Character Tavern', version: '0.0.5', minAppVersion: '0.14.0',
    type: 'tavern', category: 'tavern', color: '#805F9A', description: 'Character cards',
    homepage: SITE, domains: ['character-tavern.com'], network: {vpnHint: true},
    defaultFeed: 'popular', feeds: [{key: 'popular', label: 'Popular'}],
    searchFilters: [
      {key: 'sort', label: 'Sort', default: 'best', values: [
        {value: 'best', label: 'Best'},
        {value: 'new_noteworthy', label: 'New & noteworthy'},
        {value: 'popular', label: 'Popular'},
        {value: 'most_liked', label: 'Top rated'},
        {value: 'hidden_gems', label: 'Hidden gems'},
        {value: 'newest', label: 'Newest'},
        {value: 'recently_updated', label: 'Recently updated'},
      ]},
      {key: 'tags', label: 'Tags', type: 'text'},
      {key: 'exclude_tags', label: 'Exclude tags', type: 'text'},
      {key: 'minimum_tokens', label: 'Minimum tokens', type: 'number', default: 0},
      {key: 'maximum_tokens', label: 'Maximum tokens', type: 'number', default: 0},
      {key: 'hasLorebook', label: 'Has lorebook', type: 'switch', default: false},
      {key: 'isOC', label: 'Original content', type: 'switch', default: false},
    ],
    async feed(key, {page = 1} = {}) {
      return this.search({keyword: '', page, filters: {sort: 'popular'}});
    },
    async search({keyword = '', page = 1, filters = {}} = {}) {
      if (!Number.isInteger(page) || page < 1 || page > 1000 || String(keyword).length > 200) throw Park.error('CONFIG', 'Access restricted');
      const url = new URL('/search/cards', SITE);
      if (keyword) url.searchParams.set('query', keyword);
      if (page > 1) url.searchParams.set('page', String(page));
      applyFilters(url, filters);
      return list(await html(this, url.href), url.href, page);
    },
    async detail(id) {
      const url = detailUrl(id), doc = await html(this, url);
      const title = Park.html.text(doc.querySelector('h1'));
      if (!title) throw Park.error('PARSE', 'The site returned an invalid result');
      return {id: path(id), title, url, mediaKind: 'tavern', tavernKind: 'character',
        cover: safeImage(doc.querySelector('meta[property="og:image"]')?.getAttribute('content'), url),
        description: doc.querySelector('meta[property="og:description"]')?.getAttribute('content') || '', authors: [id.split('/')[0]]};
    },
    async tavernAsset(id) {
      const url = detailUrl(id), doc = await html(this, url);
      for (const a of doc.querySelectorAll('a[href]')) {
        const candidate = safeImage(a.getAttribute('href'), url);
        if (candidate && new URL(candidate).searchParams.get('action') === 'download') {
          return {kind: 'character', format: 'png', url: candidate};
        }
      }
      throw Park.error('UNSUPPORTED', 'This work cannot be downloaded');
    },
  });
})();

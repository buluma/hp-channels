(function () {
  'use strict';
  const BASE = 'https://itch.io';
  const fail = () => Park.error('PARSE', "Couldn't load");
  const options = [
    {key: 'language', label: 'Language', default: '', values: [{value: '', label: 'All'}, {value: 'zh', label: 'Chinese'}, {value: 'en', label: 'English'}]},
    {key: 'tag', label: 'Tags', default: '', values: [{value: '', label: 'All'}, {value: 'adult', label: 'Adult'}, {value: 'hentai', label: 'Hentai'}, {value: 'eroge', label: 'Eroge'}]},
  ];
  function pageOf(value) {
    const page = Number(value || 1);
    if (!Number.isSafeInteger(page) || page < 1 || page > 10000) throw Park.error('CONFIG', 'Access restricted');
    return page;
  }
  function idOf(value) {
    const id = String(value || '');
    if (!/^[a-z0-9][a-z0-9-]{0,62}\/[a-z0-9][a-z0-9-]{0,127}$/i.test(id)) throw Park.error('NOT_FOUND', 'Content not found');
    return id.toLowerCase();
  }
  function idFromUrl(value) {
    try {
      const url = new URL(value, BASE), owner = /^([a-z0-9][a-z0-9-]{0,62})\.itch\.io$/i.exec(url.hostname);
      const slug = /^\/([a-z0-9][a-z0-9-]{0,127})\/?$/i.exec(url.pathname);
      if (url.protocol !== 'https:' || url.port || url.username || url.password || !owner || !slug) return '';
      return idOf(owner[1] + '/' + slug[1]);
    } catch (_) { return ''; }
  }
  function detailUrl(id) {
    const [owner, slug] = idOf(id).split('/');
    return 'https://' + owner + '.itch.io/' + slug;
  }
  function imageUrl(value) {
    try {
      if (!value) return '';
      const url = new URL(value, BASE);
      return url.protocol === 'https:' && !url.port && !url.username && !url.password &&
        (url.hostname === 'img.itch.zone' || url.hostname.endsWith('.img.itch.zone')) ? url.href : '';
    } catch (_) { return ''; }
  }
  function cards(doc) {
    return [...doc.querySelectorAll('.game_cell')].map(row => {
      const link = row.querySelector('.game_title a.game_link');
      const id = idFromUrl(link?.getAttribute('href') || '');
      const title = (link?.textContent || '').trim();
      if (!id || !title || !row.querySelector('.web_flag')) return null;
      const image = row.querySelector('.game_thumb img');
      return {id, title, url: detailUrl(id), subtitle: (row.querySelector('.game_text')?.textContent || '').trim(),
        cover: imageUrl(image?.getAttribute('data-lazy_src') || image?.getAttribute('src')),
        category: (row.querySelector('.game_genre')?.textContent || '').trim(),
        authors: [(row.querySelector('.game_author')?.textContent || '').trim()].filter(Boolean),
        mediaKind: 'game', contentDomain: 'onlineGame'};
    }).filter(Boolean);
  }
  function results(doc, page) {
    const body = doc.querySelector('.game_grid_widget, .results_column, .browse_games_page');
    if (!body) throw fail();
    const rows = cards(doc);
    if (!rows.length && !body.querySelector('.empty_message')) throw fail();
    const next = [...doc.querySelectorAll('a[href], link[rel="next"]')].some(a => {
      try { return new URL(a.getAttribute('href'), BASE).searchParams.get('page') === String(page + 1); }
      catch (_) { return false; }
    });
    return {items: rows, page, hasNext: next};
  }
  Park.register({
    key: 'itchio', name: 'itch.io', version: '0.0.6', minAppVersion: '0.13.2',
    type: 'game', category: 'onlineGame', color: '#FA5C5C',
    description: 'Independent browser games with language and tag browsing', homepage: BASE, language: 'multi',
    domains: ['itch.io'], network: {mode: 'auto', vpnHint: true, confirmation: {
      selector: '.content_warning_widget form[action="/content-warning"]',
      readySelector: '.browse_games_page, .facet_explorer_page_page, .view_game_page, .game_grid_widget .game_cell, .results_column .game_cell',
      requiredCookies: ['itchio'],
      auto: {
        clickSelector: '.content_warning_widget form[action="/content-warning"] button',
        checkSelector: '.content_warning_widget form[action="/content-warning"] input[name="remember"]',
        birthDate: {
          yearSelector: 'select[name="birth_year"]',
          monthSelector: 'select[name="birth_month"]',
          daySelector: 'select[name="birth_day"]',
        },
      },
    }},
    linkPatterns: ['https?://([a-z0-9-]+\\.itch\\.io/[a-z0-9-]+)'],
    defaultFeed: 'popular', feeds: [{key: 'popular', label: 'Popular', options}],
    searchFilters: [
      {key: 'author', label: 'Author', type: 'text', default: ''},
      {key: 'genre', label: 'Type', default: '', values: [
        {value: '', label: 'All'},
        ...['Action','Adventure','Card Game','Educational','Fighting','Interactive Fiction','Platformer','Puzzle','Rhythm','Role Playing','Racing','Shooter','Simulation','Sports','Strategy','Survival','Visual Novel'].map(value => ({value, label: value})),
      ]},
    ],
    searchHint: 'Site search may include non-adult browser titles',
    async document(url) {
      let response = this.http.ensureOk(await this.http.get(url));
      let doc = Park.html.parse(response.body);
      const gate = '.content_warning_widget form[action="/content-warning"]';
      if (doc.querySelector(gate)) {
        // Native HTTP can receive an age gate with status 200; the shared browser
        // framework handles it only after the app's local adult confirmation.
        response = this.http.ensureOk(await this.http.get(url, {mode: 'browser'}));
        doc = Park.html.parse(response.body);
      }
      if (doc.querySelector(gate)) {
        throw Park.error('CONFIRM_REQUIRED', 'Confirm your age on the site and try again', {url});
      }
      return doc;
    },
    async feed(key, {page = 1, options: selected = {}} = {}) {
      page = pageOf(page);
      if (key !== 'popular' || !['', 'zh', 'en'].includes(selected.language || '') || !['', 'adult', 'hentai', 'eroge'].includes(selected.tag || '')) throw Park.error('CONFIG', 'Access restricted');
      let path = '/games/html5' + (selected.language ? '/lang-' + selected.language : '') + '/nsfw';
      if (selected.tag) path += '/tag-' + selected.tag;
      const url = new URL(path, BASE);
      if (page > 1) url.searchParams.set('page', page);
      return results(await this.document(url.href), page);
    },
    async search({keyword, page = 1, filters = {}} = {}) {
      page = pageOf(page);
      const q = String(keyword || '').trim();
      if (!q || q.length > 200) throw Park.error('CONFIG', 'Access restricted');
      const url = new URL('/search', BASE);
      url.searchParams.set('q', q);
      url.searchParams.set('facets', 'p.web');
      if (page > 1) url.searchParams.set('page', page);
      const doc = await this.document(url.href);
      if (!doc.querySelector('.search_page, .search_results_page, .results_column')) throw fail();
      const result = results(doc, page);
      const author = String(filters.author || '').trim().toLowerCase();
      result.items = result.items.filter(work =>
        (!author || work.authors.some(name => name.toLowerCase().includes(author))) &&
        (!filters.genre || work.category === filters.genre));

      return result;
    },
    async resolveLink(value) {
      const id = idFromUrl('https://' + String(value || ''));
      if (!id) throw Park.error('NOT_FOUND', 'Content not found');
      return id;
    },
    async detail(value, preview) {
      const id = idOf(value), url = detailUrl(id), doc = await this.document(url);
      const title = (doc.querySelector('h1.game_title')?.textContent || '').trim() ||
        doc.querySelector('meta[property="og:title"]')?.getAttribute('content') || '';
      if (!title) throw fail();
      return {id, title, url, cover: imageUrl(preview?.cover || doc.querySelector('meta[property="og:image"]')?.getAttribute('content')),
        description: doc.querySelector('meta[property="og:description"]')?.getAttribute('content') || '',
        mediaKind: 'game', contentDomain: 'onlineGame'};
    },
    async onlineGame(value) {
      const id = idOf(value), doc = await this.document(detailUrl(id));
      const stableId = doc.querySelector('[data-game_id]')?.getAttribute('data-game_id') || doc.querySelector('input[name="game_id"]')?.getAttribute('value') || '';
      if (!/^[1-9][0-9]{0,15}$/.test(stableId)) throw fail();
      const encoded = doc.querySelector('.html_embed_widget .iframe_placeholder[data-iframe]')?.getAttribute('data-iframe');
      const iframe = encoded ? Park.html.parse(encoded).querySelector('iframe#game_drop') : doc.querySelector('.html_embed_widget iframe#game_drop');
      let url;
      try { url = new URL(iframe?.getAttribute('src') || ''); } catch (_) { throw Park.error('UNSUPPORTED', 'This game is not supported; open it on the original site'); }
      if (url.protocol !== 'https:' || url.port || url.username || url.password || !['html-classic.itch.zone', 'html.itch.zone'].includes(url.hostname)) throw Park.error('UNSUPPORTED', 'This game is not supported; open it on the original site');
      // Some uploads are wrappers around a publisher-hosted game. Load the actual
      // game as a first-party document so IndexedDB/CacheStorage remain available
      // without granting third-party cookies to arbitrary embedded frames.
      const navigationDomains = ['shorturl.at', 'www.shorturl.at', 'debatingpanda.com'];
      const embed = await this.http.get(url.href, {mode: 'native'});
      if (!embed.ok) throw Park.error('HTTP', 'HTTP {status}', {status: embed.status, params: {status: embed.status}});
      if (embed.body.length > 4 * 1024 * 1024) throw fail();
      const frames = Park.html.parse(embed.body).querySelectorAll('iframe[src]');
      if (frames.length === 1) {
        let nested;
        try { nested = new URL(frames[0].getAttribute('src'), url); } catch (_) {}
        if (nested && nested.protocol === 'https:' && !nested.port && !nested.username && !nested.password &&
            navigationDomains.includes(nested.hostname)) {
          return {kind: 'html', url: nested.href, storageId: stableId, navigationDomains};
        }
      }
      return {kind: 'html', url: url.href, storageId: stableId};
    },
  });
})();

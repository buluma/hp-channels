/* Public catalogue only. Downloads stay on the original site's verification page. */
(function () {
  const BASE = 'https://game.shuangkan.top';
  const fail = () => Park.error('PARSE', 'Invalid response from Shuishi Games');
  const idOf = value => {
    const id = String(value);
    if (!/^[1-9][0-9]{0,14}$/.test(id)) throw Park.error('CONFIG', 'Invalid resource ID');
    return id;
  };
  const pageOf = value => {
    const page = value == null ? 1 : value;
    if (!Number.isSafeInteger(page) || page < 1 || page > 100000) throw Park.error('CONFIG', 'Invalid pagination parameters');
    return page;
  };
  const text = value => typeof value === 'string' ? value : '';
  function image(value) {
    if (!value) return '';
    if (typeof value !== 'string') throw fail();
    let url; try { url = new URL(value, BASE); } catch (_) { throw fail(); }
    if (url.origin !== BASE || !url.pathname.startsWith('/images/') || url.username || url.password || url.search || url.hash) throw fail();
    return url.href;
  }
  const categories = value => text(value).split('#').map(tag => tag.trim()).filter(Boolean);
  const isGame = game => !categories(game.category).includes('视频');
  function item(game) {
    if (!game || !Number.isSafeInteger(game.id) || game.id < 1 || typeof game.title !== 'string' || !game.title.trim()) throw fail();
    return {id: idOf(game.id), title: game.title, cover: image(game.cover),
      subtitle: [game.version, game.platforms, game.gameSize].filter(value => typeof value === 'string' && value).join(' · '),
      uploaded: text(game.updatedAt) || undefined, tags: categories(game.category),
      mediaKind: 'game', contentDomain: 'game', contentRating: 'unknown', language: 'chinese'};
  }
  const categoryFilter = {key: 'category', label: 'Tags', type: 'select', default: '', dynamic: true, values: []};
  Park.register({
    key: 'shuishi', name: 'Shuishi Games', version: '0.0.4', minAppVersion: '0.13.6',
    type: 'game', category: 'game', color: '#527966', language: 'chinese',
    description: 'Game recommendations, updates and search; downloads require verification on the original site',
    homepage: BASE, domains: ['shuangkan.top'],
    imageHeaders: {Referer: BASE + '/'},
    // Same-origin public GETs can use the existing isolated browser fallback
    // for Cloudflare; no age/login automation or CAPTCHA solving is performed.
    network: {mode: 'auto', origin: BASE, vpnHint: true},
    linkPatterns: ['https?://game\\.shuangkan\\.top/game/([1-9][0-9]*)(?:[/?#]|$)'],
    idPattern: '^([1-9][0-9]{0,14})$', idExample: '1',
    defaultFeed: 'recommended',
    feeds: [{key: 'recommended', label: 'Editor picks'}, {key: 'latest', label: 'Resource updates', options: [categoryFilter]}],
    searchFilters: [categoryFilter],
    async categoryData() {
      const data = await this.http.json(BASE + '/api/games', {params: {page: 1, limit: 1}});
      if (!data || !Array.isArray(data.categories) || data.categories.some(tag => typeof tag !== 'string' || !tag)) throw fail();
      return data.categories.filter(tag => tag !== '视频');
    },
    async filterOptions(request) {
      if (request.filter !== 'category') return [];
      return [{value: '', label: 'All'}, ...(await this.categoryData()).map(tag => ({value: tag, label: tag}))];
    },
    async list(page, keyword, category, cursor) {
      page = pageOf(page);
      if (typeof keyword !== 'string' || keyword.length > 120 || typeof category !== 'string' || category.length > 120) throw Park.error('CONFIG', 'Invalid filter parameters');
      // Skip pages made up entirely of videos; the cursor keeps the original site's page number for the next request. Limit consecutive page turns per call.
      const start = cursor ? pageOf(Number(cursor)) : page;
      for (let current = start; current < start + 3; current++) {
        const data = await this.http.json(BASE + '/api/games', {params: {page: current, limit: 24, q: keyword, category}});
        if (!data || !Array.isArray(data.games) || data.page !== current || !Number.isSafeInteger(data.pages) || data.pages < 1 ||
            !Number.isSafeInteger(data.total) || data.total < 0 || data.games.length > 24) throw fail();
        const items = data.games.filter(isGame).map(item);
        const hasNext = current < data.pages;
        if (items.length || !hasNext || current === start + 2) {
          return {items, page, hasNext, cursor: hasNext ? String(current + 1) : null};
        }
      }
    },
    async feed(key, {page = 1, cursor, options = {}} = {}) {
      page = pageOf(page);
      if (key === 'recommended') {
        if (page > 1) return {items: [], page, hasNext: false};
        const data = await this.http.json(BASE + '/api/recommendations');
        if (!data || !Array.isArray(data.items) || data.items.length > 10) throw fail();
        // Recommendations contain only summaries. Read their metadata for tags,
        // versions and to exclude explicitly video-tagged archives from games.
        const results = await Promise.allSettled(data.items.map(async row => this.game(item(row).id, true)));
        const games = results.filter(result => result.status === 'fulfilled').map(result => result.value);
        if (!games.length && results.length) throw results[0].reason;
        return {items: games.filter(isGame).map(item), page, hasNext: false};
      }
      if (key !== 'latest') throw Park.error('CONFIG', 'Unknown list');
      return this.list(page, '', options.category || '', cursor);
    },
    async search({keyword, page = 1, cursor, filters = {}}) {
      return this.list(page, text(keyword).trim(), filters.category || '', cursor);
    },
    async game(value, includeOther = false) {
      const id = idOf(value), game = await this.http.json(BASE + '/api/games/' + id);
      if (!game || String(game.id) !== id || !Array.isArray(game.links) || !Array.isArray(game.screenshots)) throw fail();
      item(game);
      if (!includeOther && !isGame(game)) throw Park.error('NOT_FOUND', 'This resource is not a game');
      return game;
    },
    async detail(value) {
      const game = await this.game(value);
      return {...item(game), url: BASE + '/game/' + idOf(game.id), description: text(game.description),
        size: text(game.gameSize), authors: [], thumbnails: game.screenshots.map(row => image(row.path)).filter(Boolean),
        tags: [{namespace: 'tags', label: 'Tags', tags: categories(game.category).map(tag =>
          ({name: tag, keyword: '', filters: {category: tag}}))}]};
    },
    async gameResources(value) {
      const game = await this.game(value);
      return game.links.map(link => {
        if (!Number.isSafeInteger(link.id) || link.id < 1 || !['r2', 'b2', 'external'].includes(link.targetType)) throw fail();
        return {id: idOf(link.id), title: text(link.title), version: text(game.version), size: text(game.gameSize),
          testStatus: 'unknown', notes: 'Downloads require a math challenge and may require Turnstile. Complete verification yourself on the original site.',
          channels: [{id: 'website', kind: 'external', label: 'Verify and download on the original site'}]};
      });
    },
    async resolveGameResource(value, resourceId, channelId) {
      const id = idOf(value), resource = idOf(resourceId);
      if (channelId !== 'website') throw Park.error('CONFIG', 'Invalid resource ID');
      const game = await this.game(id), selected = game.links.find(link => String(link.id) === resource);
      if (!selected) throw Park.error('NOT_FOUND', 'Resource links changed. Refresh the resource list.');
      // A stable verification page is an external handoff, never a direct file.
      // No download/challenge/verify POSTs, private storage paths or signatures.
      if (!['r2', 'b2', 'external'].includes(selected.targetType)) throw fail();
      const url = selected.targetType === 'external' ? BASE + '/game/' + id : BASE + '/resource/' + id + '/' + resource;
      return {kind: 'external', url, urls: [url]};
    },
  });
})();

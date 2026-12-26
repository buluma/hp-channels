/* GalgameX: public catalogue + click-time download resolution. No signed links in metadata. */
(function () {
  const BASE = 'https://www.galgamex.net';
  const fail = () => Park.error('PARSE', 'The game site returned invalid data');
  const loginRequired = () => Park.error('LOGIN_REQUIRED', 'This game requires sign-in. Sign in to GalgameX within the app, then retry');
  const currentId = /^[1-9][0-9]{0,6}$/;
  const idOf = value => {
    const id = String(value);
    if (!currentId.test(id) && !/^[a-z0-9]{8}$/.test(id)) throw fail();
    return id;
  };
  // Nuxt pages reference fields by index. Only read the specified fields to avoid recursively expanding the whole page state.
  function pageData(html) {
    const script = Park.html.parse(html).querySelector('script[data-nuxt-data]');
    if (!script) throw fail();
    let data;
    try { data = JSON.parse(script.textContent); } catch (_) { throw fail(); }
    if (!Array.isArray(data)) throw fail();
    return data;
  }
  function currentItem(data, row) {
    const id = data[row?.id], title = data[row?.title];
    if (typeof id !== 'string' || !currentId.test(id) || typeof title !== 'string' || !title.trim()) throw fail();
    const media = data[row.media], portrait = data[media?.portrait];
    const image = data[portrait?.cdnUrl] || data[portrait?.thumbnailUrl] || data[row.portraitThumbnailUrl] ||
      data[row.coverThumbnailUrl] || data[portrait?.url] || data[row.portraitUrl] || data[row.coverUrl] ||
      data[row.landscapeThumbnailUrl] || data[row.landscapeUrl];
    const cover = image && Park.url.parse(image, BASE, ['galgamex.net', 'img.galgamex.win']);
    const tags = (data[row.tags] || []).map(index => {
      const tag = data[index];
      const name = typeof tag === 'string' ? tag : data[tag?.name];
      if (typeof name !== 'string' || !name) throw fail();
      return {name};
    });
    return item({uniqueId: id, name: title, coverImage: cover?.href, tags,
      altNames: data[row.alternativeTitle] ? [data[row.alternativeTitle]] : [],
      ratingStats: {averageRating: data[row.averageRating]}, isNsfw: data[row.isNsfw]});
  }
  function currentPage(html, page) {
    const data = pageData(html);
    const lists = data.filter(v => Array.isArray(data[v?.items]) && v.total != null && data[v.kind] === 'weekly');
    if (lists.length !== 1) throw fail();
    const list = lists[0], total = data[list.total], limit = data[list.limit], offset = data[list.offset];
    if (!Number.isSafeInteger(total) || total < 0 || !Number.isSafeInteger(limit) || limit < 1 ||
        offset !== (page - 1) * limit) throw fail();
    const items = data[list.items].map(index => currentItem(data, data[index]));
    if ((!items.length && offset < total) || items.length > limit) throw fail();
    return {items, page, total, hasNext: offset + items.length < total};
  }
  const flight = html => [...html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)].map(m => JSON.parse(m[1])).join('');
  // Flight records may contain length-prefixed text with embedded newlines.
  // Read the JSON value itself, without executing remote JavaScript or assuming line boundaries.
  function valueAt(text, start) {
    const first = text[start];
    if (first !== '{' && first !== '[') return null;
    let depth = 0, quoted = false, escaped = false;
    for (let i = start; i < text.length; i++) {
      const c = text[i];
      if (quoted) { if (escaped) escaped = false; else if (c === '\\') escaped = true; else if (c === '"') quoted = false; continue; }
      if (c === '"') quoted = true;
      else if (c === '{' || c === '[') depth++;
      else if ((c === '}' || c === ']') && --depth === 0) { try { return JSON.parse(text.slice(start, i + 1)); } catch (_) { return null; } }
    }
    return null;
  }
  function field(text, name) {
    const pattern = new RegExp('"' + name + '":([\\[{])', 'g');
    for (const match of text.matchAll(pattern)) { const value = valueAt(text, match.index + name.length + 3); if (value != null) return value; }
    return null;
  }
  function commentItems(rows, gameId, workId, targetId) {
    const raw = new Map();
    const visit = (list, depth = 0) => {
      if (!Array.isArray(list) || depth > 30) throw fail();
      for (const row of list) {
        if (!Number.isSafeInteger(row?.id) || row.id < 1 || row.gameId !== gameId ||
            (row.parentId != null && (!Number.isSafeInteger(row.parentId) || row.parentId < 1)) ||
            typeof row.content !== 'string' || !Array.isArray(row.children)) throw fail();
        if (raw.has(row.id)) continue;
        raw.set(row.id, row);
        visit(row.children, depth + 1);
      }
    };
    visit(rows);
    if (targetId && !raw.has(targetId)) throw Park.error('NOT_FOUND', "This content doesn't exist or was removed");
    const nodes = new Map();
    for (const row of raw.values()) {
      const path = new Set([row.id]);
      let ancestor = row.parentId, descendant = !targetId;
      while (ancestor != null) {
        if (path.has(ancestor)) throw fail();
        path.add(ancestor);
        if (ancestor === targetId) descendant = true;
        ancestor = raw.get(ancestor)?.parentId;
      }
      if (!descendant || row.isDeleted === true) continue;
      const body = Park.comments.html(row.content, BASE + '/game/' + workId);
      if (!body.length) continue;
      nodes.set(row.id, {id: workId + '/' + row.id,
        author: {name: typeof row.user?.name === 'string' ? row.user.name : '',
          avatar: Park.comments.url(row.user?.image, BASE) || undefined},
        body, date: row.createdAt || undefined, likes: Math.max(0, Number(row.likeCount) || 0),
        parentId: row.parentId == null ? undefined : workId + '/' + row.parentId,
        replyCount: 0, repliesAvailable: false, replies: []});
    }
    // The site's children contain both direct replies and flattened grandchild replies, so the hierarchy must be rebuilt by parentId.
    const items = [];
    for (const [id, node] of nodes) {
      const parent = nodes.get(raw.get(id).parentId);
      if (parent) { parent.replies.push(node); parent.replyCount++; }
      else items.push(node);
    }
    return items;
  }
  function catalogue(html, namespace) {
    const text = flight(html), found = [];
    function visit(value) {
      if (!value || typeof value !== 'object') return;
      if (value.queryOptions?.namespace === namespace && Array.isArray(value.games)) found.push(value);
      for (const child of Object.values(value)) visit(child);
    }
    for (const match of text.matchAll(/(?:^|\n)[0-9a-f]+:([\[{])/g)) {
      visit(valueAt(text, match.index + match[0].length - 1));
    }
    if (found.length !== 1) throw fail();
    return found[0];
  }
  const platforms = ['windows', 'mac', 'linux', 'android', 'ios', 'ps', 'switch', 'xbox'];
  const resourcePlatforms = {
    windows: ['windows'], mac: ['mac', 'macos'], linux: ['linux'], android: ['android'], ios: ['ios'],
    ps: ['ps', 'playstation', 'ps3', 'ps4', 'ps5'], switch: ['switch', 'nintendo switch'], xbox: ['xbox'],
  };
  async function catalogPage(source, path, params) {
    const result = await source.http.json(BASE + '/prod-api/api/v1/catalog/' + path, {params});
    const data = result?.data;
    if (result?.code !== '00000' || !Array.isArray(data?.items) || !Number.isSafeInteger(data.total) ||
        data.total < 0 || data.offset !== params.offset || data.limit !== params.limit ||
        data.items.length !== Math.max(0, Math.min(params.limit, data.total - params.offset)) ||
        data.items.some(row => !currentId.test(row?.id) || typeof row.title !== 'string' || !row.title.trim())) throw fail();
    return data;
  }
  // The site publishes platform labels in the resource summary and scores in a
  // separate ranking. Apply them before slicing so sparse matches can fill a page.
  async function catalogRows(source, path, params) {
    const limit = 100;
    const read = offset => catalogPage(source, path, {...params, offset, limit});
    const first = await read(0);
    if (first.total > 5000) throw Park.error('UNSUPPORTED', 'Invalid filter parameters');
    const rows = first.items.slice();
    while (rows.length < first.total) {
      const calls = [read(rows.length)];
      if (rows.length + limit < first.total) calls.push(read(rows.length + limit));
      for (const batch of await Promise.all(calls)) {
        if (batch.total !== first.total) throw fail();
        rows.push(...batch.items);
      }
    }
    if (new Set(rows.map(row => row.id)).size !== rows.length) throw fail();
    return rows;
  }
  async function filteredCatalog(source, params, platform, rating) {
    const key = JSON.stringify([params, platform, rating]);
    const cached = source.filteredPage;
    if (cached?.key === key && Date.now() - cached.time < 60000) return cached.rows;
    let rows = await catalogRows(source, 'games', params);
    if (platform) {
      if (rows.length && !rows.some(row => Array.isArray(row.resourcePlatforms))) throw fail();
      rows = rows.filter(row => (row.resourcePlatforms || []).some(value =>
        resourcePlatforms[platform].includes(String(value).trim().toLowerCase())));
    }
    if (rating && rows.length) {
      const ranked = await catalogRows(source, 'game-rankings', {kind: 'rating'});
      const remaining = new Map(rows.map(row => [row.id, row]));
      const ordered = [];
      for (const entry of ranked) {
        const row = remaining.get(entry.id);
        if (!row) continue;
        if (!Number.isFinite(entry.averageRating)) throw fail();
        ordered.push({...row, averageRating: entry.averageRating});
        remaining.delete(entry.id);
      }
      rows = ordered.concat([...remaining.values()]);
    }
    source.filteredPage = {key, time: Date.now(), rows};
    return rows;
  }
  const languageCodes = {
    SimplifiedChinese: 'zh-Hans', TraditionalChinese: 'zh-Hant', English: 'en', Japanese: 'ja',
    Korean: 'ko', French: 'fr', German: 'de', Spanish: 'es', Russian: 'ru', Italian: 'it', Thai: 'th', Vietnamese: 'vi',
  };
  const languages = Object.keys(languageCodes);
  const sorts = ['resource_updated', 'newest', 'recently_added', 'rating', 'downloads'];
  const filters = [
    {key: 'platform', label: 'Platform', type: 'select', default: '', values: [{value: '', label: 'All'},
      ...platforms.map((value, i) => ({value, label: ['Windows', 'macOS', 'Linux', 'Android', 'iOS', 'PlayStation', 'Nintendo Switch', 'Xbox'][i]}))]},
    {key: 'language', label: 'Language', type: 'select', default: '', values: [{value: '', label: 'All'},
      ...languages.map((value, i) => ({value, label: ['Simplified Chinese', 'Traditional Chinese', 'English', 'Japanese', '한국어', 'Français', 'Deutsch', 'Español', 'Русский', 'Italiano', 'ไทย', 'Tiếng Việt'][i]}))]},
    {key: 'sort', label: 'Sort', type: 'select', default: 'resource_updated', values:
      sorts.map((value, i) => ({value, label: ['Resource updates', 'Latest', 'Recently added', 'Score', 'Downloads'][i]}))},
    {key: 'tagRange', label: 'Index', type: 'select', default: '1', dynamic: true, values: []},
    {key: 'tag', label: 'Tags', type: 'select', default: '', dynamic: true, dependsOn: ['tagRange'], values: []},
  ];
  const item = g => ({ id: String(g.uniqueId), title: g.name || '', subtitle: (g.altNames || []).join(' / '),
    cover: g.coverImage || g.headerImage || '', coverAspect: g.coverImage ? 0.67 : 16 / 9,
    rating: g.ratingStats?.averageRating, views: g.viewCount, likes: g._count?.favorites,
    uploaded: String(g.resourceUpdatedAt || '').replace(/^\$D/, ''),
    tags: (g.tags || []).map(t => t.name), mediaKind: 'game', contentDomain: 'game',
    // Site visibility flag is separate from game content tags.
    contentRating: (g.tags || []).some(t => /^r-?18$/i.test(t.name)) ? 'r18' : 'unknown', isNsfw: !!g.isNsfw });
  const channel = (url, index, size) => {
    let parsed; try { parsed = new URL(url); } catch (_) { return null; }
    if (!['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password) return null;
    const direct = parsed.protocol === 'https:' && parsed.hostname === 'game.galgamex.com';
    const filename = decodeURIComponent(parsed.pathname.split('/').pop() || '');
    return { id: String(index), kind: direct ? 'direct' : 'external',
      label: direct ? filename : parsed.hostname === 'pan.baidu.com' ? 'Baidu Netdisk' : parsed.hostname, size: size || '' };
  };
  // Public direct links omit the storage directory; Baidu links omit /s/.
  // Match the selected file/share rather than trusting resolver array order.
  const linkIdentity = value => {
    let parsed; try { parsed = new URL(value); } catch (_) { return null; }
    if (!channel(value, 0)) return null;
    const tail = decodeURIComponent(parsed.pathname.split('/').pop() || '');
    return parsed.origin + (parsed.hostname === 'game.galgamex.com' || parsed.hostname === 'pan.baidu.com' ? '/' + tail : parsed.pathname);
  };
  Park.register({
    key: 'galgamex', name: 'GalgameX', version: '0.0.19', minAppVersion: '0.13.6', type: 'game', category: 'game', color: '#E984AE',
    description: 'Game catalogue, versions, direct and cloud downloads', homepage: BASE, language: 'chinese',
    domains: ['galgamex.net'],
    imageHeaders: {Referer: BASE + '/'},
    media: { mode: 'native', scope: 'session', origin: BASE },
    network: { mode: 'native', vpnHint: true },
    linkPatterns: ['https?://(?:www\\.)?galgamex\\.net/game/([a-z0-9]{8}|[1-9][0-9]{0,6})(?:[/?#]|$)'], idPattern: '^([a-z0-9]{8}|[1-9][0-9]{0,6})$', idExample: '9476825d',
    defaultFeed: 'ranking', feeds: [{ key: 'ranking', label: 'Popular this week' }, { key: 'latest', label: 'Resource updates', options: [
      {key: 'section', label: 'Partition', type: 'select', default: 'gal', values: [{value: 'gal', label: 'Galgame'}, {value: 'tr', label: 'Doujin'}]}, ...filters,
    ] }],
    searchFilters: filters,
    settings: [{ key: 'nsfw', type: 'switch', label: 'Show NSFW content', default: true }],
    account: {
      type: 'cookies', title: 'GalgameX account', required: false,
      hint: 'Some games require sign-in. Open the page and use the account button at the top right, then return and retry. Cookies stay on this device.',
      loginUrl: BASE, cookieUrl: BASE + '/', requiredCookies: [],
      fields: [{key: 'cookie', label: 'Cookie', secret: true}],
      async login(values) {
        const cookies = {};
        if (values.cookie) {
          for (const part of String(values.cookie).split(';')) {
            const at = part.indexOf('=');
            if (at > 0) cookies[part.slice(0, at).trim()] = part.slice(at + 1).trim();
          }
        } else Object.assign(cookies, values);
        const safe = {};
        for (const [key, value] of Object.entries(cookies)) {
          if (/^[A-Za-z0-9_.-]{1,100}$/.test(key) && typeof value === 'string' && !/[\r\n;]/.test(value)) safe[key] = value;
        }
        if (!Object.keys(safe).length) throw loginRequired();
        await this.cookies.set(BASE + '/', safe);
        const session = await this.http.json(BASE + '/api/auth/get-session');
        if (!session?.user?.id) throw loginRequired();
        return {name: session.user.name || 'GalgameX'};
      },
      async logout() { await this.cookies.clear(BASE + '/'); },
      async status() {
        const session = await this.http.json(BASE + '/api/auth/get-session');
        return {loggedIn: !!session?.user?.id, name: session?.user?.name || ''};
      },
    },
    async init() { this.actionCache = new Map(); this.gameIds = new Map(); this.tagCache = new Map(); },
    async page(path) { return this.http.text(BASE + path); },
    async serverActions(path, names, refresh = false) {
      const cached = this.actionCache.get(path);
      if (!refresh && cached && Date.now() - cached.time < 900000 && names.every(name => cached.ids[name])) return cached.ids;
      const html = await this.page(path);
      const scripts = [...new Set([...html.matchAll(/<script[^>]+src="([^\"]+)"/g)].map(m => m[1]).filter(p => p.startsWith('/_next/static/chunks/')))];
      const ids = {};
      for (let start = 0; start < scripts.length && !names.every(name => ids[name]); start += 4) {
        const texts = await Promise.all(scripts.slice(start, start + 4).map(p => this.http.text(BASE + p)));
        for (const text of texts) {
          for (const name of names) {
            const match = new RegExp('createServerReference\\)\\("([0-9a-f]{40,42})",[^;]{0,250}?"' + name + '"\\)').exec(text);
            if (match) ids[name] = match[1];
          }
        }
      }
      if (!names.every(name => ids[name])) throw fail();
      this.actionCache.set(path, { ids, time: Date.now() }); return ids;
    },
    async interactionAction(path, name, args) {
      const actions = await this.serverActions(path, ['getGameInteractionStatus', 'toggleGameFavorite', 'getUserCollections']);
      const response = await this.http.post(BASE + path, { readOnly: ['getGameInteractionStatus', 'getUserCollections'].includes(name), body: JSON.stringify(args), headers: {
        'Next-Action': actions[name], Accept: 'text/x-component', 'Content-Type': 'text/plain;charset=UTF-8' } });
      if ([401, 403].includes(response.status)) throw loginRequired();
      this.http.ensureOk(response);
      const line = /(?:^|\n)1:/.exec(response.body);
      const result = line ? valueAt(response.body, line.index + line[0].length) : null;
      if (result == null) throw fail();
      return result;
    },
    async interaction(id, req = {}) {
      id = idOf(id);
      const session = await this.http.json(BASE + '/api/auth/get-session');
      if (!session?.user?.id) throw loginRequired();
      if (req.value !== undefined && (req.type !== 'favorite' || typeof req.value !== 'boolean')) throw Park.error('CONFIG', 'Invalid site interaction data');
      if (!this.gameIds.has(id)) await this.detail(id);
      const gameId = this.gameIds.get(id), path = '/game/' + id;
      const read = async () => {
        const data = await this.interactionAction(path, 'getGameInteractionStatus', [gameId]);
        if (typeof data.isFavorited !== 'boolean' || !Array.isArray(data.favoritedCollectionIds) ||
            data.isFavorited !== (data.favoritedCollectionIds.length > 0)) throw fail();
        return data;
      };
      let data = await read();
      if (req.value !== undefined && data.isFavorited !== req.value) {
        let collections = data.favoritedCollectionIds;
        if (req.value) {
          const available = await this.interactionAction(path, 'getUserCollections', []);
          if (!Array.isArray(available)) throw fail();
          if (!available.length) throw Park.error('UNSUPPORTED', 'Create a collection on the site first');
          if (!['number', 'string'].includes(typeof available[0]?.id) || String(available[0].id).length > 128) throw fail();
          collections = [available[0].id];
        }
        // Every toggle is user requested and sent once; never retry an uncertain write.
        for (const collection of collections) await this.interactionAction(path, 'toggleGameFavorite', [gameId, collection]);
        data = await read();
        if (data.isFavorited !== req.value) throw Park.error('AUTH', 'Site action failed. Please retry');
      }
      return [{ type: 'favorite', value: data.isFavorited }];
    },
    async tagPage(page) {
      if (!Number.isInteger(page) || page < 1 || page > 500) throw Park.error('CONFIG', 'Invalid filter parameters');
      const cached = this.tagCache.get(page);
      if (cached && Date.now() - cached.time < 300000) return cached.data;
      const offset = (page - 1) * 100;
      const result = await this.http.json(BASE + '/prod-api/api/v1/catalog/game-tags', {params: {offset, limit: 100}});
      const value = result?.data;
      if (result.code !== '00000' || !Array.isArray(value?.items) || value.limit !== 100 || value.offset !== offset ||
          !Number.isSafeInteger(value.total) || value.total < 0 || value.total > 50000) throw fail();
      const data = {total: value.total, tags: value.items.map(tag => {
        if (!/^[1-9][0-9]*$/.test(tag.id) || typeof tag.name !== 'string' || !tag.name.trim()) throw fail();
        return {slug: tag.id, name: tag.name};
      })};
      this.tagCache.set(page, {time: Date.now(), data});
      while (this.tagCache.size > 8) this.tagCache.delete(this.tagCache.keys().next().value);
      return data;
    },
    async filterOptions(req) {
      if (req.filter === 'tagRange') {
        const data = await this.tagPage(1);
        return Array.from({length: Math.max(1, Math.ceil(data.total / 100))}, (_, i) =>
          ({value: String(i + 1), label: (i * 100 + 1) + '–' + Math.min((i + 1) * 100, data.total)}));
      }
      if (req.filter !== 'tag') return [];
      const data = await this.tagPage(Number(req.values.tagRange || '1'));
      return [{value: '', label: 'All'}, ...data.tags.map(t => {
        if (typeof t.slug !== 'string' || !t.slug || t.slug.length > 240 || /[,\r\n]/.test(t.slug) || !t.name) throw fail();
        return {value: t.slug, label: String(t.name)};
      })];
    },
    async list(namespace, page, values = {}, keyword) {
      if (!Number.isInteger(page) || page < 1 || page > 1000000) throw Park.error('CONFIG', 'Invalid pagination parameters');
      if ((!values.platform || platforms.includes(values.platform)) && (!values.language || languages.includes(values.language)) &&
          (!values.tag || /^[1-9][0-9]{0,15}$/.test(values.tag)) &&
          (!values.sort || sorts.includes(values.sort))) {
        const limit = 48, offset = (page - 1) * limit;
        const rating = values.sort === 'rating';
        const params = {view: 'catalog', sort: rating ? 'resource_updated' : values.sort || 'resource_updated'};
        if (this.config.nsfw) params.showNsfw = 1;
        if (values.tag) params.tagId = values.tag;
        if (values.language) params.language = languageCodes[values.language];
        if (keyword !== undefined) params.q = keyword;
        if (namespace === 'gal') params.category = 'galgame';
        if (namespace === 'tr') params.category = 'doujin_game';
        let data;
        if (values.platform || rating) {
          const rows = await filteredCatalog(this, params, values.platform, rating);
          data = {items: rows.slice(offset, offset + limit), total: rows.length};
        } else data = await catalogPage(this, 'games', {...params, limit, offset});
        const items = data.items.map(row => {
          const portrait = row.portraitThumbnailUrl || row.portraitUrl;
          const image = portrait || row.coverThumbnailUrl || row.coverUrl || row.landscapeThumbnailUrl || row.landscapeUrl;
          const cover = image && Park.url.parse(image, BASE, ['galgamex.net', 'img.galgamex.win']);
          return item({uniqueId: row.id, name: row.title, [portrait ? 'coverImage' : 'headerImage']: cover?.href,
            ratingStats: {averageRating: row.averageRating}, viewCount: row.viewCount, _count: {favorites: row.favoriteCount},
            resourceUpdatedAt: row.resourceUpdatedAt, isNsfw: row.isNsfw});
        });
        return {items: items.filter(game => this.config.nsfw || !game.isNsfw), page, total: data.total, hasNext: offset + items.length < data.total};
      }
      const params = new URLSearchParams();
      if (keyword !== undefined) params.set('q', String(keyword));
      params.set(namespace + '_page', String(page));
      for (const [key, allowed, fallback] of [['platform', platforms, ''], ['language', languages, ''], ['sort', sorts, 'resource_updated']]) {
        const value = values[key] || fallback;
        if (value && !allowed.includes(value)) throw Park.error('CONFIG', 'Invalid filter parameters');
        if (value) params.set(namespace + '_' + key, value);
      }
      if (values.tag) {
        if (typeof values.tag !== 'string' || values.tag.length > 240 || /[,\r\n]/.test(values.tag)) throw Park.error('CONFIG', 'Invalid filter parameters');
        params.set(namespace + '_tags', values.tag);
      }
      const value = catalogue(await this.page((keyword === undefined ? '/games?' : '/search?') + params), namespace);
      if (!Number.isSafeInteger(value.total) || !Number.isSafeInteger(value.limit) || value.limit < 1 || value.page !== page) throw fail();
      return {items: value.games.map(item), page, total: value.total, hasNext: page * value.limit < value.total};
    },
    async feed(key, { page = 1, options = {} } = {}) {
      if (key === 'ranking') {
        if (!Number.isInteger(page) || page < 1 || page > 1000000) throw Park.error('CONFIG', 'Invalid pagination parameters');
        if (this.config.nsfw) {
          const response = await this.http.get(BASE + '/rankings', {params: {kind: 'weekly', page}});
          if (response.status !== 404) return currentPage(this.http.ensureOk(response).body, page);
        }
        if (page > 1) return { items: [], page, hasNext: false };
        const games = field(flight(await this.page('/games/ranking')), 'weekly');
        if (!Array.isArray(games)) throw fail();
        return { items: games.map(item), page: 1, hasNext: false };
      }
      if (key !== 'latest' || !['gal', 'tr'].includes(options.section || 'gal')) throw Park.error('CONFIG', 'Unknown list');
      return this.list(options.section || 'gal', page, options);
    },
    async search({ keyword, page = 1, filters = {} }) {
      return this.list('game-list-search-default', page, filters, String(keyword || '').trim());
    },
    async detail(id) {
      id = idOf(id);
      const path = '/game/' + id;
      const response = this.http.ensureOk(await this.http.get(BASE + path));
      const final = Park.url.response(this, response, BASE + path);
      const resolved = /^\/game\/([1-9][0-9]{0,6})\/?$/.exec(final.pathname)?.[1];
      if (final.origin !== BASE || (currentId.test(id) && resolved !== id)) throw fail();
      const html = response.body;
      if (/该内容需要登录后才可以访问|此游戏包含\s*NSFW\s*内容，请登录后查看/.test(Park.html.strip(html))) throw loginRequired();
      if (resolved) {
        const data = pageData(html);
        const game = data.find(v => v?.revisionId != null && data[v.id] === resolved && v.title != null);
        if (!game) throw fail();
        const detail = currentItem(data, game);
        if (!this.config.nsfw && detail.isNsfw) throw Park.error('BLOCKED', 'Blocked content hidden');
        this.gameIds.set(id, Number(resolved));
        return {...detail, id, url: final.href, description: Park.html.strip(data[game.description] || ''),
          authors: (data[game.companies] || []).map(index => data[data[index]?.name]).filter(Boolean),
          tags: [{namespace: 'tags', label: 'Tags', tags: detail.tags.map(name => ({name, keyword: name}))}]};
      }
      const g = field(flight(html), 'game');
      if (!g || g.uniqueId !== id || !Number.isInteger(g.id)) throw fail();
      this.gameIds.set(id, g.id);
      return { ...item(g), url: BASE + '/game/' + id,
        description: Park.html.strip(g.detail?.detailedDesc || g.shortDesc || ''),
        authors: (g.developers || []).map(d => d.name),
        tags: [{ namespace: 'tags', label: 'Tags', tags: (g.tags || []).map(t => ({ name: t.name, keyword: t.name })) }] };
    },
    async comments(value, req = {}) {
      const id = idOf(value), page = Number(req.cursor || req.page || 1), parentId = String(req.parentId || '');
      if (!Number.isInteger(page) || page < 1 || page > 100000 || !['default', 'newest'].includes(req.sort || 'default')) {
        throw Park.error('CONFIG', 'Invalid pagination parameters');
      }
      let targetId;
      if (parentId) {
        const parts = parentId.split('/');
        if (parts.length !== 2 || parts[0] !== id || !/^[1-9][0-9]{0,14}$/.test(parts[1])) throw Park.error('CONFIG', 'Invalid pagination parameters');
        targetId = Number(parts[1]);
      }
      // Recheck detail permissions every time; a gameId cached last time must not bypass this login requirement.
      const detail = await this.detail(id);
      const gameId = this.gameIds.get(id), path = '/game/' + id;
      if (currentId.test(new URL(detail.url).pathname.split('/').filter(Boolean).pop())) {
        const base = '/prod-api/api/v1/catalog/works/' + gameId + '/comments';
        const params = {pageNum: page, pageSize: 20};
        if (!targetId) params.sort = req.sort === 'newest' ? 'latest' : 'hot';
        const result = await this.resourceJson(targetId ? base + '/' + targetId + '/children' : base, {params});
        const data = result?.data;
        if (result.code !== '00000' || !Array.isArray(data?.list) || !Number.isSafeInteger(data.total) ||
            data.total < 0 || data.list.length > params.pageSize) throw fail();
        const items = data.list.map(row => {
          if (row.workId !== String(gameId) || !/^[1-9][0-9]{0,14}$/.test(row.id) ||
              (targetId && row.rootReplyId !== String(targetId)) || typeof row.content?.text !== 'string' ||
              !row.content.text.trim() || !Number.isSafeInteger(row.childCount) || row.childCount < 0) throw fail();
          return {id: id + '/' + row.id, author: {name: row.author?.nickname || '',
            avatar: Park.comments.url(row.author?.avatar, BASE) || undefined},
            body: [{type: 'text', text: row.content.text}], date: row.firstPublishedAt,
            likes: row.likeCount, replyCount: row.childCount, repliesAvailable: !targetId && row.childCount > 0,
            ...(targetId ? {parentId: id + '/' + (row.replyToId || targetId)} : {})};
        });
        const hasNext = page * params.pageSize < data.total;
        if (hasNext && !items.length) throw fail();
        return {items, page, total: data.total, hasNext, cursor: hasNext ? String(page + 1) : undefined,
          sorts: [{value: 'default', label: 'Default'}, {value: 'newest', label: 'Latest'}]};
      }
      if (targetId && page > 1) return {items: [], page, hasNext: false};
      const actions = await this.serverActions(path, ['getGameComments']);
      const response = await this.http.post(BASE + path, {readOnly: true, body: JSON.stringify([gameId, 'newest', page, ...(targetId ? [targetId] : [])]), headers: {
        'Next-Action': actions.getGameComments, Accept: 'text/x-component', 'Content-Type': 'text/plain;charset=UTF-8'}});
      if ([401, 403].includes(response.status)) throw loginRequired();
      this.http.ensureOk(response);
      const line = /(?:^|\n)1:/.exec(response.body), data = line ? valueAt(response.body, line.index + line[0].length) : null;
      if (!data || !Array.isArray(data.comments) || typeof data.hasMore !== 'boolean' || data.page !== page ||
          !Number.isSafeInteger(data.totalRootComments) || data.totalRootComments < 0) throw fail();
      const items = commentItems(data.comments, gameId, id, targetId);
      const hasNext = !targetId && data.hasMore && data.comments.length > 0;
      // total only counts root comments and replies on this page; global pagination should use totalRootComments.
      return {items, page, hasNext, cursor: hasNext ? String(page + 1) : undefined,
        total: targetId ? items.length : data.totalRootComments};
    },
    async resources(id) {
      id = idOf(id);
      if (!this.gameIds.has(id)) await this.detail(id);
      const data = await this.resourceJson('/api/game/resources', { params: { gameId: this.gameIds.get(id), status: 'approved' } });
      if (!Array.isArray(data?.data?.resources)) throw fail();
      return data.data.resources;
    },
    async resourceJson(path, options = {}) {
      const response = await this.http.request({url: BASE + path, ...options});
      if (response.status === 401 || response.status === 403) throw loginRequired();
      this.http.ensureOk(response);
      return response.json();
    },
    async gameResources(id) {
      if (this.config.nsfw) {
        const detail = await this.detail(id);
        const work = new URL(detail.url).pathname.split('/').filter(Boolean).pop();
        if (currentId.test(work)) {
          const base = '/prod-api/api/v1/catalog/works/' + work + '/resources';
          const reply = await this.resourceJson(base);
          if (reply.code !== '00000' || !Array.isArray(reply.data?.items)) throw fail();
          return reply.data.items.map(row => {
            if (![row.id, row.versionId].every(v => typeof v === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(v)) ||
                !Array.isArray(row.files) || typeof row.title !== 'string') throw fail();
            const channels = row.files.flatMap(file => {
              if (!/^[A-Za-z0-9_-]{1,64}$/.test(file.key) || !Number.isInteger(file.partCount) ||
                  file.partCount < 1 || file.partCount > 1000 || typeof file.name !== 'string') throw fail();
              return Array.from({length: file.partCount}, (_, i) => ({
                id: file.key + '.' + i, kind: file.kind === 's3' ? 'direct' : 'external',
                label: file.name + (file.partCount > 1 ? ' (' + (i + 1) + '/' + file.partCount + ')' : ''),
              }));
            });
            return {id: 'v1.' + row.id + '.' + row.versionId, title: row.title, version: row.resourceVersion || '',
              size: row.size || '', platforms: row.platforms || [], languages: row.languages || [],
              notes: row.description || '', testStatus: row.tested === 'tested' ? 'tested' : 'unknown', channels};
          });
        }
      }
      return Promise.all((await this.resources(id)).map(async r => ({ id: String(r.id), title: r.name || '', version: r.version || '', size: r.size || '',
        platforms: r.platforms || [], languages: r.language || [], notes: r.remark || '', status: 'valid',
        testStatus: r.tested === 'tested' ? 'tested' : 'untested',
        channels: (await Promise.all((r.urls || []).map(async (u, i) => {
          const entry = channel(u, i, r.linkSizes?.[i]);
          if (!entry) return null;
          const parsed = new URL(u);
          entry.id = await Park.crypto.sha256Hex(parsed.origin + parsed.pathname);
          return entry;
        }))).filter(Boolean) })));
    },
    async resolveGameResource(id, resourceId, channelId) {
      if (String(resourceId).startsWith('v1.')) {
        const resources = await this.gameResources(id);
        const resource = resources.find(row => row.id === resourceId);
        const selected = resource?.channels.find(row => row.id === channelId);
        if (!selected) throw fail();
        const work = this.gameIds.get(id);
        if (!Number.isSafeInteger(work) || work < 1) throw fail();
        const [, resourceKey, version] = resourceId.split('.');
        const [file, index] = channelId.split('.');
        const path = '/prod-api/api/v1/catalog/works/' + work + '/resources/' + resourceKey +
          '/versions/' + version + '/files/' + file + '/claim';
        const reply = await this.resourceJson(path, {method: 'POST'});
        if (reply.code !== '00000' || !Array.isArray(reply.data?.parts)) throw fail();
        const part = reply.data.parts[Number(index)];
        const target = part?.url && channel(part.url, index);
        if (!target || target.kind !== selected.kind || !part.url.startsWith('https://')) throw fail();
        return {kind: target.kind, url: part.url, filename: target.kind === 'direct' ? target.label : '',
          extractionCode: reply.data.extractionCode || ''};
      }
      const resource = (await this.resources(id)).find(r => String(r.id) === String(resourceId));
      if (!resource || !/^[a-f0-9]{64}$/.test(channelId)) throw fail();
      let index = -1;
      for (let i = 0; i < (resource.urls || []).length; i++) {
        const parsed = new URL(resource.urls[i]);
        if (await Park.crypto.sha256Hex(parsed.origin + parsed.pathname) === channelId) { index = i; break; }
      }
      if (index < 0) throw fail();
      const original = channel(resource.urls?.[index], index);
      if (!original) throw fail();
      const result = await this.resourceJson('/api/game/resource/' + encodeURIComponent(resourceId) + '/download', { method: 'POST' });
      const resolved = result?.data?.resource;
      if (!Array.isArray(resolved?.urls) || !resolved.urls.length) throw Park.error('LOGIN_REQUIRED', 'Invalid game resource or download response. Check access on the original site and retry.');
      const identity = linkIdentity(resource.urls[index]);
      const matches = resolved.urls.filter(u => linkIdentity(u) === identity);
      if (!identity || matches.length !== 1) throw fail();
      const url = matches[0];
      const target = channel(url, index);
      if (!target || target.kind !== original.kind) throw fail();
      return { url, kind: target.kind, filename: original.kind === 'direct' ? original.label : '',
        extractionCode: resolved.code || resource.code || '', archivePassword: resolved.unzipCode || resource.unzipCode || 'galgamex.com' };
    },
  });
})();

// This plugin declares its own update subscription dimensions and keeps the existing browse entries.
Park.enableUpdateSubscriptions(Park.__pending, {"dimensions":[{"key":"search","label":"Search keyword","hint":"Enter a work, author or topic keyword"}]});

/* KUN's public API. Resource download counters are touched only on a user click. */
(function () {
  const BASE = 'https://www.kungal.com', API = BASE + '/api/v1';
  const choices = rows => [{value: '', label: 'All'}, ...rows.map(([value, label]) => ({value, label}))];
  const filters = [
    {key: 'gameType', label: 'Type', default: '', values: choices([['ba_saku', 'Nukige'], ['plot', 'Story'], ['moe', 'Moe'], ['daily', 'Slice of Life'], ['uncategorized', 'Uncategorized']])},
    {key: 'platform', label: 'Platform', default: '', values: choices([['win', 'Windows'], ['and', 'Android'], ['ios', 'iOS'], ['mac', 'macOS'], ['lin', 'Linux'], ['web', 'Web'], ['mob', 'Mobile'], ['swi', 'Nintendo Switch'], ['sw2', 'Nintendo Switch 2'], ['n3d', 'Nintendo 3DS'], ['nds', 'Nintendo DS'], ['wii', 'Wii'], ['wiu', 'Wii U'], ['gba', 'Game Boy Advance'], ['gbc', 'Game Boy Color'], ['nes', 'Famicom'], ['sfc', 'Super Famicom'], ['ps1', 'PlayStation'], ['ps2', 'PlayStation 2'], ['ps3', 'PlayStation 3'], ['ps4', 'PlayStation 4'], ['ps5', 'PlayStation 5'], ['psp', 'PlayStation Portable'], ['psv', 'PlayStation Vita'], ['xb1', 'Xbox'], ['xb3', 'Xbox 360'], ['xbo', 'Xbox One'], ['xxs', 'Xbox Series X/S'], ['sat', 'Saturn'], ['smd', 'Mega Drive'], ['scd', 'Mega-CD'], ['drc', 'Dreamcast'], ['pce', 'PC Engine'], ['pcf', 'PC-FX'], ['tdo', '3DO'], ['p88', 'PC-88'], ['p98', 'PC-98'], ['x1s', 'Sharp X1'], ['x68', 'Sharp X68000'], ['fm7', 'FM-7'], ['fm8', 'FM-8'], ['fmt', 'FM Towns'], ['msx', 'MSX'], ['dos', 'DOS'], ['dvd', 'DVD'], ['bdp', 'Blu-ray'], ['vnd', 'VNDS'], ['oth', 'Other']])},
    {key: 'language', label: 'Language', default: '', values: choices([['zh-cn', 'Simplified Chinese'], ['zh-tw', 'Traditional Chinese'], ['ja-jp', 'Japanese'], ['en-us', 'English'], ['other', 'Other']])},
  ];
  function selected(values = {}) {
    for (const option of filters) if (!option.values.some(v => v.value === String(values[option.key] || ''))) throw Park.error('CONFIG', 'Invalid filter parameters');
    return {game_type: values.gameType || undefined, resource_platforms: values.platform || undefined,
      resource_languages: values.language || undefined};
  }
  const fail = () => Park.error('PARSE', 'The game site returned invalid data');
  const idOf = value => { const id = String(value); if (!/^[1-9]\d{0,11}$/.test(id)) throw fail(); return id; };
  const localized = v => v?.localized?.['zh-Hans']?.value || v?.display_name || '';
  const item = w => ({ id: String(w.id), title: localized(w), subtitle: (w.aliases || []).join(' / '),
    cover: w.cover?.url || '', coverAspect: w.cover?.width && w.cover?.height ? w.cover.width / w.cover.height : 0.67,
    rating: w.rating_score, views: w.view_count, likes: w.like_count, uploaded: w.resource_updated_at,
    mediaKind: 'game', contentDomain: 'game', contentRating: w.content_rating || 'unknown', isNsfw: !!w.is_nsfw,
    coverRating: w.cover?.sexual || 'unknown', tags: (w.tags || []).map(localized) });
  const text = document => {
    if (!document) return '';
    if (document.object === 'text') return document.value || '';
    const children = (document.children || []).map(text).join(document.object === 'document' ? '\n\n' : '');
    return children || document.value || '';
  };
  Park.register({
    key: 'kungal', name: 'KUN Galgame', version: '0.0.13', minAppVersion: '0.9.2', type: 'game', category: 'game', color: '#6FA7DF',
    description: 'Game rankings, search and community resources', homepage: BASE, language: 'multi',
    domains: ['kungal.com', 'image.kungal.iloveren.link'], network: { mode: 'native', vpnHint: true },
    linkPatterns: ['https?://(?:www\\.)?kungal\\.com/(?:galgame|works)/(\\d+)'], idPattern: '^(\\d+)$', idExample: '1408',
    defaultFeed: 'ranking', feeds: [{ key: 'ranking', label: 'Popular this week', options: filters }, { key: 'latest', label: 'Resource updates', options: filters }],
    searchFilters: [
      ...filters.filter(option => option.key !== 'gameType'),
      {key: 'sort', label: 'Sort', default: '', values: choices([
        ['popularity_desc','Popular'], ['updated_desc','Recently updated'], ['released_desc','Release date (newest first)'], ['released_asc','Release date (oldest first)'],
      ])},
    ],
    settings: [{ key: 'nsfw', type: 'switch', label: 'Show NSFW content', default: true }],
    async list(path, params, matches) {
      const page = Number(params.page || 1), limit = 24;
      const result = await this.http.json(API + path, { params: { ...params, page, limit, include_nsfw: !!this.config.nsfw } });
      if (!Array.isArray(result.items)) throw fail();
      return { items: (matches ? result.items.filter(matches) : result.items).map(item), page, total: matches ? undefined : result.total, hasNext: page * limit < result.total };
    },
    async feed(key, { page = 1, options = {} } = {}) {
      if (!['ranking', 'latest'].includes(key)) throw Park.error('CONFIG', 'Unknown list');
      return this.list('/works', { page, ...selected(options), resource_type: 'game', sort: key === 'ranking' ? 'view_7d_desc' : 'resource_updated_desc' });
    },
    async search({ keyword, page = 1, filters = {} }) {
      if (!String(keyword || '').trim()) return this.feed('latest', { page, options: filters });
      const {resource_platforms: platform, resource_languages: language} = selected(filters);
      const matches = platform || language ? work =>
        (!platform || work.resource_platforms?.includes(platform)) &&
        (!language || work.resource_languages?.includes(language)) : null;
      const sort = filters.sort || 'relevance_desc';
      if (!['relevance_desc','popularity_desc','updated_desc','released_desc','released_asc'].includes(sort)) throw Park.error('CONFIG', 'Invalid filter parameters');
      return this.list('/search/works', { q: String(keyword), page, sort, resource_type: 'game' }, matches);
    },
    commentBody(document, depth = 0) {
      if (!document || depth > 8) return [];
      if (document.object === 'text') return Park.comments.text(document.value || '');
      if (document.object === 'image') {
        const url = Park.comments.url(document.url || document.image?.url, BASE);
        return url ? [{type: 'image', url, text: String(document.alt || '')}] : [];
      }
      if (document.object === 'mention') return Park.comments.text(document.mentioned_user?.name ? '@' + document.mentioned_user.name : '');
      const parts = (document.children || []).flatMap(child => this.commentBody(child, depth + 1));
      if (document.object === 'paragraph' && parts.length) parts.push({type: 'text', text: '\n'});
      return parts;
    },
    async comments(value, req = {}) {
      const id = idOf(value);
      // The public wall stream already includes replies; preserve their parent IDs.
      // No independent reply endpoint has been verified.
      if (req.parentId) throw Park.error('UNSUPPORTED', 'Comments are unavailable for this content');
      if (Number(req.page) > 1 && !req.cursor) throw Park.error('CONFIG', 'Invalid pagination link');
      const data = await this.http.json(API + '/wall-comments', {params: {
        subject_type: 'galgame', subject_id: id, limit: 20, cursor: req.cursor || undefined,
      }});
      if (!Array.isArray(data.items)) throw Park.error('PARSE', 'Invalid comment data');
      const items = data.items.map(c => {
        if (!c.id || String(c.subject_id) !== id || c.subject_type !== 'galgame') throw Park.error('PARSE', 'Invalid comment data');
        return {id: String(c.id), author: {name: String(c.author?.name || ''), avatar: c.author?.avatar?.url},
          body: this.commentBody(c.content), date: c.created_at, likes: Number(c.like_count) || 0,
          parentId: c.parent_comment_id || undefined};
      }).filter(c => c.body.length);
      return {items, hasNext: !!data.next_cursor, cursor: data.next_cursor || null};
    },
    async detail(id) {
      id = idOf(id);
      const w = await this.http.json(API + '/works/' + id);
      if (String(w.id) !== id) throw fail();
      const intros = w.intros || [];
      return { ...item(w), url: BASE + '/galgame/' + id, authors: w.maker ? [localized(w.maker)] : [],
        description: (intros.find(i => i.locale === 'zh-Hans') || intros[0])?.value || '',
        tags: [{ namespace: 'tags', label: 'Tags', tags: (w.tags || []).map(t => ({ name: localized(t), keyword: localized(t) })) }] };
    },
    async resourceRows(id) {
      const rows = [], seen = new Set(); let page = 1;
      while (true) {
        const result = await this.http.json(API + '/works/' + idOf(id) + '/resources', { params: { page, limit: 50 } });
        if (!Array.isArray(result.items) || !Number.isInteger(result.total) || result.total < 0) throw fail();
        for (const row of result.items) {
          const key = String(row.id);
          if (seen.has(key)) throw fail();
          seen.add(key);
        }
        rows.push(...result.items);
        if (rows.length >= result.total) break;
        if (!result.items.length) throw fail();
        page++;
      }
      return rows.filter(r => r.resource_type === 'game');
    },
    async gameResources(id) {
      return (await this.resourceRows(id)).map(r => ({ id: String(r.id), title: r.title || '', version: r.version_label || '',
        size: r.size || '', platforms: r.resource_platforms || [], languages: r.resource_languages || [],
        notes: text(r.content), status: r.state || 'unknown', testStatus: 'unknown',
        channels: [{ id: 'links', kind: 'external', label: (r.provider_names || []).join(' / ') || 'Cloud resources' }] }));
    },
    async resolveGameResource(id, resourceId, channelId) {
      if (channelId !== 'links' || !(await this.resourceRows(id)).some(r => String(r.id) === String(resourceId))) throw fail();
      const result = await this.http.json(API + '/galgame-resources/' + idOf(resourceId) + '/downloads', { method: 'POST' });
      const urls = result.download_urls;
      if (!Array.isArray(urls) || !urls.length || urls.some(u => typeof u !== 'string')) throw fail();
      // Multiple links are returned together after the click; never discard mirrors or archive parts.
      return { url: urls[0], urls, kind: 'external', extractionCode: result.extraction_code || '', archivePassword: result.archive_password || '' };
    },
  });
})();

// This plugin declares its own update subscription dimensions and keeps the existing browse entries.
Park.enableUpdateSubscriptions(Park.__pending, {"dimensions":[{"key":"search","label":"Search keyword","hint":"Enter a work, author or topic keyword"}]});

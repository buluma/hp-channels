/* 69story: only read same-site novels, with body text separated from ads. */
Park.register({
  i18n: {
    "en": { "都市生活": "City life"},
  },
  key: 'story69', name: '69story', version: '0.0.11', minAppVersion: '0.9.2', type: 'novel', category: 'novel',
  language: 'zh-Hant', color: '#D56A74', homepage: 'https://69story.com',
  description: 'Chinese short stories with latest and category browsing; no working site search',
  domains: ['69story.com'], network: {mode: 'native', vpnHint: true},
  defaultFeed: 'latest', feeds: [{key: 'latest', label: 'Latest'}, {key: 'categories', label: 'Categories', options: [{key: 'category', label: 'Categories', type: 'select', default: '', dynamic: true, values: []}]}],
  linkPatterns: ['69story\\.com/article/(\\d+)-'], idPattern: '^\\d{1,12}$',
  BASE: 'https://69story.com',
  idValue(value) {
    if (!/^\d{1,12}$/.test(String(value))) throw Park.error('NOT_FOUND', 'Invalid work ID');
    return String(value);
  },
  siteUrl(value) {
    if (typeof value !== 'string' || !value.trim()) return null;
    try { const u = new URL(value, this.BASE); return u.origin === this.BASE && !u.username && !u.password && !u.hash ? u : null; }
    catch (_) { return null; }
  },
  async page(url) {
    if (!this.siteUrl(url)) throw Park.error('CONFIG', 'Invalid site link');
    const r = this.http.ensureOk(await this.http.get(url));
    if (!this.siteUrl(r.url || url)) throw Park.error('BLOCKED', 'Confirm access in the browser before visiting this site');
    return {doc: Park.html.parse(r.body), url: r.url || url};
  },
  cards(doc, rows = 'main tr[id^="post-"]') {
    const items = [], seen = new Set();
    for (const row of doc.querySelectorAll(rows)) {
      const a = row.querySelector('td.entry-content a[rel="bookmark"]'), u = a && this.siteUrl(a.getAttribute('href'));
      const m = u && /^\/article\/(\d{1,12})-[^/]+\.html$/.exec(u.pathname), rawTitle = Park.html.text(a);
      const category = Park.html.text(row.querySelector('.entry-header small a')),
        title = rawTitle.replace(/\s*\/\s*[^/]*成人(?:小說|小说|文學|文学)\s*$/, '').trim();
      if (!m || !title || seen.has(m[1])) continue;
      seen.add(m[1]); items.push({id: m[1], title, subtitle: '', authors: [], category, tags: [], uploaded: '', url: u.href, cover: '', mediaKind: 'novel', language: 'zh-Hant'});
    }
    return items;
  },
  async feed(key, req) {
    if (!this.feeds.some(x => x.key === key)) throw Park.error('CONFIG', 'Unknown list');
    const page = Math.max(1, Math.floor(Number(req.page) || 1));
    const category = key === 'categories' ? String(req.options?.category || '') : '';
    if (category && !/^(?:wife|school|family|bdsm-abuse|sex-in-the-city)$/.test(category)) throw Park.error('CONFIG', 'Invalid category');
    const base = category ? '/' + category : '';
    const {doc} = await this.page(this.BASE + base + (page > 1 ? '/page/' + page + '/' : '/'));
    const items = this.cards(doc);
    const nextPath = base + '/page/' + (page + 1) + '/';
    const hasNext = [...doc.querySelectorAll('a[href]')].some(a => this.siteUrl(a.getAttribute('href'))?.pathname.replace(/\/$/, '') === nextPath.replace(/\/$/, ''));
    return {items, page, hasNext};
  },
  async filterOptions(req) {
    if (req.scope !== 'feed' || req.feed !== 'categories' || req.filter !== 'category') return [];
    const {doc} = await this.page(this.BASE), options = [{value: '', label: 'All'}], seen = new Set();
    for (const a of doc.querySelectorAll('a[href]')) {
      const u = this.siteUrl(a.getAttribute('href')), m = u && /^\/(wife|school|family|bdsm-abuse|sex-in-the-city)\/?$/.exec(u.pathname);
      if (!m || seen.has(m[1])) continue;
      seen.add(m[1]); options.push({value: m[1], label: Park.html.text(a)});
    }
    if (!seen.size) throw Park.error('PARSE', 'No categories found');
    return options;
  },
  async detail(value) {
    const id = this.idValue(value), {doc, url} = await this.page(this.BASE + '/?p=' + id);
    const article = doc.querySelector('article#post-' + id), title = Park.html.text(article?.querySelector('h1'));
    if (!article || !title) throw Park.error('NOT_FOUND', 'Novel not found');
    const tags = [...article.querySelectorAll('a[rel="tag"]')].map(a => ({name: Park.html.text(a)})).filter(x => x.name);
    return {id, title, url, cover: '', mediaKind: 'novel', language: 'zh-Hant', chapters: null, authors: [], tags,
      related: this.cards(doc, '#related-entries tr[id^="post-"]').filter(x => x.id !== id)};
  },
  paragraphs(doc, id) {
    const body = doc.querySelector('article#post-' + this.idValue(id) + ' > div.entry-content');
    if (!body) throw Park.error('PARSE', 'Novel text is empty or restricted');
    for (const ad of body.querySelectorAll('script,style,iframe,ins,div')) ad.remove();
    const paragraphs = Park.html.paragraphs(body);
    if (!paragraphs.length) throw Park.error('PARSE', 'Novel text is empty or restricted');
    return paragraphs;
  },
  async textChapter(value, chapterId) {
    const id = this.idValue(value);
    if (chapterId && chapterId !== '_' && chapterId !== id) throw Park.error('NOT_FOUND', 'Invalid chapter ID');
    const {doc} = await this.page(this.BASE + '/?p=' + id);
    return {paragraphs: this.paragraphs(doc, id)};
  },
});

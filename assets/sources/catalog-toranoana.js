Park.register({
  key: 'catalog-toranoana', name: 'Toranoana', version: '0.0.8', minAppVersion: '0.10.8',
  type: 'comic', category: 'doujin', metadataOnly: true,
  description: 'Rankings and work information', homepage: 'https://ec.toranoana.jp/',
  domains: ['toranoana.jp'], network: { vpnHint: true, headers: { 'Accept-Encoding': 'gzip' } },
  imageHeaders: { Referer: 'https://ec.toranoana.jp/' },
  defaultFeed: 'catalog',
  feeds: [{key: 'catalog', label: 'All', options: [
    {key: 'category', label: 'Categories', dynamic: true, default: ''},
    {key: 'sort', label: 'Sort', dynamic: true, default: '1'},
  ]}],
  searchFilters: [
    {key: 'category', label: 'Categories', dynamic: true, default: ''},
    {key: 'sort', label: 'Sort', dynamic: true, default: '1'},
  ],
  // The list page writes one empty placeholder per result page, over 66,000 for the full catalog.
  // Nothing reads them, and parsing them alone can use up the feed's time budget.
  listDocument(body) {
    return Park.html.parse(body.replace(/<div class="pageList" data-pageNo="\d+"><\/div>\s*/g, ''));
  },
  async filterOptions(req) {
    const doc = this.listDocument(await this.http.text(`${this.homepage}tora_r/ec/app/catalog/list`));
    if (req.filter === 'sort') {
      const values = [...doc.querySelectorAll('#catalogListSortTypePc option[value]')]
        .map(el => ({value: el.getAttribute('value'), label: Park.html.text(el)}));
      if (!values.length) throw Park.error('PARSE', 'Invalid dynamic filter options');
      return values;
    }
    if (req.filter !== 'category') throw Park.error('CONFIG', 'Invalid filter parameters');
    const values = new Map([['', {value: '', label: 'All'}]]);
    for (const option of doc.querySelectorAll('select option[value^="searchDisplay="]')) {
      const value = option.getAttribute('value'), label = Park.html.text(option);
      const params = new URLSearchParams(value);
      if ([...params.keys()].some(key => !['searchDisplay', 'searchCategoryCode', 'searchChildrenCategoryCode'].includes(key))) continue;
      if (value !== 'searchDisplay=0' && label) values.set(value, {value, label});
    }
    if (values.size < 2) throw Park.error('PARSE', 'Invalid dynamic filter options');
    return [...values.values()];
  },
  async browse(keyword, req = {}) {
    const page = Math.max(1, Number(req.page) || 1), filters = req.filters || req.options || {};
    const url = new URL('tora_r/ec/app/catalog/list', this.homepage);
    url.searchParams.set('currentPage', page);
    url.searchParams.set('catalogListSortType', filters.sort || '1');
    if (keyword) url.searchParams.set('searchWord', keyword);
    for (const [key, value] of new URLSearchParams(filters.category || '')) {
      if (!['searchDisplay', 'searchCategoryCode', 'searchChildrenCategoryCode'].includes(key)) throw Park.error('CONFIG', 'Invalid filter parameters');
      url.searchParams.set(key, value);
    }
    const response = await this.http.get(url.href), doc = this.listDocument(response.body);
    if (response.status === 404 && Park.html.text(doc.querySelector('.errorMessage')) === '条件に一致する商品は見つかりませんでした。') return {items: [], page, hasNext: false};
    this.http.ensureOk(response);
    const seen = new Set();
    const items = [...doc.querySelectorAll('.product-list-title a[href]')].map(a => {
      const link = Park.url.parse(a.getAttribute('href'), this.homepage, this.domains);
      const id = link?.pathname.match(/^\/tora_r\/ec\/item\/(\d{12})\/$/)?.[1];
      if (!id || seen.has(id)) return null;
      seen.add(id);
      const row = a.closest('.product-list-item'), image = row?.querySelector('.product-list-img img');
      return {id, code: id, workCode: id, title: Park.html.text(a), url: link.href,
        cover: image?.getAttribute('data-src') || image?.getAttribute('src') || ''};
    }).filter(Boolean);
    if (!items.length) throw Park.error('PARSE', 'Invalid work information');
    const maxPage=Number(doc.querySelector('#pager')?.getAttribute('data-maxPage') || doc.querySelector('#pager')?.getAttribute('data-maxpage'));
    const hasNext = page < maxPage || [...doc.querySelectorAll('link[rel="next"][href], a[href]')].some(a => {
      const link = Park.url.parse(a.getAttribute('href'), this.homepage, this.domains);
      return link?.pathname === url.pathname && Number(link.searchParams.get('currentPage')) === page + 1;
    });
    return {items, page, hasNext};
  },
  async feed(_, req) { return this.browse('', req); },
  async search(req) { return this.browse(req.keyword, req); },
  rankings: [{ key: 'doujin', label: 'Doujinshi', category: 'doujin', section: 'market', metric: 'Official sales ranking',
    options: [{ key: 'period', label: 'Period', default: 'weekly', values: [
      { value: 'daily', label: 'Daily' }, { value: 'weekly', label: 'Weekly' }, { value: 'monthly', label: 'Monthly' },
    ] }],
  }],

  async metadataSearch(keyword) {
    if (!String(keyword || '').trim()) throw Park.error('CONFIG', 'Enter a keyword');
    return (await this.browse(keyword, {page: 1})).items;
  },
  async metadataDetail(value, context = {}) {
    const id = String(value);
    if (!/^\d{12}$/.test(id)) throw Park.error('NOT_FOUND', 'Invalid work ID');
    let url = `${this.homepage}tora_r/ec/item/${id}/`;
    if (context.url) {
      const supplied = Park.url.parse(context.url, this.homepage, this.domains);
      const expected = new URL(url);
      if (!supplied || !supplied.pathname.includes(id) ||
          supplied.pathname !== expected.pathname) throw Park.error('CONFIG', 'Invalid work ID');
      url = supplied.href;
    }
    const response = await this.http.get(url, {});
    this.http.ensureOk(response);
    const doc = Park.html.parse(response.body);
    const meta = key => doc.querySelector(`meta[property="${key}"]`)?.getAttribute('content') || '';
    const text = selector => selector ? Park.html.text(doc.querySelector(selector)) : '';
    const title = text(".product-detail-desc-title");
    if (!title) {
      if (/age[_-]?(?:check|verify)|年齢認証|年齢確認/i.test(response.url + response.body.slice(0, 20000))) {
        throw Park.error('CONFIRM_REQUIRED', 'Site verification is still pending', { url });
      }
      throw Park.error('PARSE', 'Invalid work information');
    }
    const image = value => {
      if (!value) return '';
      try { const u = new URL(value, url); return u.protocol === 'https:' && !u.username && !u.password && !u.port ? u.href : ''; }
      catch (_) { return ''; }
    };
    const fields = {};
    for (const row of doc.querySelectorAll(".product-detail-spec-table tr")) {
      const label = Park.html.text(row.querySelector('th')).replace(/[:：\s]/g, '');
      const value = Park.html.text(row.querySelector('td'));
      if (label && value) fields[label] = value;
    }
    const field = pattern => Object.entries(fields).find(([key]) => pattern.test(key))?.[1] || '';
    return { id, code: id, title, url, cover: image(doc.querySelector('.product-detail-image-thumb-item')?.getAttribute('data-src')),
      description: text(".product-detail-comment") || meta('og:description'),
      studio: field(/サークル名/), releaseDate: field(/発行日/),
      authors: field(/作者|作家|著者/) ? [field(/作者|作家|著者/)] : [],
      duration: field(/収録時間|再生時間|長度|时长/),
      series: field(/シリーズ|系列/),
      actors: [...new Set([...doc.querySelectorAll(".detail_data a[href*=\"actor\"], main a[href*=\"/actor/\"]")].map(Park.html.text).filter(Boolean))],
      tags: [...new Set([...doc.querySelectorAll(".product-detail-spec-table a[href*=\"/genre/\"]")].map(Park.html.text).filter(Boolean))],
      images: [...new Set(([...doc.querySelectorAll('.product-detail-image-thumb-item[data-src]')].map(e => e.getAttribute('data-src'))).map(image).filter(Boolean))].slice(0, 100) };
  },
  async ranking(_, req) {
    if (Number(req.page) > 1) return { items: [], page: Number(req.page), hasNext: false };
    const doc = Park.html.parse(await this.http.text(`${this.homepage}tora_r/ec/cot/ranking/${req.options?.period || 'weekly'}/all/`));
    const items = [...doc.querySelectorAll('.product-list-item')].map((row) => {
      const a = row.querySelector('.product-list-title a[href]'), href = a?.getAttribute('href') || '';
      const id = /^\/tora_r\/ec\/item\/(\d{12})\/$/.exec(href)?.[1];
      const rank = Number(Park.html.text(row.querySelector('.ranking-no')).match(/\d+/)?.[0]);
      if (!id || !rank) return null;
      const image = row.querySelector('.product-list-img img');
      return { id, rank, title: Park.html.text(a), keyword: Park.html.text(a),
        subtitle: Park.html.text(row.querySelector('.product-list-name')),
        cover: image?.getAttribute('data-src') || image?.getAttribute('src') || '',
        url: new URL(href, this.homepage).href };
    }).filter(Boolean);
    if (!items.length) throw Park.error('PARSE', 'Could not parse the ranking');
    return { items, page: 1, hasNext: false };
  },
});

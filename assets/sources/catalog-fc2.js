Park.register({
  key: 'catalog-fc2', name: 'FC2', version: '0.0.16', minAppVersion: '0.11.0',
  type: 'video', category: 'jav', metadataOnly: true,
  description: 'Rankings and work information', homepage: 'https://adult.contents.fc2.com/',
  domains: ['fc2.com'],
  network: { mode: 'browser', origin: 'https://adult.contents.fc2.com', vpnHint: true,
    confirmation: { selector: '[data-modal="agecheck"][aria-hidden="false"]',
      readySelector: '[data-form="search"], form[action="/search/"], .items_article_headerInfo, .items_article_MainitemNameTitle',
      requiredCookies: ['wei6H'],
      auto: { clickSelector: '[data-modal="agecheck"] [data-button="yes"]' },
      message: 'Automatic age confirmation did not complete. Please try again.' },
  },
  account: {
    type: 'cookies', title: 'Sign in', required: false, fields: [],
    loginUrl: 'https://adult.contents.fc2.com/lk/services/id/login',
    cookieUrl: 'https://adult.contents.fc2.com/',
    async login(values) {
      await this.cookies.set(this.homepage, values);
      const state=await this.account.status.call(this);
      if (!state.loggedIn) throw Park.error('LOGIN_REQUIRED','Sign in first');
      return {name:state.name};
    },
    async logout() { await this.cookies.clear(this.homepage); },
    async status() {
      const doc=Park.html.parse(await this.http.text(this.homepage+'ranking/article/weekly'));
      if (doc.querySelector('a[data-tag="login"]')) return {loggedIn:false};
      const logout=doc.querySelector('a[href*="/logout"], a[data-tag="logout"]');
      if (!logout) throw Park.error('PARSE','Unable to verify account status');
      return {loggedIn:true,name:''};
    },
  },
  defaultFeed: 'sales',
  feeds: [{key:'sales',label:'Official sales ranking',options:[{key:'period',label:'Period',default:'weekly',values:[
    {value:'realtime',label:'Real time'},{value:'daily',label:'Daily'},{value:'weekly',label:'Weekly'},
    {value:'monthly',label:'Monthly'},{value:'yearly',label:'Yearly'},
  ]}]}],
  searchFilters: [{key:'type',label:'Type',default:'',dynamic:true}],
  async filterOptions(req) {
    if (req.filter!=='type') throw Park.error('CONFIG','Invalid filter parameters');
    const doc=Park.html.parse(await this.http.text(this.homepage+'ranking/article/weekly'));
    const values=[...doc.querySelectorAll('form[action="/search/"] select[name="type"] option[value]')]
      .map(e=>({value:e.getAttribute('value'),label:Park.html.text(e)}));
    if (!values.length) throw Park.error('PARSE','Invalid dynamic filter options');
    return values;
  },
  async feed(_,req) {
    const page=await this.ranking('sales',req);
    return {...page,items:page.items.map(item=>({...item,workCode:item.keyword}))};
  },
  async contentPage(url) {
    // Search, detail and comments may redirect to the account entry first. Detect the redirect directly to avoid opening the subsequent sign-in flow.
    let current=url;
    for (let hop=0;hop<=5;hop++) {
      const response=await this.http.get(current,{mode:'native',followRedirects:false});
      if (![301,302,303,307,308].includes(response.status)) {
        this.http.ensureOk(response);
        return response;
      }
      const location=response.headers?.location || response.headers?.Location;
      const target=location && Park.url.parse(location,current,this.domains);
      if (!target || target.protocol!=='https:') throw Park.error('BLOCKED','Access restricted');
      if (target.origin+target.pathname===this.account.loginUrl ||
          (target.hostname==='fc2.com' && /\/login\.php$/.test(target.pathname))) {
        throw Park.error('LOGIN_REQUIRED','Sign in first');
      }
      if (target.origin!==new URL(this.homepage).origin) throw Park.error('BLOCKED','Access restricted');
      current=target.href;
    }
    throw Park.error('NETWORK',"Couldn't load");
  },
  async search(req) {
    const page=Math.max(1,Number(req.page)||1),url=new URL('search/',this.homepage);
    url.searchParams.set('q',String(req.keyword||'').trim());url.searchParams.set('page',page);
    if (req.filters?.type) url.searchParams.set('type',req.filters.type);
    const response=await this.contentPage(url.href),doc=Park.html.parse(response.body),seen=new Set();
    const items=[...doc.querySelectorAll('a[href*="/article/"],a[href*="/article_search.php?id="]')].map(a=>{
      const link=Park.url.parse(a.getAttribute('href'),this.homepage,this.domains);
      if (link?.hostname!=='adult.contents.fc2.com') return null;
      const id=link.pathname.match(/^\/article\/(\d{2,9})\/$/)?.[1] || (link.pathname==='/article_search.php'?link.searchParams.get('id'):'');
      if (!/^\d{2,9}$/.test(id||'') || seen.has(id)) return null;
      const img=a.querySelector('img'),title=Park.html.text(a.querySelector('h3,h4')) || img?.getAttribute('alt') || Park.html.text(a);
      if (!title) return null;seen.add(id);
      const image=img?.getAttribute('data-src') || img?.getAttribute('src');
      return {id,code:'FC2-PPV-'+id,workCode:'FC2-PPV-'+id,title,cover:image?new URL(image,this.homepage).href:'',url:this.homepage+'article/'+id+'/'};
    }).filter(Boolean);
    if (!items.length && !/検索結果[\s\S]{0,40}0件|没有找到|該当する商品はありません/.test(Park.html.text(doc.body))) throw Park.error('PARSE','Invalid work information');
    const hasNext=[...doc.querySelectorAll('a[href]')].some(a=>{
      const u=Park.url.parse(a.getAttribute('href'),this.homepage,this.domains);
      return u?.pathname===url.pathname && u.searchParams.get('q')===req.keyword && Number(u.searchParams.get('page'))===page+1;
    });
    return {items,page,hasNext};
  },
  async metadataSearch(keyword) {return (await this.search({keyword,page:1})).items;},
  rankings: [{ key: 'sales', label: 'FC2', category: 'jav', section: 'market', metric: 'Official sales ranking',
    options: [{ key: 'period', label: 'Period', default: 'weekly', values: [
      { value: 'realtime', label: 'Real time' }, { value: 'daily', label: 'Daily' },
      { value: 'weekly', label: 'Weekly' }, { value: 'monthly', label: 'Monthly' },
      { value: 'yearly', label: 'Yearly' },
    ] }],
  }, { key: 'sellers', label: 'Seller rankings', kind: 'seller', category: 'jav', section: 'market', metric: 'Official seller ranking',
    options: [{ key: 'period', label: 'Period', default: 'monthly', values: [
      { value: 'monthly', label: 'Last month' }, { value: 'yearly', label: 'Yearly' },
    ] }],
  }],
  async comments(value, req = {}) {
    const id = String(value);
    if (req.context?.board === 'sellers' || req.parentId) throw Park.error('UNSUPPORTED', 'Comments are unavailable for this content');
    if (!/^\d{2,9}$/.test(id)) throw Park.error('NOT_FOUND', 'Invalid work ID');
    // The public server currently repeats its first page even when page=2 is requested.
    if (Number(req.page) > 1) return {items: [], hasNext: false};
    const url = this.homepage + 'article/' + id + '/review', doc = Park.html.parse((await this.contentPage(url)).body);
    if (!doc.querySelector('.items_comment_reviewComp')) throw Park.error('PARSE', 'Invalid comment data');
    const items = [...doc.querySelectorAll('.userIdreview')].map(author => {
      const row = author.closest('ul'), reviewer = row?.querySelector('[data-reviewer-id]')?.getAttribute('data-reviewer-id');
      const content = row?.children[0]?.cloneNode(true);
      if (!content || !/^\d+$/.test(reviewer || '')) throw Park.error('PARSE', 'Invalid comment data');
      // Rating-only reviews have an explicit empty-title placeholder; do not display it as a comment.
      for (const empty of content.querySelectorAll('.items_comment_notTitle')) empty.remove();
      const body = Park.comments.html(content.innerHTML, url);
      if (!body.length) return null;
      const star = row.querySelector('[class^="items_comment_Star"][class$="1"], [class^="items_comment_Star"][class$="2"], [class^="items_comment_Star"][class$="3"], [class^="items_comment_Star"][class$="4"], [class^="items_comment_Star"][class$="5"]');
      return {id: id + ':' + reviewer, author: {name: Park.html.text(author)}, body,
        date: Park.html.text(row.querySelector('.userDatareview')), rating: Number(star?.className.match(/(\d)$/)?.[1]) || undefined};
    }).filter(Boolean);
    return {items, hasNext: false};
  },

  async metadataDetail(value, context = {}) {
    const id = String(value);
    if (!/^\d{2,9}$/.test(id)) throw Park.error('NOT_FOUND', 'Invalid work ID');
    let url = `${this.homepage}article/${id}/`;
    if (context.url) {
      const supplied = Park.url.parse(context.url, this.homepage, this.domains);
      const expected = new URL(url);
      if (!supplied || !supplied.pathname.includes(id) ||
          supplied.pathname !== expected.pathname) throw Park.error('CONFIG', 'Invalid work ID');
      url = supplied.href;
    }
    const response = await this.contentPage(url);
    this.http.ensureOk(response);
    const doc = Park.html.parse(response.body);
    const meta = key => doc.querySelector(`meta[property="${key}"]`)?.getAttribute('content') || '';
    const text = selector => selector ? Park.html.text(doc.querySelector(selector)) : '';
    const title = text(".items_article_headerInfo h3, .items_article_MainitemNameTitle");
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
    for (const row of doc.querySelectorAll(".items_article_headerInfo tr")) {
      const label = Park.html.text(row.querySelector('th')).replace(/[:：\s]/g, '');
      const value = Park.html.text(row.querySelector('td'));
      if (label && value) fields[label] = value;
    }
    const field = pattern => Object.entries(fields).find(([key]) => pattern.test(key))?.[1] || '';
    return { id, code: id, title, url, cover: image(meta('og:image')),
      description: meta('og:description'),
      studio: field(/販売者/), releaseDate: field(/販売日/) || text(".items_article_Releasedate"),
      duration: field(/収録時間|再生時間|長度|时长/),
      series: field(/シリーズ|系列/),
      actors: [...new Set([...doc.querySelectorAll(".detail_data a[href*=\"actor\"], main a[href*=\"/actor/\"]")].map(Park.html.text).filter(Boolean))],
      tags: [...new Set([...doc.querySelectorAll(".items_article_headerInfo a[href*=\"tag\"]")].map(Park.html.text).filter(Boolean))],
      images: [...doc.querySelectorAll('.items_article_SampleImages a[href], .items_article_modalAreaPict img[src], [data-pdp-sample-thumbnail][data-img]')].map(row => {
        const img = row.querySelector('img') || row;
        const thumbnail = image(img.getAttribute('data-src') || img.getAttribute('src'));
        const url = image(row.getAttribute('href') || row.getAttribute('data-img') || row.getAttribute('src'));
        return {url, thumbnail: thumbnail || url};
      }).filter(row => row.url).slice(0, 100) };
  },
  async ranking(board, req) {
    const page = Math.max(1, Number(req.page) || 1);
    if (page > 5) return { items: [], page, hasNext: false };
    const url = board === 'sellers'
      ? `${this.homepage}ranking/writer/${req.options?.period === 'yearly' ? 'yearly' : ''}?page=${page}`
      : `${this.homepage}ranking/article/${req.options?.period || 'weekly'}?page=${page}`;
    const doc = Park.html.parse(await this.http.text(url));
    const rows = [...doc.querySelectorAll(board === 'sellers'
      ? '.c-ranksell-110, .c-rankbox-100 > .c-ranklist-110'
      : '.c-rankbox-100 > .c-ranklist-110')];
    const items = rows.map((row) => {
      if (board === 'sellers') {
        const anchor = row.querySelector('.c-ranksell-110_inbox[href], .c-ranklist-130 h3 a[href]');
        const url = new URL(anchor?.getAttribute('href') || '', this.homepage);
        const author = row.querySelector('a[href*="author_id="]');
        const feed = row.querySelector('[data-feed-api*="author_id="]');
        const authorUrl = new URL(author?.getAttribute('href') || '', this.homepage);
        const feedUrl = new URL(feed?.getAttribute('data-feed-api') || '', this.homepage);
        const id = authorUrl.searchParams.get('author_id') || feedUrl.searchParams.get('author_id');
        const rank = Number(Park.html.text(row.querySelector('[class^="c-ranklabel-"]')).match(/^\d+/)?.[0]);
        const title = row.querySelector('.c-ranklist-120_info h3, .c-ranklist-130 h3');
        const image = row.querySelector('.c-ranklist-120_tmbimg img, .c-rankwriter-100 img');
        if (!id || !/^[A-Za-z0-9_-]{1,60}$/.test(id) || !rank || url.host !== 'adult.contents.fc2.com') return null;
        return { id, rank, title: Park.html.text(title || anchor),
          subtitle: Park.html.text(row.querySelector('.c-ranklist-120_dis, .c-ranklist-130_dis')),
          workCount: Number(Park.html.text(author).match(/\((\d+)\)/)?.[1]) || undefined,
          cover: new URL(image?.getAttribute('src') || '', this.homepage).href,
          url: url.href };
      }
      const title = row.querySelector('.c-ranklist-110_info h3');
      const anchor = row.matches('a[href]') ? row : title?.querySelector('a[href]');
      const match = /\/article_search\.php\?id=(\d{2,9})$/.exec(anchor?.getAttribute('href') || '');
      const rank = Number(Park.html.text(row.querySelector('[class^="c-ranklabel-"]')).match(/^\d+/)?.[0]);
      if (!match || !rank) return null;
      const id = match[1], image = row.querySelector('.c-ranklist-110_tmb img');
      return {
        id, rank, title: Park.html.text(title), keyword: `FC2-PPV-${id}`,
        subtitle: Park.html.text(row.querySelector('.c-ranklist-110_own')),
        cover: new URL(image?.getAttribute('src') || '', this.homepage).href,
        url: `${this.homepage}article/${id}/`,
      };
    }).filter(Boolean);
    if (!items.length) throw Park.error('PARSE', 'Could not parse the ranking');
    return { items, page, hasNext: page < 5 && rows.length === 20 };
  },
});

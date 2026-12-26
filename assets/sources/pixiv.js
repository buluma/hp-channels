/* Pixiv — verified website JSON endpoints; static illustrations and manga only. */
(function () {
  'use strict';
  const HOME = 'https://www.pixiv.net';
  const LOGIN = 'Sign in to Pixiv. The cookie may have expired; enable R-18 display on the site as well';
  const PARSE = 'Invalid data returned by Pixiv. Try again later';
  const contentOption = {
    key: 'content', label: 'Work type', default: '@setting', values: [
      { value: '@setting', label: 'Use setting' },
      { value: 'manga', label: 'Comics' }, { value: 'illust', label: 'Illustration' },
    ],
  };
  const ratingOption = {
    key: 'rating', label: 'Content rating', default: 'all', values: [
      { value: 'all', label: 'Site default' }, { value: 'r18', label: 'R-18' },
    ],
  };
  function idValue(value) {
    const id = String(value);
    if (!/^[1-9]\d{0,11}$/.test(id)) throw Park.error('NOT_FOUND', 'Invalid Pixiv artwork ID');
    return id;
  }
  function pageNumber(value) {
    const page = Number(value === undefined ? 1 : value);
    if (!Number.isSafeInteger(page) || page < 1) throw Park.error('CONFIG', 'Invalid Pixiv filter parameters');
    return page;
  }
  function choice(value, values, fallback) {
    const result = value === undefined || value === '' ? fallback : String(value);
    if (!values.includes(result)) throw Park.error('CONFIG', 'Invalid Pixiv filter parameters');
    return result;
  }
  function imageUrl(value) {
    try {
      const u = new URL(String(value));
      if (u.protocol === 'https:' && !u.username && !u.password && !u.hash &&
          (!u.port || u.port === '443') && (u.hostname === 'pximg.net' || u.hostname.endsWith('.pximg.net'))) return u.href;
    } catch (_) {}
    throw Park.error('PARSE', PARSE);
  }
  function workType(work) { return Number(work.illustType === undefined ? work.illust_type : work.illustType); }
  function ratingBadge(work) {
    // Ranking's sexual field is a sensitivity level, not the xRestrict enum.
    const tags = Array.isArray(work.tags) ? work.tags : [];
    const rating = work.xRestrict === undefined ? (tags.includes('R-18G') ? 2 : tags.includes('R-18') ? 1 : 0) : Number(work.xRestrict);
    return rating === 2 ? 'R-18G' : rating === 1 ? 'R-18' : undefined;
  }
  function isVisible(work, content) {
    return work && workType(work) === (content === 'manga' ? 1 : 0) && !work.isMasked && !work.is_masked &&
      !(work.isAdContainer) && /^\d+$/.test(String(work.id || work.illust_id || ''));
  }
  function toItem(work, ranking = false) {
    const square = !ranking;
    return {
      id: idValue(work.id || work.illust_id), title: String(work.title || ''),
      subtitle: String(work.userName || work.user_name || ''), cover: imageUrl(work.url),
      authors: [String(work.userName || work.user_name || '')].filter(Boolean),
      coverAspect: square ? 1 : (Number(work.width) && Number(work.height) ? Number(work.width) / Number(work.height) : null),
      pages: Number(work.pageCount || work.illust_page_count) || 0,
      views: ranking ? Number(work.view_count) || 0 : undefined,
      category: workType(work) === 1 ? 'Comics' : 'Illustration',
      badge: ratingBadge(work),
      tags: Array.isArray(work.tags) ? work.tags.map(String) : [],
    };
  }
  Park.register({
    key: 'pixiv', name: 'Pixiv', version: '0.0.17', minAppVersion: '0.9.2', type: 'comic', category: 'other',
    color: '#0096FA', icon: 'https://www.pixiv.net/favicon.ico',
    description: 'Illustration and manga community with personalized recommendations, rankings, search and multi-page originals',
    homepage: HOME, domains: ['pixiv.net'], language: 'multi',
    linkPatterns: ['pixiv\\.net/(?:[a-z]{2}/)?artworks/(\\d+)', 'pixiv\\.net/(?:member_illust|i)\\.php\\?[^#]*?illust_id=(\\d+)', 'pixiv\\.net/i/(\\d+)', 'pixiv\\.net/(?:[a-z]{2}/)?artworks\\?[^#]*?illust_id=(\\d+)'],
    idPattern: '^(?:pixiv)?([1-9]\\d{0,11})$', idExample: '150687026',
    // Mobile ranking pages ignore format=json; request the desktop representation.
    network: { vpnHint: true, headers: { Referer: HOME + '/', Accept: 'application/json',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
    } },
    imageHeaders: { Referer: HOME + '/' },
    settings: [{ key: 'content', type: 'select', label: 'Default work type', default: 'manga', options: [
      { value: 'manga', label: 'Comics' }, { value: 'illust', label: 'Illustration' },
    ] }],
    account: {
      type: 'cookies', title: 'Pixiv account', required: false,
      hint: 'Sign in for personalized recommendations, likes and bookmarks. Enable R-18 display in your account settings. Cookies stay on this device.',
      loginUrl: 'https://accounts.pixiv.net/login?return_to=https%3A%2F%2Fwww.pixiv.net%2F',
      loginDomains: ['accounts.google.com', 'appleid.apple.com', 'account.apple.com', 'facebook.com', 'api.weibo.com', 'passport.weibo.com', 'passport.weibo.cn', 'login.sina.com.cn', 'x.com'],

      cookieUrl: HOME + '/', requiredCookies: ['PHPSESSID'],
      fields: [{ key: 'PHPSESSID', label: 'PHPSESSID', secret: true, hint: 'Paste the Pixiv PHPSESSID value' }],
      async login(values) {
        const session = String(values.PHPSESSID || '').trim();
        if (!session) throw Park.error('LOGIN_REQUIRED', LOGIN);
        if (!/^\d+_[A-Za-z0-9_-]+$/.test(session)) throw Park.error('CONFIG', 'Invalid Pixiv cookie format');
        // Validate the candidate before replacing the current cookie jar.
        const headers = { Cookie: 'PHPSESSID=' + session };
        const extra = await this.request('/ajax/user/extra', { lang: 'zh' }, { auth: true, headers });
        if (!extra || typeof extra.following !== 'number' || !Number.isFinite(extra.following)) throw Park.error('LOGIN_REQUIRED', LOGIN);
        const userId = session.split('_')[0];
        const user = await this.request('/ajax/user/' + userId, { full: 0, lang: 'zh' }, { headers });
        if (!user || String(user.userId) !== userId) throw Park.error('LOGIN_REQUIRED', LOGIN);
        await this.cookies.set(HOME + '/', { PHPSESSID: session });
        this.store.set('account', { id: userId, name: String(user.name || 'Pixiv') });
        await this.store.flush();
        return { name: String(user.name || 'Pixiv') };
      },
      async logout() {
        await this.cookies.clear(HOME + '/');
        this.store.set('account', null);
        await this.store.flush();
      },
      async status() {
        const cookies = await this.cookies.get(HOME + '/');
        if (!/^\d+_[A-Za-z0-9_-]+$/.test(cookies.PHPSESSID || '')) return { loggedIn: false, configured: false, name: '' };
        const account = this.store.get('account') || {};
        try {
          const extra = await this.request('/ajax/user/extra', { lang: 'zh' }, { auth: true });
          if (!extra || typeof extra.following !== 'number' || !Number.isFinite(extra.following)) throw Park.error('LOGIN_REQUIRED', LOGIN);
          return { loggedIn: true, configured: true, name: account.name || 'Pixiv' };
        } catch (e) {
          if (e.code !== 'LOGIN_REQUIRED') throw e;
          return { loggedIn: false, configured: true, name: account.name || '' };
        }
      },
    },
    defaultFeed: 'recommended',
    rankings: [{key:'ranking',label:'Rankings',category:'other',metric:'Site popularity',feed:'ranking'}],
    feeds: [
      { key: 'recommended', label: 'Recommended', options: [contentOption, ratingOption] },
      { key: 'ranking', label: 'Rankings', options: [contentOption, ratingOption, {
        key: 'period', label: 'Period', default: 'daily', values: [
          { value: 'daily', label: 'Daily' }, { value: 'weekly', label: 'Weekly' },
        ],
      }] },
    ],
    searchHint: 'Enter keywords or tags; filter by manga, illustrations and R-18 content',
    searchFilters: [contentOption, ratingOption, {
      key: 'match', label: 'Match mode', default: 's_tag', values: [
        { value: 's_tag', label: 'Partial tag match' }, { value: 's_tag_full', label: 'Exact tag match' },
        { value: 's_tc', label: 'Title and description' },
      ],
    }, { key: 'sort', label: 'Sort', default: 'date_d', values: [
      { value: 'date_d', label: 'Newest first' }, { value: 'date', label: 'Oldest first' },
    ] }],

    contentOf(options) {
      const selected = options && options.content;
      return choice(!selected || selected === '@setting' ? this.config.content : selected, ['manga', 'illust'], 'manga');
    },
    async requireLogin() {
      const cookies = await this.cookies.get(HOME + '/');
      if (!/^\d+_[A-Za-z0-9_-]+$/.test(cookies.PHPSESSID || '')) throw Park.error('LOGIN_REQUIRED', LOGIN);
      const extra = await this.request('/ajax/user/extra', { lang: 'zh' }, { auth: true });
      if (!extra || typeof extra.following !== 'number' || !Number.isFinite(extra.following)) throw Park.error('LOGIN_REQUIRED', LOGIN);
    },
    async searchSuggestions(keyword) {
      keyword = String(keyword || '').trim();
      if (!keyword) return [];
      const response = await this.http.get(HOME + '/rpc/cps.php', { params: { keyword, lang: 'zh' } });
      if (!response.ok) throw Park.error('HTTP', 'Pixiv request failed. Check your network and try again', { status: response.status });
      let data;
      try { data = JSON.parse(response.body); } catch (_) { throw Park.error('PARSE', PARSE); }
      if (!Array.isArray(data?.candidates)) throw Park.error('PARSE', PARSE);
      return data.candidates.filter(c => typeof c.tag_name === 'string').slice(0, 10)
        .map(c => ({ keyword: c.tag_name, label: c.tag_name, subtitle: c.tag_translation || '' }));
    },
    async request(path, params = {}, { auth = false, headers = {} } = {}) {
      const response = await this.http.get(HOME + path, { params, headers });
      if (response.status === 401 || (auth && [400, 403].includes(response.status))) throw Park.error('LOGIN_REQUIRED', LOGIN);
      if (response.status === 404) throw Park.error('NOT_FOUND', "This content doesn't exist or was removed");
      if (!response.ok) throw Park.error('HTTP', 'Pixiv request failed. Check your network and try again', { status: response.status });
      let data;
      try { data = JSON.parse(response.body); } catch (_) { throw Park.error('PARSE', PARSE); }
      if (!data || typeof data !== 'object') throw Park.error('PARSE', PARSE);
      if (data.error) {
        if (auth || /login|ログイン|登录|登入|age|年齢|年龄|閲覧|浏览|权限/i.test(String(data.message || ''))) throw Park.error('LOGIN_REQUIRED', LOGIN);
        if (/not found|見つか|不存在|已删除|削除/i.test(String(data.message || ''))) throw Park.error('NOT_FOUND', "This content doesn't exist or was removed");
        throw Park.error('PARSE', PARSE);
      }
      return path === '/ranking.php' ? data : data.body;
    },
    async feed(key, req = {}) {
      const page = pageNumber(req.page), options = req.options || {};
      const content = this.contentOf(options);
      const rating = choice(options.rating, ['all', 'r18'], 'all');
      if (key === 'recommended') {
        if (rating === 'r18') await this.requireLogin();
        // Discovery is a batch sampler, not a page-number endpoint. Carry seen IDs so
        // cached/repeated batches cannot masquerade as endlessly advancing pages.
        let previous = [];
        if (req.cursor) {
          try { previous = JSON.parse(String(req.cursor)); } catch (_) { throw Park.error('CONFIG', PARSE); }
          if (!Array.isArray(previous) || previous.length > 2048 || previous.some(id => !/^[1-9]\d{0,11}$/.test(String(id)))) throw Park.error('CONFIG', PARSE);
        } else if (page > 1) throw Park.error('CONFIG', PARSE);
        const seen = new Set(previous.map(String)), items = [];
        let hasNext = true;
        // Filtering mixed discovery batches can leave very few manga. Fill a useful
        // page with bounded sequential reads, stopping immediately on no progress.
        for (let batch = 0; batch < 3 && items.length < 18; batch++) {
          const data = await this.request('/ajax/illust/discovery', { mode: rating, limit: 60, lang: 'zh' }, { auth: rating === 'r18' });
          if (!data || !Array.isArray(data.illusts)) throw Park.error('PARSE', PARSE);
          let added = 0;
          for (const work of data.illusts) {
            const id = String(work?.id || '');
            if (!/^[1-9]\d{0,11}$/.test(id) || seen.has(id)) continue;
            seen.add(id);
            added++;
            if (isVisible(work, content)) items.push(toItem(work));
          }
          if (!added || seen.size >= 2048) { hasNext = false; break; }
        }
        return { items, page, hasNext, cursor: hasNext ? JSON.stringify([...seen]) : null };
      }
      if (key !== 'ranking') throw Park.error('CONFIG', 'Invalid Pixiv filter parameters');
      if (rating === 'r18') await this.requireLogin();
      const period = choice(options.period, ['daily', 'weekly'], 'daily');
      const params = { mode: period + (rating === 'r18' ? '_r18' : ''), content: content === 'manga' ? 'manga' : 'illust', format: 'json', p: page };
      if (req.cursor) {
        const cursor = /^(\d{8}):([1-9]\d*)$/.exec(String(req.cursor));
        if (!cursor || Number(cursor[2]) !== page) throw Park.error('CONFIG', 'Invalid Pixiv filter parameters');
        params.date = cursor[1];
      }
      const data = await this.request('/ranking.php', params, { auth: rating === 'r18' });
      if (!data || !Array.isArray(data.contents)) throw Park.error('PARSE', PARSE);
      const items = data.contents.filter(w => isVisible(w, content)).map(w => toItem(w, true));
      const hasNext = Number(data.next) > page;
      const date = String(data.date || '');
      if (!/^\d{8}$/.test(date)) throw Park.error('PARSE', PARSE);
      return { items, page, hasNext, cursor: hasNext ? date + ':' + (page + 1) : null };
    },
    async search(req = {}) {
      const page = pageNumber(req.page), filters = req.filters || {};
      const keyword = String(req.keyword || '').trim();
      if (!keyword) return { items: [], page, hasNext: false };
      const content = this.contentOf(filters), rating = choice(filters.rating, ['all', 'r18'], 'all');
      if (rating === 'r18') await this.requireLogin();
      const params = { word: keyword, order: choice(filters.sort, ['date_d', 'date'], 'date_d'), mode: rating,
        p: page, s_mode: choice(filters.match, ['s_tag', 's_tag_full', 's_tc'], 's_tag'), type: content, lang: 'zh' };
      const data = await this.request('/ajax/search/' + (content === 'manga' ? 'manga' : 'illustrations') + '/' + encodeURIComponent(keyword), params, { auth: rating === 'r18' });
      const list = data && data[content === 'manga' ? 'manga' : 'illust'];
      if (!list || !Array.isArray(list.data) || !Number.isSafeInteger(Number(list.lastPage)) || Number(list.lastPage) < 0) throw Park.error('PARSE', PARSE);
      return { items: list.data.filter(w => isVisible(w, content)).map(w => toItem(w)), page,
        total: Number(list.total) || 0, totalPages: Number(list.lastPage), hasNext: page < Number(list.lastPage) };
    },
    async artwork(id) {
      const key = idValue(id);
      const data = await this.request('/ajax/illust/' + key, { lang: 'zh' });
      if (!data || String(data.id) !== key) throw Park.error('PARSE', PARSE);
      if (![0, 1].includes(Number(data.illustType))) throw Park.error('UNSUPPORTED', 'Pixiv animations are not supported yet. View them on the site');
      if (data.isMasked || !data.urls || !data.urls.original) throw Park.error('LOGIN_REQUIRED', LOGIN);
      if (data.isLoginOnly || Number(data.xRestrict) > 0) await this.requireLogin();
      return data;
    },
    async related(id, req = {}) {
      id = idValue(id);
      const page = pageNumber(req.page);
      let data, remaining;
      if (page === 1) {
        data = await this.request('/ajax/illust/' + id + '/recommend/init', { limit: 18, lang: 'zh' });
        if (!data || !Array.isArray(data.nextIds)) throw Park.error('PARSE', PARSE);
        remaining = [...new Set(data.nextIds.map(idValue))];
      } else {
        try { remaining = JSON.parse(String(req.cursor)); } catch (_) { throw Park.error('CONFIG', PARSE); }
        if (!Array.isArray(remaining) || !remaining.length || remaining.length > 10000) throw Park.error('CONFIG', PARSE);
        remaining = remaining.map(idValue);
        const ids = remaining.slice(0, 18);
        data = await this.request('/ajax/illust/recommend/illusts?'+ids.map(value => 'illust_ids%5B%5D='+value).join('&'), { lang: 'zh' });
        remaining = remaining.slice(ids.length);
      }
      if (!data || !Array.isArray(data.illusts)) throw Park.error('PARSE', PARSE);
      const works = data.illusts.filter(w => [0, 1].includes(workType(w)) && !w.isMasked && String(w.id) !== id);
      const seen = new Set([id, ...works.map(w => String(w.id))]);
      remaining = remaining.filter(value => !seen.has(value));
      return {items: works.map(w => toItem(w)), page, hasNext: remaining.length > 0,
        cursor: remaining.length ? JSON.stringify(remaining) : null};
    },
    async interaction(id, req = {}) {
      id = idValue(id);
      await this.requireLogin();
      let data = await this.artwork(id);
      if (req.value !== undefined) {
        if (!['like', 'favorite'].includes(req.type) || typeof req.value !== 'boolean') throw Park.error('CONFIG', 'Invalid site interaction data');
        if (req.type === 'like' && !req.value) throw Park.error('UNSUPPORTED', 'The site does not support undoing likes');
        const current = req.type === 'like' ? data.likeData === true : !!data.bookmarkData;
        if (current !== req.value) {
          const page = await this.http.get(HOME + '/artworks/' + id);
          if (!page.ok) throw Park.error('LOGIN_REQUIRED', LOGIN);
          const node = Park.html.parse(page.body).querySelector('meta[name="global-data"], meta[id="meta-global-data"]');
          let token;
          try { token = JSON.parse(node && node.getAttribute('content')).token; } catch (_) {}
          if (typeof token !== 'string' || !token) throw Park.error('LOGIN_REQUIRED', LOGIN);
          const path = req.type === 'like' ? '/ajax/illusts/like' : req.value ? '/ajax/illusts/bookmarks/add' : '/ajax/illusts/bookmarks/delete';
          const json = req.type === 'like' ? {illust_id: id} : req.value ? {illust_id: id, restrict: 0, comment: '', tags: []} : {bookmarkIds: [String(data.bookmarkData.id)]};
          const res = await this.http.post(HOME + path, {json, headers: {'x-csrf-token': token, Referer: HOME + '/artworks/' + id}});
          if ([401, 403].includes(res.status)) throw Park.error('LOGIN_REQUIRED', LOGIN);
          let result; try { result = res.json(); } catch (_) { throw Park.error('PARSE', PARSE); }
          if (!res.ok || result.error) throw Park.error('AUTH', 'Site action failed. Please retry');
          data = await this.artwork(id);
          if ((req.type === 'like' ? data.likeData === true : !!data.bookmarkData) !== req.value) throw Park.error('AUTH', 'Site action failed. Please retry');
        }
      }
      if (typeof data.likeData !== 'boolean') throw Park.error('PARSE', 'Invalid site interaction data');
      return [{type: 'like', value: data.likeData, canUnset: false}, {type: 'favorite', value: !!data.bookmarkData}];
    },
    async comments(value, req = {}) {
      const id = idValue(value), page = pageNumber(req.page);
      const parentId = req.parentId ? idValue(req.parentId) : null;
      const data = await this.request('/ajax/illusts/comments/' + (parentId ? 'replies' : 'roots'), parentId
        ? {comment_id: parentId, page} : {illust_id: id, offset: (page - 1) * 10, limit: 10});
      if (!Array.isArray(data.comments) || typeof data.hasNext !== 'boolean') throw Park.error('PARSE', 'Invalid comment data');
      const items = data.comments.map(c => {
        if (!c.id) throw Park.error('PARSE', 'Invalid comment data');
        const body = Park.comments.text(c.comment || '');
        if (c.stampId) {
          const stamp = c.stampLink || (/^\d+$/.test(String(c.stampId)) ? 'https://s.pximg.net/common/images/stamp/generated-stamps/' + c.stampId + '_s.jpg' : '');
          if (stamp) body.push(...Park.comments.html('<img src="' + String(stamp).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;') + '">', HOME));
        }
        return {id: String(c.id), author: {name: String(c.userName || ''), avatar: c.img,
          url: /^\d+$/.test(String(c.userId)) ? HOME + '/users/' + c.userId : undefined}, body,
          date: c.commentDate, parentId: parentId || c.commentParentId || undefined,
          replyCount: c.hasReplies ? 1 : 0, repliesAvailable: !!c.hasReplies};
      }).filter(c => c.body.length);
      return {items, hasNext: data.hasNext};
    },
    async detail(id) {
      const data = await this.artwork(id);
      const tags = (data.tags && data.tags.tags || []).map(t => ({ name: String(t.tag), keyword: String(t.tag), filters: { match: 's_tag_full' } }));
      return {
        id: String(data.id), title: String(data.title || data.illustTitle || ''),
        cover: imageUrl(data.urls.small || data.urls.regular || data.urls.original),
        coverAspect: Number(data.width) && Number(data.height) ? Number(data.width) / Number(data.height) : null,
        url: HOME + '/artworks/' + data.id, authors: [String(data.userName || '')].filter(Boolean),
        description: Park.html.strip(String(data.description || data.illustComment || '').replace(/<br\s*\/?\s*>/gi, '\n')),
        category: Number(data.illustType) === 1 ? 'Comics' : 'Illustration', pages: Number(data.pageCount) || 0,
        likes: Number(data.bookmarkCount) || 0, views: Number(data.viewCount) || 0,
        uploaded: data.uploadDate || data.createDate || '',
        badge: ratingBadge(data),
        relatedSections: [{title: 'More by this creator', items: Object.values(data.userIllusts || {})
          .filter(w => w && [0, 1].includes(workType(w)) && !w.isMasked && String(w.id) !== String(data.id))
          .map(w => toItem(w))}],
        tags: [{ namespace: 'tag', label: 'Tags', tags }], chapters: null,
      };
    },
    subscription: {
      async media(scope, options={}) {
        // The ranking cursor contains the date and page number; public albums do not rely on the site's private pagination semantics.
        let state={};
        if(options.cursor){try{state=JSON.parse(options.cursor);}catch(_){throw Park.error('CONFIG','Invalid Pixiv filter parameters');}}
        const result=scope.search
          ?await this.search({...scope.search,page:options.page,cursor:state.token})
          :await this.feed(scope.feed,{page:options.page,cursor:state.token,options:scope.options});
        const items=await Park.utils.mapLimit(result.items,3,async item=>{
          const data=await this.artwork(item.id);
          const images=await this.request('/ajax/illust/'+idValue(item.id)+'/pages',{lang:'zh'});
          if(!Array.isArray(images)||images.length!==Number(data.pageCount))throw Park.error('PARSE',PARSE);
          return {...item,presentation:'work',date:data.uploadDate||data.createDate||'',
            media:images.map((p,i)=>({id:String(i),type:'image',url:imageUrl(p.urls?.original),preview:imageUrl(p.urls?.small||p.urls?.regular||p.urls?.original)}))};
        });
        const hasNext=result.hasNext;
        return {...result,items,hasNext,cursor:hasNext?JSON.stringify({page:Number(options.page)||1,token:result.cursor}):null};
      },
    },
    async chapter(id) {
      const data = await this.artwork(id);
      const images = await this.request('/ajax/illust/' + idValue(id) + '/pages', { lang: 'zh' });
      if (!Array.isArray(images) || !images.length || images.length !== Number(data.pageCount)) throw Park.error('PARSE', PARSE);
      return { pages: images.map(p => ({ url: imageUrl(p.urls && p.urls.original), width: Number(p.width) || 0, height: Number(p.height) || 0 })) };
    },
  });
})();

// This plugin declares its own update subscription dimensions and keeps the existing browse entries.
Park.enableUpdateSubscriptions(Park.__pending, {"dimensions":[{"key":"search","label":"Search keyword","hint":"Enter a work, author or topic keyword"},{"key":"filter","label":"Tag or author filter","hint":"Add from the detail page tag menu"}]});

/* Cycg: lists are read-only, hidden resources are replied to only when the user clicks, and a submission with an unclear result is not resent. */
(function () {
  const BASE = 'https://www.cycg.xyz';
  const REPLY = '感谢分享，好人一生平安';
  const pending = new Map();
  const wait = Park.utils.rateLimiter(400);
  const text = Park.html.text;
  const parse = Park.html.parse;
  const idOf = value => {
    const id = String(value);
    if (!/^[1-9]\d{0,11}$/.test(id)) throw Park.error('CONFIG', 'Unable to read the game post or form. Check the original page and retry.');
    return id;
  };
  const threadUrl = id => BASE + '/forum.php?mod=viewthread&tid=' + idOf(id) + '&mobile=2';
  const siteUrl = value => new URL(value, BASE + '/');
  const mobileUrl = value => {
    const u = siteUrl(value);
    u.searchParams.set('mobile', '2');
    u.hash = '';
    return u;
  };
  const accountIdOf = doc => {
    for (const a of doc.querySelectorAll('header #usermsg a[href], .footer a[href]')) {
      try {
        const u = siteUrl(a.getAttribute('href'));
        if (u.pathname === '/home.php' && u.searchParams.get('mod') === 'space' &&
            u.searchParams.get('mycenter') === '1' && /^[1-9]\d*$/.test(u.searchParams.get('uid') || '')) return u.searchParams.get('uid');
      } catch (_) {}
    }
    return '';
  };
  const loggedIn = doc => !!accountIdOf(doc);
  const bodyOf = doc => doc.querySelector('.postlist .plc')?.querySelector('.message');
  const titleOf = doc => {
    const title = doc.querySelector('.postlist > h2')?.cloneNode(true);
    title?.querySelectorAll('a').forEach(a => a.remove());
    return text(title);
  };
  const gameForum = value => {
    try {
      const u = siteUrl(value);
      return /^\/forum-2-\d+\.html$/.test(u.pathname) || u.pathname === '/forum.php' &&
        u.searchParams.get('fid') === '2' && (u.searchParams.get('mod') === 'forumdisplay' ||
          u.searchParams.get('mod') === 'post' && u.searchParams.get('action') === 'reply');
    } catch (_) { return false; }
  };
  const nonGameText = value => /(?:\[|【|^|（|\()\s*(?:AI\s*)?(?:漫画|插画|图集|画集|小说|轻小说|壁纸|写真|摄影|COS|MMD|动画)(?:\]|】|）|\)|\s|$)/i.test(String(value || ''));
  const gameText = value => /\b(?:RPG|SLG|ADV|ACT|ARPG|AVG|STG|VN|GALGAME|PC)\b|游戏|汉化|官中|新游|Steam|Windows|安卓版|游戏资源/i.test(String(value || ''));
  const checkGame = doc => {
    const title = titleOf(doc), body = bodyOf(doc), content = title + ' ' + text(body);
    if (nonGameText(title) || nonGameText(text(body)) || (!Array.from(doc.querySelectorAll('header a[href], .postlist a[href], .postlist input[href]')).some(a => gameForum(a.getAttribute('href'))) && !gameText(content))) throw Park.error('NOT_FOUND', 'Unable to read the game post or form. Check the original page and retry.');
  };
  const coverOf = node => {
    for (const img of node?.querySelectorAll('img') || []) {
      const raw = img.getAttribute('file') || img.getAttribute('zoomfile') || img.getAttribute('data-src') || img.getAttribute('src');
      try { const u = siteUrl(raw || ''); if (/^\/data\/attachment\//.test(u.pathname)) return u.href; } catch (_) {}
    }
    return '';
  };
  const rowsOf = doc => {
    const rows = [], seen = new Set();
    for (const row of doc.querySelectorAll('.threadlist li, #threadlist li.pbw')) {
      const anchors = Array.from(row.querySelectorAll('h3 a[href], a[href]'));
      for (const a of anchors) {
        let id;
        try {
          const u = siteUrl(a.getAttribute('href'));
          id = /^\/thread-([1-9]\d*)-\d+-\d+\.html$/.exec(u.pathname)?.[1] ||
            (u.pathname === '/forum.php' && u.searchParams.get('mod') === 'viewthread' ? u.searchParams.get('tid') : '');
          if (!id) continue;
          id = idOf(id);
        } catch (_) { continue; }
        const titleNode = a.cloneNode(true);
        titleNode.querySelectorAll('.by, .num, .icon, img').forEach(n => n.remove());
        const title = text(titleNode);
        const summary = text(Array.from(row.querySelectorAll('p')).find(p => !p.classList.contains('xg1')) || row.querySelector('.by'));
        if (nonGameText(title) || !gameText(title + ' ' + summary) || seen.has(id)) continue;
        seen.add(id);
        rows.push({id, title, cover: coverOf(row), subtitle: summary || text(row.querySelector('.by'))});
        break;
      }
    }
    return rows;
  };
  // Form, pagination and redirect URLs returned by the original site are not restricted to a fixed path or parameter set.
  const cursorUrl = value => mobileUrl(value);
  const formValues = form => {
    const values = {};
    for (const input of form.querySelectorAll('input[name], textarea[name], select[name]')) {
      const type = (input.getAttribute('type') || '').toLowerCase();
      if (input.hasAttribute('disabled') || ['file', 'submit', 'button', 'reset'].includes(type) ||
          ['checkbox', 'radio'].includes(type) && !input.hasAttribute('checked')) continue;
      values[input.getAttribute('name')] = input.tagName.toLowerCase() === 'textarea' ? input.textContent :
        input.tagName.toLowerCase() === 'select' ? ((input.querySelector('option[selected]') || input.querySelector('option'))?.getAttribute('value') || '') :
        input.getAttribute('value') || '';
    }
    return values;
  };
  const nextOf = (doc, current, search = false) => {
    const href = doc.querySelector('.pg .nxt, .pg a[rel="next"]')?.getAttribute('href');
    if (!href) return null;
    const next = cursorUrl(href, search);
    return next.href;
  };
  const hidden = body => Array.from(body?.querySelectorAll('.locked') || []).some(node =>
    /隐藏内容/.test(text(node)) && !!node.querySelector('a[href*="action=reply"]'));
  const codeIn = value => /(?:提取码|提取碼|访问码|訪問碼)\s*[:：=]?\s*([a-z0-9]{4})(?![a-z0-9])/i.exec(value)?.[1] || '';
  const archiveIn = body => /(?:解压密码|解壓密碼|解压码)\s*(?:为|為|是|[:：=])?\s*([^\s，。；]+)/.exec(Park.html.paragraphs(body).join('\n'))?.[1] || '';
  const providerOf = u => ({
    'pan.baidu.com': 'Baidu Netdisk', 'pan.quark.cn': 'Quark Drive', 'drive.uc.cn': 'UC Drive',
    'pan.xunlei.com': 'Xunlei Drive', 'pan.cycg.xyz': 'OneDrive', '1drv.ms': 'OneDrive',
    'onedrive.live.com': 'OneDrive', 'drive.google.com': 'Google Drive', 'mega.nz': 'MEGA',
    '115.com': '115 Drive', 'cloud.189.cn': 'Tianyi Cloud', 'www.123pan.com': '123 Cloud', 'www.123865.com': '123 Cloud',
  })[u.hostname] || (/^(?:[a-z0-9-]+\.)?lanzou[a-z]*\.com$/i.test(u.hostname) ? 'Lanzou Cloud' : '');

  async function shares(body) {
    const links = [], seen = new Set();
    for (const a of body?.querySelectorAll('a[href]') || []) {
      let u;
      try { u = new URL(a.getAttribute('href'), BASE + '/'); } catch (_) { continue; }
      const label = providerOf(u);
      if (!label || !['https:', 'http:'].includes(u.protocol) || u.username || u.password || seen.has(u.href)) continue;
      seen.add(u.href);
      // Restrict a code to the text after this link, before the next link/block.
      let vicinity = '';
      for (let n = a.nextSibling; n; n = n.nextSibling) {
        if (n.nodeType === 1 && (n.querySelector?.('a[href]') || n.tagName === 'A')) break;
        vicinity += n.textContent || '';
        if (n.tagName === 'BR') vicinity += '\n';
        if (codeIn(vicinity)) break;
      }
      if (!codeIn(vicinity)) {
        for (let container = a.parentNode, depth = 0; container && container !== body && depth < 3; container = container.parentNode, depth++) {
          if (container.querySelectorAll('a[href]').length !== 1) break;
          const value = text(container);
          if (codeIn(value)) { vicinity = value; break; }
        }
      }
      const code = u.searchParams.get('pwd') || codeIn(vicinity);
      const identity = new URL(u.href);
      identity.searchParams.delete('pwd'); identity.hash = '';
      const id = (await Park.crypto.sha256Hex(identity.href)).slice(0, 24);
      const previous = links.find(l => l.id === id);
      if (previous) {
        if (code && previous.code && code !== previous.code) throw Park.error('PARSE', 'Unable to read the game post or form. Check the original page and retry.');
        if (code) previous.code = code;
      } else links.push({id, label, url: u.href, code});
    }
    return links;
  }

  function item(doc, id, title) {
    return {id, title: titleOf(doc) || title || id, cover: coverOf(bodyOf(doc)), coverAspect: 16 / 9,
      mediaKind: 'game', contentDomain: 'game', contentRating: 'unknown', coverRating: 'unknown'};
  }

  Park.register({
    key: 'cycg', name: 'Dimension Tea House', version: '0.0.16', minAppVersion: '0.13.6', type: 'game', browseLayout: 'list', category: 'game', language: 'zh', color: '#BD916B',
    homepage: BASE, domains: ['cycg.xyz'], icon: BASE + '/favicon.ico',
    description: 'Community games; sign in to unlock cloud links with a reply',
    network: {mode: 'browser', origin: BASE, vpnHint: true},
    imageHeaders: {Referer: BASE + '/'},
    imageNetwork: {mode: 'browser', origin: BASE, domains: ['cycg.xyz']},
    linkPatterns: ['https?://(?:www\\.)?cycg\\.xyz/thread-(\\d+)-', 'https?://(?:www\\.)?cycg\\.xyz/forum\\.php\\?mod=viewthread&tid=(\\d+)'],
    idPattern: '^(\\d+)$', idExample: '20602',
    defaultFeed: 'popular', feeds: [{key: 'popular', label: 'Popular'}, {key: 'latest', label: 'Latest'}],
    account: {
      type: 'cookies', title: 'Tea House account', required: true,
      hint: 'Sign in on the opened page and tap Done when your account or a logout button appears. A normal resource page needs no extra challenge. Reply to unlock sends “感谢分享，好人一生平安”.',
      loginUrl: BASE + '/member.php?mod=logging&action=login&mobile=2', cookieUrl: BASE + '/', requiredCookies: [],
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
          if (/^[A-Za-z0-9_-]{1,100}$/.test(key) && typeof value === 'string' && !/[\r\n;]/.test(value)) safe[key] = value;
        }
        if (!Object.keys(safe).length) throw Park.error('LOGIN_REQUIRED', 'Sign in to Tea House inside the app');
        await this.cookies.set(BASE + '/', safe);
        const doc = await this.page(BASE + '/');
        if (!loggedIn(doc)) throw Park.error('LOGIN_REQUIRED', 'Sign in to Tea House inside the app');
        return {name: 'Tea House account'};
      },
      async logout() { await this.cookies.clear(BASE + '/'); },
      async status() {
        const doc = await this.page(BASE + '/', undefined, false);
        return {loggedIn: loggedIn(doc), name: loggedIn(doc) ? 'Tea House account' : ''};
      },
    },
    async page(url, options, requireAccount = true) {
      await wait();
      const doc = parse(await this.http.text(mobileUrl(url).href, options));
      if (requireAccount && !loggedIn(doc)) throw Park.error('LOGIN_REQUIRED', 'Sign in to Tea House inside the app');
      if (!bodyOf(doc) && /抱歉.*(?:不存在|删除)/.test(text(doc))) throw Park.error('NOT_FOUND', 'Content not found');
      return doc;
    },
    async feed(key, {page = 1, cursor} = {}) {
      page = Math.max(1, Number(page) || 1);
      let url;
      if (cursor) url = cursorUrl(cursor).href;
      else if (['latest', 'popular'].includes(key)) url = BASE + '/forum.php?mod=forumdisplay&fid=2&page=' + page + (key === 'latest' ? '&orderby=dateline' : '&filter=heat&orderby=heats');
      else throw Park.error('CONFIG', 'Unable to read the game post or form. Check the original page and retry.');
      const doc = await this.page(url);
      if (!doc.querySelector('.threadlist, #threadlist')) throw Park.error('PARSE', 'Unable to read the game post or form. Check the original page and retry.');
      const next = nextOf(doc, Number(new URL(url).searchParams.get('page')) || page);
      return {items: rowsOf(doc).map(row => ({...row, mediaKind: 'game', coverAspect: 16 / 9})), page, hasNext: !!next, cursor: next};
    },
    async search({keyword, page = 1, cursor}) {
      if (!String(keyword || '').trim()) return this.feed('popular', {page, cursor});
      let doc;
      if (cursor) {
        const u = cursorUrl(cursor, true);
        doc = await this.page(u.href);
      } else {
        if (Number(page) > 1) throw Park.error('CONFIG', 'Unable to read the game post or form. Check the original page and retry.');
        const landing = await this.page(BASE + '/search.php?mod=forum');
        const form = landing.querySelector('#searchform');
        if (!form) {
          if (!loggedIn(landing)) throw Park.error('LOGIN_REQUIRED', 'Sign in to Tea House inside the app');
          throw Park.error('PARSE', 'Unable to read the game post or form. Check the original page and retry.');
        }
        const hash = form.querySelector('[name="formhash"]')?.getAttribute('value');
        if (!hash) throw Park.error('LOGIN_REQUIRED', 'Sign in to Tea House inside the app');
        const action = mobileUrl(form.getAttribute('action'));
        doc = await this.page(action.href, {method: 'POST', readOnly: true, form: {
          ...formValues(form), formhash: hash, srchtxt: String(keyword).trim(), srchfilter: 'all', searchsubmit: 'yes', orderby: 'lastpost', ascdesc: 'desc',
        }});
        const redirect = doc.querySelector('#messagetext a[href*="searchid="]')?.getAttribute('href');
        if (redirect) {
          const target = cursorUrl(redirect, true, true);
          doc = await this.page(target.href);
        }
      }
      if (doc.querySelector('[name^="secqa"],[name^="seccode"]') || /验证问答|验证码/.test(text(doc.querySelector('#messagetext')))) {
        throw Park.error('CONFIRM_REQUIRED', 'Complete search verification on the site and retry', {url: BASE + '/search.php?mod=forum&mobile=2&srchtxt=' + encodeURIComponent(String(keyword)) + '&searchsubmit=yes'});
      }
      if (!doc.querySelector('.threadlist, #threadlist')) {
        if (/登录/.test(text(doc.querySelector('#messagetext')))) throw Park.error('LOGIN_REQUIRED', 'Sign in to Tea House inside the app');
        if (!/没有找到|未找到|相关内容 0|相关内容.*0 个/.test(text(doc))) throw Park.error('PARSE', 'Unable to read the game post or form. Check the original page and retry.');
      }
      const next = nextOf(doc, Number(page) || 1, true);
      return {items: rowsOf(doc).map(row => ({...row, mediaKind: 'game', coverAspect: 16 / 9})), page, hasNext: !!next, cursor: next};
    },
    async comments(value, req = {}) {
      const id = idOf(value), page = Math.max(1, Math.floor(Number(req.page) || 1));
      if (req.parentId) return {items: [], page, hasNext: false};
      // Public replies on desktop threads are independent of the mobile resource unlock and do not go through the account gate or reply form in page().
      const url = BASE + '/forum.php?mod=viewthread&tid=' + id + '&page=' + page + '&mobile=no';
      await wait();
      const doc = parse(this.http.ensureOk(await this.http.get(url)).body);
      const nodes = [...doc.querySelectorAll('[id^="postmessage_"]')];
      if (!nodes.length) {
        if (/登录|权限|无权/.test(text(doc.querySelector('#messagetext')))) throw Park.error('LOGIN_REQUIRED', 'Sign in to Tea House inside the app');
        throw Park.error('PARSE', 'Invalid comment data');
      }
      if (![...doc.querySelectorAll('#pt a[href]')].some(a => gameForum(a.getAttribute('href')))) throw Park.error('NOT_FOUND', 'Unable to read the game post or form. Check the original page and retry.');
      const current = Number(text(doc.querySelector('.pg strong')) || 1);
      if (current !== page) throw Park.error('PARSE', 'Invalid comment data');
      const seen = new Set(), items = [];
      for (const node of nodes.slice(page === 1 ? 1 : 0)) {
        const cid = /^postmessage_([1-9]\d*)$/.exec(node.getAttribute('id'))?.[1], row = node.closest('[id^="post_"]');
        if (!cid || !row) throw Park.error('PARSE', 'Invalid comment data');
        if (seen.has(cid)) continue;
        seen.add(cid);
        const author = row.querySelector('.pls .authi a'), date = row.querySelector('[id^="authorposton"]');
        const content = node.cloneNode(true);
        content.querySelectorAll('.pstatus, script, style').forEach(n => n.remove());
        // Discuz lazy-loaded images use file/zoomfile; quoted body text stays a separate quote fragment.
        for (const img of content.querySelectorAll('img')) {
          const image = img.getAttribute('file') || img.getAttribute('zoomfile');
          if (image) img.setAttribute('src', image);
        }
        for (const quote of [...content.querySelectorAll('.quote')]) {
          const block = parse('<blockquote>' + quote.innerHTML + '</blockquote>').querySelector('blockquote');
          quote.replaceWith(block);
        }
        const body = Park.comments.html(content.innerHTML, url);
        if (!body.length) continue;
        items.push({id: cid, author: {name: text(author), url: Park.comments.url(author?.getAttribute('href'), url) || undefined,
          avatar: Park.comments.url(row.querySelector('.pls .avatar img')?.getAttribute('src'), url) || undefined},
          body, date: date?.querySelector('[title]')?.getAttribute('title') || text(date)});
      }
      const next = doc.querySelector('.pg a.nxt')?.getAttribute('href');
      let hasNext = false;
      if (next) {
        const u = siteUrl(next), path = /^\/thread-(\d+)-(\d+)-\d+\.html$/.exec(u.pathname);
        const nextId = path?.[1] || (u.pathname === '/forum.php' && u.searchParams.get('mod') === 'viewthread' ? u.searchParams.get('tid') : null);
        const nextPage = Number(path?.[2] || u.searchParams.get('page'));
        if (nextId !== id || nextPage !== page + 1) throw Park.error('PARSE', 'Invalid comment data');
        hasNext = true;
      }
      return {items, page, hasNext};
    },
    async detail(id) {
      id = idOf(id);
      const doc = await this.page(threadUrl(id)), body = bodyOf(doc);
      if (!body) throw Park.error('PARSE', 'Unable to read the game post or form. Check the original page and retry.');
      checkGame(doc);
      const paragraphs = Park.html.paragraphs(body).filter(p => !/提取码|解压密码|https?:\/\//.test(p));
      return {...item(doc, id), url: threadUrl(id), description: paragraphs.join('\n\n'),
        authors: [text(doc.querySelector('.postlist .plc .authi a'))].filter(Boolean), tags: []};
    },
    async gameResources(id) {
      id = idOf(id);
      const doc = await this.page(threadUrl(id)), body = bodyOf(doc);
      if (!body) throw Park.error('PARSE', 'Unable to read the game post or form. Check the original page and retry.');
      checkGame(doc);
      const locked = hidden(body), links = await shares(body);
      if (!locked && !links.length) return [];
      return [{id, title: titleOf(doc), testStatus: 'unknown',
        channels: locked ? [{id: 'unlock', kind: 'external', label: 'Post shares', requiresReply: true, replyText: REPLY}] : links.map(l => ({id: l.id, kind: 'external', label: l.label}))}];
    },
    async resolveGameResource(id, resourceId, channelId) {
      id = idOf(id);
      if (String(resourceId) !== id) throw Park.error('CONFIG', 'Unable to read the game post or form. Check the original page and retry.');
      const key = id;
      if (pending.has(key)) { await pending.get(key); return this.resolveGameResource(id, resourceId, channelId); }
      const operation = this.resolveShares(id, String(channelId));
      pending.set(key, operation);
      try { return await operation; } finally { if (pending.get(key) === operation) pending.delete(key); }
    },
    async resolveShares(id, channelId) {
      let doc = await this.page(threadUrl(id)), body = bodyOf(doc);
      if (!body) throw Park.error('PARSE', 'Unable to read the game post or form. Check the original page and retry.');
      checkGame(doc);
      const confirm = () => Park.error('CONFIRM_REQUIRED', 'Reply status is uncertain. Check the original post; the app will not send it again.', {url: threadUrl(id)});
      if (hidden(body)) {
        if (!loggedIn(doc)) throw Park.error('LOGIN_REQUIRED', 'Sign in to Tea House inside the app');
        if (channelId !== 'unlock') throw Park.error('PARSE', 'Unable to read the game post or form. Check the original page and retry.');
        const attempts = this.store.get('replyAttempts', {});
        const accountId = accountIdOf(doc);
        const attemptKey = accountId + ':' + id;
        if (attempts[attemptKey]) throw confirm();
        const replyLink = body.querySelector('a[href*="action=reply"]');
        const replyUrl = mobileUrl(replyLink?.getAttribute('href') || '');
        const verifyReply = () => Park.error('CONFIRM_REQUIRED', 'Complete verification and reply manually on the reply page, then return and retry loading resources', {url: replyUrl.href});
        // Touch reply pages omit the account footer; identity comes from the thread, not its author.
        const reply = await this.page(replyUrl.href, undefined, false), form = reply.querySelector('#postform');
        if (!form) throw verifyReply();
        const action = new URL(form.getAttribute('action') || replyUrl.href, replyUrl);
        const values = formValues(form);
        if (!values.formhash) throw verifyReply();
        const scripts = Array.from(reply.querySelectorAll('script')).map(s => s.textContent || '').join('\n');
        if (form.querySelector('[name^="seccode"], [name^="secanswer"]') ||
            /(?:seccodecheck|secqaacheck)\s*=\s*(?:parseInt\(['"]1['"]\)|1)/.test(scripts)) throw verifyReply();
        Object.assign(values, {message: REPLY, replysubmit: 'true', wysiwyg: '0', usesig: '0', htmlon: '0'});
        this.store.set('replyAttempts', {...this.store.get('replyAttempts', {}), [attemptKey]: 'submitted'});
        await this.store.flush();
        await wait();
        try { await this.http.post(action.href, {form: values}); } catch (_) { /* Read after ambiguous delivery. */ }
        try { doc = await this.page(threadUrl(id)); body = bodyOf(doc); } catch (_) { throw confirm(); }
        if (!body || hidden(body)) throw confirm();
      }
      const links = await shares(body);
      const selected = channelId === 'unlock' ? links : links.filter(l => l.id === channelId);
      if (!selected.length) throw Park.error('PARSE', 'Unable to read the game post or form. Check the original page and retry.');
      const codes = [...new Set(selected.map(l => l.code).filter(Boolean))];
      const urls = selected.map(l => l.url);
      return {kind: 'external', url: urls[0], urls, extractionCodes: selected.map(l => l.code),
        extractionCode: codes.length === 1 ? codes[0] : '', archivePassword: archiveIn(body)};
    },
  });
})();

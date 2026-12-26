Park.register({
  key: 'popkontv_shortvideo', name: 'PopkonTV Short Videos', version: '0.0.8', minAppVersion: '0.13.6', type: 'video', category: 'shortvideo',
  color: '#F04A55', description: 'Korean creator short videos with recommendations, pagination and MP4 playback', language: 'ko',
  homepage: 'https://www.popkontv.com/', domains: ['popkontv.com'],
  network: {mode: 'native', origin: 'https://www.popkontv.com', vpnHint: true},
  imageHeaders: {Referer: 'https://www.popkontv.com/'},
  media: {mode: 'native', scope: 'session', origin: 'https://www.popkontv.com'},
  idPattern: '^[1-9]\\d{0,8}$', linkPatterns: ['popkontv\\.com/clip/([1-9]\\d{0,8})(?:[/?#]|$)'],
  defaultFeed: 'recommend', feeds: [{key: 'recommend', label: 'Recommended'}],
  BASE: 'https://www.popkontv.com', API: 'https://www.popkontv.com/api/proxy/vod/v1',
  validId(value) { const id = String(value); if (!/^[1-9]\d{0,8}$/.test(id)) throw Park.error('NOT_FOUND', 'Short video not found'); return id; },
  publicUrl(value, base = this.BASE) {
    // CDN hosts change, so only require a public HTTPS URL; work identity is still validated by the site domain.
    try { const url = new URL(String(value).trim(), base); return Park.url.parse(url.href, base, [url.hostname]); } catch (_) { return null; }
  },
  async api(path, body) {
    const r = await this.http.post(this.API + path, {readOnly: ['/list', '/detail', '/comments', '/recomments'].includes(path), json: {...body, partnerCode: 'P-00001', signId: ''}, headers: {Origin: this.BASE, Referer: this.BASE + '/'}, timeout: 15000});
    if (!r.ok) throw Park.error('HTTP', 'Short video request failed', {status: r.status});
    let data; try { data = r.json(); } catch (_) { throw Park.error('PARSE', 'Invalid short video data'); }
    if (data?.statusCd !== 'S2000') throw Park.error('PARSE', 'Invalid short video data');
    return data.data;
  },
  listItem(v) {
    const id = String(v?.idx || ''), title = String(v?.vodTitle || '').trim();
    let cover;
    cover = this.publicUrl(v?.thumbnailUrl)?.href || '';
    if (!/^[1-9]\d{0,8}$/.test(id) || !title) return null;
    const count = Number(String(v.viewCntComma || '').replace(/,/g, ''));
    return {id, title, cover, coverAspect: 9/16, views: Number.isFinite(count) ? count : undefined, uploaded: v.ago || undefined, url: this.BASE + '/clip/' + id};
  },
  async feed(key, req = {}) {
    if (key !== 'recommend') throw Park.error('CONFIG', 'Unknown video list');
    const page = Math.max(1, Math.floor(Number(req.page) || 1));
    const data = await this.api('/list', {category: 1, groupCode: 20, pageNum: page, pageSize: 20, sortType: 2});
    if (!Array.isArray(data?.vodList) || !Number.isFinite(Number(data.totalCnt))) throw Park.error('PARSE', 'Invalid short video data');
    const items = data.vodList.map(v => this.listItem(v)).filter(Boolean);
    if (data.vodList.length && !items.length) throw Park.error('PARSE', 'Invalid short video data');
    return {items, page, hasNext: page * 20 < Number(data.totalCnt)};
  },
  async comments(value, req = {}) {
    const work = this.validId(value), page = Math.max(1, Math.floor(Number(req.page) || 1));
    const parent = req.parentId == null ? null : String(req.parentId);
    if (parent && !/^[1-9]\d*$/.test(parent)) throw Park.error('CONFIG', 'Invalid comment parameters');
    if (req.sort && req.sort !== 'default') throw Park.error('UNSUPPORTED', 'This comment operation is unavailable');
    let previous = [];
    if (req.cursor) {
      let state; try { state = JSON.parse(req.cursor); } catch (_) {}
      if (!state || state.work !== work || state.parent !== parent || state.page !== page || !Array.isArray(state.ids)) throw Park.error('CONFIG', 'Invalid comment parameters');
      previous = state.ids;
    }
    // The reply API's ref is the original comment ID; the list API ignores the page number for some works, so stop based on the total and already-seen IDs.
    const data = await this.api(parent ? '/recomments' : '/comments', {idx: Number(work), pageNum: page, pageSize: 10, ...(parent ? {ref: Number(parent)} : {})});
    const rows = parent ? data : data?.vodCommentList;
    if (!Array.isArray(rows) || (!parent && !Number.isFinite(Number(data.totalCnt)))) throw Park.error('PARSE', 'Invalid comment data');
    const seen = new Set(previous), items = [];
    for (const row of rows) {
      const id = String(row.pkCode || '');
      if (!/^[1-9]\d*$/.test(id) || seen.has(id)) continue;
      const body = Park.comments.html(String(row.ntext || ''), this.BASE);
      if (!body.length) continue;
      seen.add(id);
      items.push({id, parentId: parent || undefined, author: {name: String(row.nickName || ''), avatar: Park.comments.url(row.profileImage, this.BASE)},
        body, date: row.ago || undefined, likes: Number(row.goodCnt) || 0, replyCount: parent ? 0 : Number(row.totalCnt) || 0, repliesAvailable: !parent});
    }
    if (rows.length && !items.length && !rows.every(row => previous.includes(String(row.pkCode)))) throw Park.error('PARSE', 'Invalid comment data');
    const total = parent ? items.length : Number(data.totalCnt);
    // The original site's reply response is a complete array with no verified continuation marker.
    const hasNext = !parent && items.length > 0 && seen.size < total;
    return {items, page, total, hasNext, cursor: hasNext ? JSON.stringify({work, parent, page: page + 1, ids: [...seen]}) : null};
  },
  async detail(value) {
    const id = this.validId(value), data = await this.api('/detail', {idx: Number(id)});
    if (!data || String(data.pk_code) !== id || !data.vodTitle) throw Park.error('NOT_FOUND', 'Short video not found');
    const cover = this.publicUrl(data.vodPoster)?.href || '';
    const tags = (Array.isArray(data.hashTags) ? data.hashTags : []).filter(t => typeof t === 'string' && t.trim()).map(t => ({name: t.trim(), keyword: t.trim()}));
    return {id, title: data.vodTitle, cover, coverAspect: 9/16, url: this.BASE + '/clip/' + id, description: data.contentTxt || '', authors: data.nickName ? [data.nickName] : [], uploaded: data.rdate || data.ago, views: Number(data.viewCnt) || undefined, tags: tags.length ? [{namespace: 'tag', label: 'Tags', tags}] : [], chapters: null};
  },
  async videos(value) {
    const id = this.validId(value), data = await this.api('/detail', {idx: Number(id)});
    if (!data || String(data.pk_code) !== id) throw Park.error('NOT_FOUND', 'Short video not found');
    const u = this.publicUrl(data.vodAddress);
    if (!u || !/\.mp4$/i.test(u.pathname)) throw Park.error('UNSUPPORTED', 'No playable short video is available');
    return [{url: u.href, format: 'mp4', label: 'Original quality', preferred: true, headers: {Referer: this.BASE + '/'}}];
  },
});

Park.register({
  "key": "soop_shortvideo",
  "name": "SOOP Short Videos",
  "description": "Korean sexy dance and bikini shorts filtered by original tags",
  version: '0.0.11', minAppVersion: '0.13.6',
  "type": "video",
  "category": "shortvideo",
  "FILE_TYPE": "CATCH"
,
  color: '#0569FF', language: 'ko',
  homepage: 'https://vod.sooplive.co.kr/', domains: ['sooplive.co.kr', 'sooplive.com'],
  network: {mode: 'auto', origin: 'https://vod.sooplive.co.kr', vpnHint: true},
  imageHeaders: {Referer: 'https://vod.sooplive.co.kr/'},
  media: {mode: 'native', scope: 'session', origin: 'https://vod.sooplive.co.kr'},
  idPattern: '^[1-9]\\d{0,11}$',
  defaultFeed: 'sexyDance',
  feeds: [{key: 'sexyDance', label: 'Sexy dance'}, {key: 'bikini', label: 'Bikini'}, {key: 'lingerie', label: 'Lingerie'}],
  VOD: 'https://vod.sooplive.co.kr/player/',
  validId(value) {
    const id = String(value || '');
    if (!/^[1-9]\d{0,11}$/.test(id)) throw Park.error('NOT_FOUND', 'Video not found');
    return id;
  },
  async json(url, options = {}, post = false) {
    const request = {...options, readOnly: true, timeout: 15000, headers: {Referer: 'https://vod.sooplive.co.kr/', ...options.headers}};
    const response = post ? await this.http.post(url, request) : await this.http.get(url, request);
    if (!response.ok) throw Park.error('HTTP', 'Video request failed', {status: response.status});
    try { return response.json(); } catch (_) { throw Park.error('PARSE', 'Invalid video data'); }
  },
  matchesFocus(row) {
    // Use the original site's work type and tags; do not substitute the age rating or search titles for content classification.
    if (row?.file_type !== this.FILE_TYPE || String(row?.vod_category) !== '00130000') return false;
    const tags = (Array.isArray(row.hash_tags) ? row.hash_tags : []).filter(x => typeof x === 'string').map(x => x.trim());
    const has = pattern => tags.some(tag => pattern.test(tag));
    return has(/^(?:섹시댄스|섹시여캠|섹시남캠|비키니|란제리)$/) ||
      (has(/^(?:여캠|남캠|신입여캠|신입남캠)$/) && has(/^섹시$/) && has(/^댄스$/));
  },
  cover(value) {
    // Older data on the original site still has HTTP images, so always upgrade to HTTPS; the image CDN changes hosts, so only require a public address.
    let image;
    try { image = new URL(value); } catch (_) { return ''; }
    if (!['http:', 'https:'].includes(image.protocol)) return '';
    image.protocol = 'https:';
    return Park.url.parse(image.href, this.VOD, [image.hostname])?.href || '';
  },
  tags(values) {
    const tags = (Array.isArray(values) ? values : []).filter(x => typeof x === 'string' && x.trim()).map(x => ({name: x.trim(), keyword: x.trim()}));
    return tags.length ? [{namespace: 'tag', label: 'Tags', tags}] : [];
  },
  duration(row) {
    const milliseconds = Number(row.total_file_duration ?? row.vod_duration);
    if (Number.isFinite(milliseconds) && milliseconds > 0) return milliseconds / 1000;
    const parts = String(row.duration || '').split(':');
    return parts.length >= 2 && parts.every(x => /^\d+$/.test(x)) ? parts.reduce((seconds, x) => seconds * 60 + Number(x), 0) : undefined;
  },
  item(row) {
    if (!this.matchesFocus(row)) return null;
    const id = String(row.title_no || ''), title = String(row.title || '').trim();
    if (!/^[1-9]\d{0,11}$/.test(id) || !title) return null;
    if (Number(row.grade) >= 19 || row.ppv || row.ppv_yn === 'Y' || Number(row.fan_flag) > 0 || Number(row.subs_flag) > 0 || (row.auth && row.auth !== 'OPEN_ALL')) return null;
    const vertical = row.v_thumb || (row.use_vertical_thumbnail ? row.vertical_thumbnail_path : '');
    const cover = this.cover(vertical || row.thumbnail_path || row.thumbnail);
    return {id, title, cover, coverBlurred: Number(row.grade) >= 19, coverAspect: vertical ? 9 / 16 : 16 / 9,
      url: this.VOD + id, mediaKind: 'video', authors: row.user_nick ? [String(row.user_nick)] : [],
      tags: this.tags(row.hash_tags), views: Number(row.view_cnt) || 0, uploaded: row.reg_date || undefined, duration: this.duration(row), chapters: null};
  },
  async feed(key, req = {}) {
    const queries = {sexyDance: '섹시댄스', bikini: '비키니', lingerie: '란제리'};
    if (!Object.prototype.hasOwnProperty.call(queries, key)) throw Park.error('CONFIG', 'Unknown video feed');
    // Topic sections search by the original site's tags, so a keyword cannot match a title that lacks the corresponding tag.
    return this.vodList({...req, keyword: queries[key]}, true);
  },
  async search(req = {}) {
    return this.vodList(req, false);
  },
  async vodList(req, byTag) {
    const page = Math.max(1, Math.floor(Number(req.page) || 1)), keyword = String(req.keyword || '').trim();
    if (!keyword) return {items: [], page, hasNext: false};
    const data = await this.json('https://sch.sooplive.co.kr/api.php', {params: {
      l: 'DF', m: 'vodSearch', w: 'webk', isMobile: 0, szType: 'json', c: 'UTF-8', v: '5.0',
      tab: 'vod', isHashSearch: byTag ? 1 : 0, szKeyword: keyword, szFileType: this.FILE_TYPE,
      szTerm: '1year', nPageNo: page, nListCnt: byTag ? 60 : 30, location: 'total_search', szOrder: 'view_cnt',
    }});
    if (Number(data?.RESULT) !== 1 || !Array.isArray(data.DATA) || typeof data.HAS_MORE_LIST !== 'boolean' ||
        data.DATA.some(row => !row || !row.title_no || !row.title || typeof row.file_type !== 'string')) {
      throw Park.error('PARSE', 'Invalid video data');
    }
    // Empty filter pages keep the original site's pagination state and do not fall back to unrelated entertainment videos.
    return {items: data.DATA.map(row => this.item(row)).filter(Boolean), page, hasNext: data.HAS_MORE_LIST};
  },
  async metadata(value) {
    const id = this.validId(value);
    const response = await this.json('https://api.m.sooplive.co.kr/station/video/a/view', {form: {nTitleNo: id, nApiLevel: 10}, headers: {Referer: this.VOD + id}}, true);
    const data = response?.data;
    if (Number(data?.code) === -6221) throw Park.error('NOT_FOUND', 'Video not found');
    if (Number(data?.code) === -6205) throw Park.error('AUTH', 'This video is currently unavailable');
    if (Number(response?.result) !== 1 || !data || typeof data !== 'object') throw Park.error('PARSE', 'Invalid video data');
    if (Number(data.code) < 0) throw Park.error('UNSUPPORTED', 'This video is currently unavailable');
    if (String(data.title_no) !== id) throw Park.error('NOT_FOUND', 'Video not found');
    if (!this.matchesFocus(data)) throw Park.error('UNSUPPORTED', 'This video is outside the source content scope');
    if (data.adult_status === 'notLogin' || data.sub_upload_type || data.is_paid || data.is_ppv) {
      throw Park.error('LOGIN_REQUIRED', 'This video requires verification or a subscription on the original site');
    }
    if (data.flag !== 'SUCCEED' || Number(data.is_public) !== 1) throw Park.error('UNSUPPORTED', 'This video is currently unavailable');
    if (!data.title || !Array.isArray(data.files)) throw Park.error('PARSE', 'Invalid video data');
    return data;
  },
  parts(data) {
    if (!data.files.length || data.files.some(file => file?.hide !== 'N')) throw Park.error('UNSUPPORTED', 'This video is currently unavailable');
    const parts = data.files.map(file => {
      const id = String(file.file_info_key || (Number.isSafeInteger(Number(file.idx)) && Number(file.idx) > 0 ? file.idx : ''));
      if (!/^[A-Za-z0-9_-]{1,128}$/.test(id) || !Number.isInteger(Number(file.file_order)) || Number(file.file_order) < 1) throw Park.error('PARSE', 'Invalid video data');
      return {id, order: Number(file.file_order), file};
    }).sort((a, b) => a.order - b.order);
    if (new Set(parts.map(x => x.id)).size !== parts.length || new Set(parts.map(x => x.order)).size !== parts.length) throw Park.error('PARSE', 'Invalid video data');
    if (this.FILE_TYPE === 'CATCH' && parts.length !== 1) throw Park.error('UNSUPPORTED', 'This video is currently unavailable');
    return parts;
  },
  async comments(value, req = {}) {
    const id = this.validId(value), page = Math.max(1, Math.floor(Number(req.page) || 1));
    if (req.parentId || (req.sort && req.sort !== 'default')) throw Park.error('UNSUPPORTED', 'This comment operation is unavailable');
    let previous = [];
    if (req.cursor) {
      let state; try { state = JSON.parse(req.cursor); } catch (_) {}
      if (!state || state.work !== id || state.page !== page || !Array.isArray(state.ids)) throw Park.error('CONFIG', 'Invalid comment parameters');
      previous = state.ids;
    }
    const result = await this.json('https://api.m.sooplive.co.kr/station/comment/a/list', {
      form: {nTitleNo: id, nPageNo: page, nOrderType: '1', nRowsPerPage: 20}, headers: {Referer: this.VOD + id},
    }, true);
    const data = result?.data;
    if (Number(result?.result) !== 1 || !Array.isArray(data?.list) || typeof data.has_more !== 'boolean') throw Park.error('PARSE', 'Invalid comment data');
    const seen = new Set(previous), items = [];
    for (const row of data.list) {
      const commentId = String(row.p_comment_no || '');
      if (!/^[1-9]\d*$/.test(commentId) || seen.has(commentId)) continue;
      const body = Park.comments.html(String(row.comment || ''), this.VOD + id);
      const image = Park.comments.url(row.image_url, this.VOD);
      if (image) body.push({type: 'image', url: image});
      if (!body.length) continue;
      seen.add(commentId);
      items.push({id: commentId, author: {name: String(row.user_nick || ''), avatar: Park.comments.url(row.profile_img, this.VOD)},
        body, date: row.reg_date || undefined, likes: Number(row.like_cnt) || 0, replyCount: Number(row.c_comment_cnt) || 0});
    }
    if (data.list.length && !items.length && !data.list.every(row => previous.includes(String(row.p_comment_no)))) throw Park.error('PARSE', 'Invalid comment data');
    const hasNext = data.has_more && items.length > 0;
    return {items, page, total: Number(data.comment_cnt) || 0, hasNext,
      cursor: hasNext ? JSON.stringify({work: id, page: page + 1, ids: [...seen]}) : null};
  },
  async detail(value) {
    const id = this.validId(value), data = await this.metadata(id), parts = this.parts(data);
    const cover = this.cover(data.thumb);
    // The detail thumb is a landscape cover; do not infer the cover aspect ratio from the video resolution.
    return {id, title: String(data.title), cover, coverAspect: 16 / 9,
      url: this.VOD + id, mediaKind: 'video', authors: data.writer_nick ? [String(data.writer_nick)] : [],
      tags: this.tags(data.hash_tags), duration: this.duration(data), views: Number(data.view_cnt) || 0, uploaded: data.write_tm || undefined,
      chapters: parts.length > 1 ? parts.map(part => ({id: part.id, title: String(part.order)})) : null,
      singleChapterId: parts.length === 1 ? parts[0].id : undefined};
  },
  async videos(value, episodeId = '_') {
    // Fetch media again on every playback; both detail and playback validate the type and content scope, and preview cannot bypass that.
    const data = await this.metadata(value), parts = this.parts(data);
    const part = episodeId === '_' && parts.length === 1 ? parts[0] : parts.find(x => x.id === episodeId);
    if (!part) throw Park.error('NOT_FOUND', 'Video not found');
    // The VOD CDN is chosen by the original site and authorized per session; only validate public HTTPS and the HLS path.
    let url = null;
    try { const u = new URL(String(part.file.file || ''), this.VOD); url = Park.url.parse(u.href, this.VOD, [u.hostname]); } catch (_) {}
    if (!url || !/\.m3u8$/i.test(url.pathname)) throw Park.error('UNSUPPORTED', 'This video is currently unavailable');
    return [{url: url.href, format: 'hls', label: 'Original quality', preferred: true, headers: {Referer: this.VOD + this.validId(value)}}];
  },
});

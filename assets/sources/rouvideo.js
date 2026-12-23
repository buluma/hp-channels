/* rou.video adult video source: video library, categories, search and native PNG-HLS playback. */
Park.register({
  i18n: {
    "zh-Hant": {
      "肉视频": "肉視頻",
      "肉视频短剧": "肉視頻短劇",
      "成人视频库，支持分类、搜索与原生 HLS 播放": "成人影片庫，支援分類、搜尋與原生 HLS 播放",
      "AI短剧，支持推荐、搜索和分集播放": "AI短劇，支援推薦、搜尋和分集播放",
      "国产AV": "國產AV",
      "麻豆传媒": "麻豆傳媒",
      "自拍流出": "自拍流出",
      "探花": "探花",
      "现代": "現代",
      "都市": "都市",
      "熟女": "熟女"
    },
    "ja": {
      "肉视频": "RouVideo",
      "肉视频短剧": "RouVideo ショートドラマ",
      "成人视频库，支持分类、搜索与原生 HLS 播放": "カテゴリ、検索、ネイティブ HLS 再生に対応する成人動画",
      "AI短剧，支持推荐、搜索和分集播放": "おすすめ、検索、エピソード再生に対応する AI ショートドラマ",
      "国产AV": "中国AV",
      "麻豆传媒": "麻豆メディア",
      "自拍流出": "自撮り",
      "探花": "出会い動画",
      "现代": "現代",
      "都市": "都市",
      "熟女": "熟女"
    },
    "ko": {
      "肉视频": "RouVideo",
      "肉视频短剧": "RouVideo 숏드라마",
      "成人视频库，支持分类、搜索与原生 HLS 播放": "분류, 검색 및 기본 HLS 재생을 지원하는 성인 동영상",
      "AI短剧，支持推荐、搜索和分集播放": "추천, 검색 및 회차별 재생을 지원하는 AI 숏드라마",
      "国产AV": "중국 AV",
      "麻豆传媒": "마도우 미디어",
      "自拍流出": "셀프 촬영",
      "探花": "만남 영상",
      "现代": "현대",
      "都市": "도시",
      "熟女": "성숙한 여성"
    },
    "en": {
      "肉视频": "RouVideo",
      "肉视频短剧": "RouVideo Shorts",
      "成人视频库，支持分类、搜索与原生 HLS 播放": "Adult video library with categories, search and native HLS playback",
      "AI短剧，支持推荐、搜索和分集播放": "AI short dramas with recommendations, search and episode playback",
      "国产AV": "Chinese AV",
      "麻豆传媒": "Madou Media",
      "自拍流出": "Amateur",
      "探花": "Dating videos",
      "现代": "Modern",
      "都市": "Urban",
      "熟女": "Mature"
    },
    "es": {
      "肉视频": "RouVideo",
      "肉视频短剧": "Series cortas RouVideo",
      "成人视频库，支持分类、搜索与原生 HLS 播放": "Vídeos para adultos con categorías, búsqueda y reproducción HLS nativa",
      "AI短剧，支持推荐、搜索和分集播放": "Series cortas de IA con recomendaciones, búsqueda y episodios",
      "国产AV": "AV chino",
      "麻豆传媒": "Madou Media",
      "自拍流出": "Aficionados",
      "探花": "Vídeos de citas",
      "现代": "Moderno",
      "都市": "Urbano",
      "熟女": "Maduras"
    },
    "ru": {
      "肉视频": "RouVideo",
      "肉视频短剧": "Мини-сериалы RouVideo",
      "成人视频库，支持分类、搜索与原生 HLS 播放": "Видео для взрослых с категориями, поиском и встроенным HLS-плеером",
      "AI短剧，支持推荐、搜索和分集播放": "ИИ-мини-сериалы с рекомендациями, поиском и просмотром по сериям",
      "国产AV": "Китайское AV",
      "麻豆传媒": "Madou Media",
      "自拍流出": "Любительское",
      "探花": "Видео знакомств",
      "现代": "Современность",
      "都市": "Город",
      "熟女": "Зрелые"
    },
    "ar": {
      "肉视频": "RouVideo",
      "肉视频短剧": "مسلسلات RouVideo القصيرة",
      "成人视频库，支持分类、搜索与原生 HLS 播放": "مكتبة فيديو للبالغين مع تصنيفات وبحث وتشغيل HLS مدمج",
      "AI短剧，支持推荐、搜索和分集播放": "مسلسلات قصيرة بالذكاء الاصطناعي مع توصيات وبحث وحلقات",
      "国产AV": "أفلام صينية للبالغين",
      "麻豆传媒": "Madou Media",
      "自拍流出": "هواة",
      "探花": "فيديوهات مواعدة",
      "现代": "حديث",
      "都市": "حضري",
      "熟女": "ناضجات"
    }
  },
  key: 'rouvideo', name: '肉视频', version: '0.0.5', minAppVersion: '0.9.2', type: 'video', category: 'adult', color: '#E85D75',
  description: '成人视频库，支持分类、搜索与原生 HLS 播放', homepage: 'https://rou.video', domains: ['rou.video'], language: 'zh',
  linkPatterns: ['rou\\.video/v/([a-z0-9]+)(?:[/?#]|$)'], idPattern: '^[a-z0-9]{10,40}$',
  imageNetwork: {mode: 'browser', origin: 'https://rou.video', domains: ['v.rn252.xyz']},
  imageHeaders: {Referer: 'https://rou.video/'},
  media: {mode: 'native', scope: 'session', origin: 'https://rou.video'},
  network: {mode: 'native', vpnHint: true}, defaultFeed: 'recommend', searchHint: '搜索作品名或标签',
  feeds: [
    {key: 'recommend', label: '推荐'},
    {key: 'latest', label: '最新'},
    {key: 'category', label: '分类', options: [{key: 'category', label: '分类', type: 'select', default: 'all', values: [
      {value: 'all', label: '全部'}, {value: '自拍流出', label: '自拍流出'}, {value: '國產AV', label: '国产AV'}, {value: '探花', label: '探花'}, {value: '日本', label: '日本'}, {value: '麻豆傳媒', label: '麻豆传媒'}, {value: 'OnlyFans', label: 'OnlyFans'},
    ]}]},
  ],
  BASE: 'https://rou.video',
  id(value) { const id = String(value || ''); if (!/^[a-z0-9]{10,40}$/.test(id)) throw Park.error('NOT_FOUND', '影片编号无效'); return id; },
  page(value) { const page = value == null ? 1 : Number(value); if (!Number.isSafeInteger(page) || page < 1 || page > 100000) throw Park.error('CONFIG', '视频列表地址无效'); return page; },
  // The image CDN changes hosts, so only require a public HTTPS address.
  absolute(value) { if (typeof value !== 'string' || !value) return ''; try { const u = new URL(value.trim(), this.BASE); return Park.url.parse(u.href, this.BASE, [u.hostname])?.href || ''; } catch (_) { return ''; } },
  async data(path, params) {
    const r = await this.http.get(this.BASE + path, {params, headers: {Referer: this.BASE + '/'}});
    if (r.status === 404) throw Park.error('NOT_FOUND', '影片不存在');
    if (!r.ok) throw Park.error('HTTP', '成人视频请求失败', {status: r.status});
    Park.url.response(this, r, this.BASE + path);
    return this.routeData(r.body, '成人视频详情解析失败');
  },
  // The site ships each page's data as a script expression. Read only its literals and back references; never run it.
  routeData(html, message) {
    const fail = () => { throw Park.error('PARSE', message); }, marker = '$_TSR.router=($R=>', refs = new Map();
    let i = html.indexOf(marker);
    if (i < 0) fail();
    i += marker.length;
    const token = pattern => { pattern.lastIndex = i; const m = pattern.exec(html); if (m) i += m[0].length; return m; };
    const string = () => {
      const m = token(/"(?:[^"\\]|\\.)*"/y);
      if (!m) fail();
      try { return JSON.parse(m[0].replace(/\\(?:x([0-9a-fA-F]{2})|.)/g, (all, hex) => hex ? '\\u00' + hex : all)); } catch (_) { return fail(); }
    };
    const value = depth => {
      if (depth > 40) fail();
      if (html[i] === '"') return string();
      if (html[i] === '[') {
        const out = [];
        for (i++; html[i] !== ']';) { out.push(value(depth + 1)); if (html[i] === ',') i++; else if (html[i] !== ']') fail(); }
        i++; return out;
      }
      if (html[i] === '{') {
        const out = Object.create(null);
        for (i++; html[i] !== '}';) {
          const key = html[i] === '"' ? string() : token(/[\w$]+/y)?.[0];
          if (key == null || html[i++] !== ':') fail();
          out[key] = value(depth + 1);
          if (html[i] === ',') i++; else if (html[i] !== '}') fail();
        }
        i++; return out;
      }
      const ref = token(/\$R\[(\d+)\](=?)/y);
      if (ref) { if (ref[2]) refs.set(ref[1], value(depth + 1)); return refs.get(ref[1]); }
      const literal = token(/!0|!1|null|void 0|-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/yi)?.[0];
      if (literal === undefined) fail();
      return literal === '!0' ? true : literal === '!1' ? false : literal === 'null' ? null : literal === 'void 0' ? undefined : Number(literal);
    };
    const matches = value(0)?.matches, route = Array.isArray(matches) ? matches.at(-1) : null;
    if (route?.s !== 'success' || !route.l || typeof route.l !== 'object') fail();
    return route.l;
  },
  duration(value) {
    const total = Math.round(Number(value));
    if (!(total > 0)) return '';
    const hours = Math.floor(total / 3600), minutes = Math.floor(total / 60) % 60, pad = n => String(n).padStart(2, '0');
    return (hours ? hours + ':' + pad(minutes) : minutes) + ':' + pad(total % 60);
  },
  cards(rows) {
    if (!Array.isArray(rows)) throw Park.error('PARSE', '成人视频详情解析失败');
    const out = [], seen = new Set();
    for (const row of rows) {
      const id = String(row?.id || ''), title = String(row?.name || '').trim(), tags = Array.isArray(row?.tags) ? row.tags : [];
      // AI drama episodes belong to the separate drama plugin.
      if (!/^[a-z0-9]{10,40}$/.test(id) || !title || seen.has(id) || tags.includes('AI短劇')) continue;
      seen.add(id); out.push({id, title, cover: this.absolute(row.coverImageUrl), coverAspect: 16 / 10,
        duration: this.duration(row.duration), views: Number(row.viewCount) || 0, url: this.BASE + '/v/' + id});
    }
    return out;
  },
  pageInfo(data, page) {
    const totalPages = Number(data.totalPage);
    if (!Number.isSafeInteger(totalPages) || totalPages < 0) throw Park.error('PARSE', '成人视频详情解析失败');
    return {page, totalPages, hasNext: totalPages > page};
  },
  async feed(key, req = {}) {
    const page = this.page(req.page), options = req.options || {};
    let path;
    if (key === 'recommend') { if (page > 1) return {items: [], page, totalPages: 1, hasNext: false}; path = '/home'; }
    else if (key === 'latest') path = '/v?order=createdAt&page=' + page;
    else if (key === 'category') { const tag = String(options.category || 'all'); if (!this.feeds[2].options[0].values.some(v => v.value === tag)) throw Park.error('CONFIG', '视频列表地址无效'); path = tag === 'all' ? '/v?page=' + page : '/t/' + encodeURIComponent(tag) + '?page=' + page; }
    else throw Park.error('CONFIG', '未知视频列表');
    const data = await this.data(path);
    // Home mixes video rows with drama series; only videos have a duration.
    const rows = key === 'recommend' ? Object.values(data).filter(Array.isArray).flat().filter(row => Number(row?.duration) > 0) : data.videos;
    const items = this.cards(rows);
    if (!items.length && page === 1) throw Park.error('PARSE', '成人视频详情解析失败');
    return {...(key === 'recommend' ? {page, totalPages: 1, hasNext: false} : this.pageInfo(data, page)), items};
  },
  async search(req = {}) {
    const keyword = String(req.keyword || '').trim(), page = this.page(req.page);
    if (!keyword) return {items: [], page, totalPages: 0, hasNext: false};
    const data = await this.data('/search', {q: keyword, page});
    return {...this.pageInfo(data, page), items: this.cards(data.videos)};
  },
  async detail(value) {
    const id = this.id(value), {video} = await this.data('/v/' + id);
    const title = String(video?.name || '').trim(), cover = this.absolute(video?.coverImageUrl);
    if (video?.id !== id || !title || !cover) throw Park.error('PARSE', '成人视频详情解析失败');
    const tags = [...new Set((Array.isArray(video.tags) ? video.tags : []).map(t => String(t).trim()).filter(Boolean))].map(name => ({name, keyword: name}));
    return {id, title, url: this.BASE + '/v/' + id, cover, coverAspect: 16 / 10, duration: this.duration(video.duration), views: Number(video.viewCount) || 0,
      description: String(video.description || ''), uploaded: String(video.createdAt || ''), tags: tags.length ? [{namespace: 'tag', label: '标签', tags}] : []};
  },
  async videos(value) { const id = this.id(value); return [{quality: 0, label: '原画', url: this.BASE + '/api/hls/' + id, headers: {Referer: this.BASE + '/v/' + id}, preferred: true, format: 'hls'}]; },
});

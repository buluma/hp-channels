/* 123AV: read declared player data and JSON; never execute remote scripts. */
Park.register({
  key: 'av123', name: '123AV', version: '0.0.17', minAppVersion: '0.13.6', type: 'video', category: 'jav', color: '#EF4444',
  description: 'JAV videos with recommendations, popular lists, search and HLS playback',
  homepage: 'https://123av.com', domains: ['123av.com', 'sadie-shop.site'], language: 'zh-Hans',
  network: {mode: 'browser', origin: 'https://123av.com', vpnHint: true},
  media: {mode: 'native', scope: 'session', origin: 'https://sadie-shop.site'},
  imageHeaders: {Referer: 'https://123av.com/'},
  linkPatterns: ['123av\\.com/(?:en|cn|tw|ja|ko|th|ms|id|fil|hi|vi|de|fr)/v/([a-z0-9][a-z0-9_-]{1,120})(?:[/?#]|$)'],
  idPattern: '^[a-z0-9][a-z0-9_-]{1,120}$', idExample: 'ipzz-964',
  defaultFeed: 'recommended', feeds: [{key: 'recommended', label: 'Recommended'}, {key: 'hot', label: 'Popular'},
    {key: 'new', label: 'New releases'}, {key: 'recent', label: 'Recently updated'},
    {key: 'categories', label: 'Categories', options: [{key: 'category', label: 'Categories', type: 'select', default: '', dynamic: true, values: []}]}],
  searchHint: 'Search by video code, title, or performer',
  settings: [{key: 'quality', type: 'select', label: 'Default quality', default: '1080', options: [
    {value: '1080', label: '1080P'}, {value: '720', label: '720P'}, {value: '480', label: '480P'}]}],
  BASE: 'https://123av.com',
  identity(id, labels = '') {
    const code = id.replace(/(?:-(?:uncensored-leaked|uncensored|chinese-subtitle|english-subtitle))+$/, '');
    const editions = [], text = id + ' ' + labels;
    if (/uncensored-leaked/i.test(text)) editions.push('Uncensored leak');
    else if (/uncensored|无码|無碼/i.test(text)) editions.push('Uncensored');
    else if (/有码|有碼|^censored$/i.test(labels.trim())) editions.push('Censored');
    if (/chinese-subtitle|中文字幕/i.test(text)) editions.push('Chinese subtitles');
    if (/english-subtitle|英文字幕/i.test(text)) editions.push('English subtitles');
    return {workCode: /^(?:\d{0,4}[a-z]{2,12}-\d{2,8}[a-z]?|fc2-ppv-\d{2,12})$/i.test(code) ? code.toUpperCase() : '', editions};
  },
  variants(doc, id) {
    const code = this.identity(id).workCode, items = [];
    if (!code) return items;
    for (const a of doc.querySelectorAll('a[href]')) {
      let url;
      try { url = new URL(a.getAttribute('href'), this.BASE); } catch (_) { continue; }
      const match = /^\/cn\/v\/([a-z0-9][a-z0-9_-]{1,120})$/.exec(url.pathname);
      if (url.origin !== this.BASE || url.search || url.hash || !match || match[1] === id || items.some(item => item.id === match[1])) continue;
      const identity = this.identity(match[1], a.classList.contains('watch__version') ? Park.html.text(a) : '');
      if (identity.workCode === code) items.push({id: match[1], title: Park.html.text(a) || match[1].toUpperCase(), ...identity});
    }
    return items;
  },
  validId(id) {
    const value = String(id).toLowerCase();
    if (!/^[a-z0-9][a-z0-9_-]{1,120}$/.test(value)) throw Park.error('NOT_FOUND', 'Invalid video code');
    return value;
  },
  literal(value) {
    return value.replace(/\\(u[0-9a-f]{4}|x[0-9a-f]{2}|[\\/'"nrt])/gi, (_, e) =>
      e[0] === 'u' || e[0] === 'x' ? String.fromCharCode(parseInt(e.slice(1),16)) : ({n:'\n',r:'\r',t:'\t'})[e] || e);
  },
  duration(value) {
    if (!/^\d+$/.test(String(value))) return String(value || '');
    const n=Number(value);
    return `${Math.floor(n/3600)}:${String(Math.floor(n/60)%60).padStart(2,'0')}:${String(n%60).padStart(2,'0')}`;
  },
  async getPage(path, params = {}) {
    const r=await this.http.get(this.BASE + path,{params});
    if (r.status===404) throw Park.error('NOT_FOUND','Video not found');
    if (!r.ok) throw Park.error('HTTP', '123AV HTTP {value0}',{ params: {value0: r.status},status:r.status});
    if (r.body.length>4*1024*1024) throw Park.error('PARSE','The video page is too large');
    return Park.html.parse(r.body);
  },
  publicUrl(value, base = this.BASE) {
    // CDN hosts change, so only require a public HTTPS address; item identity is still validated against the site domain.
    try { const url = new URL(String(value).trim(), base); return Park.url.parse(url.href, base, [url.hostname]); } catch (_) { return null; }
  },
  cards(doc) {
    const items=[];
    for (const card of doc.querySelectorAll('.card')) {
      const a=card.querySelector('.card__title a[href]'), img=card.querySelector('img.card__img');
      const m=a && /^\/cn\/v\/([a-z0-9][a-z0-9_-]{1,120})(?:[?#]|$)/.exec(a.getAttribute('href') || '');
      const title=Park.html.text(a), cover=this.publicUrl(img?.getAttribute('src'))?.href || '';
      if (!m || !title || items.some(i=>i.id===m[1])) continue;
      items.push({id:m[1],title,cover,coverAspect:16/9,duration:this.duration(Park.html.text(card.querySelector('.card__dur'))), ...this.identity(m[1], Park.html.text(card.querySelector('.card__badge')))});
    }
    return items;
  },
  async listing(path, req, params = {}) {
    const page=Math.max(1,Math.floor(Number(req.page)||1));
    const doc=await this.getPage(path,{...params,...(page>1?{page}:{})});
    let totalPages=page;
    for (const a of doc.querySelectorAll('a[href]')) {
      const m=/[?&]page=(\d+)(?:&|$)/.exec(a.getAttribute('href') || '');
      if (m) totalPages=Math.max(totalPages,Number(m[1]));
    }
    return {items:this.cards(doc),page,totalPages,hasNext:page<totalPages};
  },
  // POST to the site's rec2 service with its public signature; null when it is unavailable.
  async recPost(key, path, json) {
    // Use an explicit request UA so the site's public signature uses the same value.
    const ua='Mozilla/5.0', timestamp=String(Math.floor(Date.now()/1000));
    let hash=0;
    for (const c of key+timestamp+ua) hash=((hash<<5)-hash+c.charCodeAt(0))|0;
    const r=await this.http.post('https://rec2.123av.com'+path,{mode:'native',headers:{'User-Agent':ua},
      params:{timestamp,signature:(hash>>>0).toString(16)},json});
    if (!r.ok || r.body.length>1024*1024) return null;
    try {return JSON.parse(r.body);} catch (_) {return null;}
  },
  async recItems(data) {
    const entries=Array.isArray(data.recomms)?data.recomms.slice(0,100):[];
    const codes=entries.filter(i=>i && /^[a-z0-9][a-z0-9_-]{1,120}$/i.test(i.code || ''));
    const hashes=await Park.crypto.md5Hex(codes.map(i=>i.code.toLowerCase()));
    return codes.map((i,n)=>({id:i.code.toLowerCase(),title:i.code+(i.title_cn?' — '+i.title_cn:''), ...this.identity(i.code.toLowerCase()),
      cover:'https://icdn.123av.me/img2/s360/'+hashes[n].slice(0,2)+'/'+i.code.toLowerCase()+'/cover.jpg',coverAspect:16/9,duration:this.duration(i.duration)}));
  },
  // The watch page loads similar videos in the browser from rec2 ("watch-similar").
  async relatedItems(doc, id) {
    const node=doc.querySelector('[x-data^="recommendation("]');
    const config=node && node.getAttribute('x-data') || '';
    const key=/\bkey:\s*'([a-f0-9-]{36})'/.exec(config);
    if (!key || !config.includes("base: 'https://rec2.123av.com'") || !config.includes("scenario: 'watch-similar'")) return [];
    if (!this.recUser) this.recUser=await Park.crypto.uuid();
    const data=await this.recPost(key[1],'/items/'+encodeURIComponent(id)+'/items',
      {count:12,target_user:this.recUser,included_properties:['code','title_cn','duration']});
    return data?(await this.recItems(data)).filter(i=>i.id!==id):[];
  },
  async recommendations(req) {
    const page=Math.max(1,Math.floor(Number(req.page)||1));
    if (page===1 || !this.recConfig) {
      const doc=await this.getPage('/cn');
      const node=doc.querySelector('[x-data^="recSections("]');
      const config=node && node.getAttribute('x-data') || '';
      const key=/\bkey:\s*'([a-f0-9-]{36})'/.exec(config);
      if (!key || !config.includes("base: 'https://rec2.123av.com'")) throw Park.error('PARSE','Recommendation settings are temporarily unavailable');
      this.recConfig={key:key[1],user:await Park.crypto.uuid()};
      this.recPages=new Map();
    }
    const previous=page>1 && this.recPages.get(page-1);
    if (page>1 && !previous) throw Park.error('CONFIG','Refresh recommendations and try again');
    const path=previous?'/next/items/'+encodeURIComponent(previous):'/users/'+this.recConfig.user+'/items';
    const data=await this.recPost(this.recConfig.key,path,previous?{count:12}:{count:12,scenario:'home-recommended',included_properties:['code','title_cn','duration']});
    if (!data) throw Park.error('HTTP','Recommendations are temporarily unavailable');
    const items=await this.recItems(data);
    const cursor=/^[a-f0-9]{16,128}$/.test(data.recomm_id || '')?data.recomm_id:'';
    if (cursor) this.recPages.set(page,cursor);
    if (this.recPages.size>100) this.recPages.delete(this.recPages.keys().next().value);
    return {items,page,hasNext:items.length>0 && !!cursor};
  },
  async feed(key, req) {
    if (key === 'categories') {
      const category = String(req.options?.category || '');
      if (category && !/^[a-z0-9-]{1,100}$/.test(category)) throw Park.error('CONFIG', 'Invalid category');
      return this.listing(category ? '/cn/genres/' + category : '/cn/recent', req);
    }
    if (key==='recommended') return this.recommendations(req);
    if (!['hot','new','recent'].includes(key)) throw Park.error('CONFIG','Unknown video list');
    return this.listing('/cn/'+key,req);
  },
  searchFilters: [{key: 'sort', label: 'Sort', default: 'relevant', values: [{value: 'relevant', label: 'Relevance'}, {value: 'release_date', label: 'Release date'}, {value: 'recent', label: 'Recently added'}, {value: 'hot', label: 'Popular'}, {value: 'today', label: 'Today'}, {value: 'week', label: 'This week'}, {value: 'month', label: 'This month'}]}],
  async search(req) {
    const category=(req.filters || {}).category;
    if (typeof category==='string' && /^\/cn\/(?:genres|actresses|makers|series|tags)\/[a-z0-9_%+-]+$/i.test(category)) return this.listing(category,req);
    const keyword=String(req.keyword || '').trim();
    if (!keyword) return {items:[],page:1,totalPages:1,hasNext:false};
    const sort = String(req.filters?.sort || 'relevant');
    if (!["relevant", "release_date", "recent", "hot", "today", "week", "month"].includes(sort)) throw Park.error('CONFIG', 'Invalid filter parameters');
    return this.listing('/cn/search',req,{keyword,sort});
  },
  async filterOptions(req) {
    if (req.scope !== 'feed' || req.feed !== 'categories' || req.filter !== 'category') return [];
    const doc = await this.getPage('/cn/genres'), options = [{value: '', label: 'All'}], seen = new Set();
    for (const a of doc.querySelectorAll('a[href]')) {
      const m = /^\/cn\/genres\/([a-z0-9-]{1,100})$/.exec(a.getAttribute('href') || '');
      const label = Park.html.text(a).replace(/\s+[\d,]+$/, '');
      if (!m || !label || seen.has(m[1])) continue;
      seen.add(m[1]); options.push({value: m[1], label});
      if (options.length >= 500) break;
    }
    if (!seen.size) throw Park.error('PARSE', 'No categories found');
    return options;
  },
  episodes(doc) {
    const node=doc.querySelector('.watch__main[x-data]');
    const m=node && /^player\(JSON\.parse\('((?:\\.|[^'\\])*)'\)/.exec(node.getAttribute('x-data') || '');
    if (!m) throw Park.error('UNSUPPORTED','Playback is temporarily unavailable');
    let data;
    try {data=JSON.parse(this.literal(m[1]));} catch (_) {throw Park.error('PARSE','Playback is temporarily unavailable');}
    if (!Array.isArray(data) || data.length>100) throw Park.error('PARSE','Playback is temporarily unavailable');
    return data.filter(e=>e && /^https:\/\/sadie-shop\.site\/e\/[a-z0-9_]+(?:\?[^\s#]*)?$/i.test(e.url || ''));
  },
  async detail(id) {
    id=this.validId(id);
    const doc=await this.getPage('/cn/v/'+id), title=Park.html.text(doc.querySelector('h1'));
    if (!title) throw Park.error('NOT_FOUND','Video not found');
    const episode=this.episodes(doc)[0];
    const poster=episode && /[?&]poster=([^&]+)/.exec(episode.url);
    let cover='';
    try {cover=poster?decodeURIComponent(poster[1]):'';} catch (_) {}
    cover=this.publicUrl(cover)?.href || '';
    const authors=[],tags=[]; let duration='',uploaded='';
    for (const row of doc.querySelectorAll('.watch__info-row')) {
      const name=Park.html.text(row.querySelector('dt')), value=Park.html.text(row.querySelector('dd'));
      if (name==='时长') duration=value;
      if (name==='发布日期') uploaded=value;
      for (const a of row.querySelectorAll('a[href]')) {
        const path=a.getAttribute('href') || '', label=Park.html.text(a);
        if (!/^\/cn\/(?:genres|actresses|makers|series|tags)\/[a-z0-9_%+-]+$/i.test(path) || !label) continue;
        if (path.startsWith('/cn/actresses/')) authors.push(label);
        tags.push({name:label,keyword:'',filters:{category:path}});
      }
    }
    return {id,title,cover,coverAspect:16/9,url:this.BASE+'/cn/v/'+id,authors,duration,uploaded, ...this.identity(id), variants:this.variants(doc,id),
      description:Park.html.text(doc.querySelector('.watch__desc-text')),tags:tags.length?[{namespace:'tag',label:'Tags',tags}]:[],related:await this.relatedItems(doc,id)};
  },
  async videos(id) {
    const doc=await this.getPage('/cn/v/'+this.validId(id));
    const episode=this.episodes(doc)[0];
    if (!episode) throw Park.error('UNSUPPORTED','Playback is temporarily unavailable');
    const token=/\/e\/([a-z0-9_]+)/i.exec(episode.url)[1];
    const origin='https://sadie-shop.site', referer=origin+'/e/'+token;
    const r=await this.http.get(origin+'/stream',{mode:'native',params:{id:token},headers:{Referer:referer}});
    if (!r.ok || r.body.length>1024*1024) throw Park.error('UNSUPPORTED','Playback is temporarily unavailable');
    let data;
    try {data=JSON.parse(r.body);} catch (_) {throw Park.error('PARSE','Playback is temporarily unavailable');}
    const url=data && data.media && data.media.stream;
    if (typeof url !== 'string' || !/^https:\/\/[^\s#]+\.m3u8(?:\?[^\s#]*)?$/.test(url)) throw Park.error('UNSUPPORTED','No HLS resolution is available for this video');
    return [{url,quality:Number(this.config.quality)||1080,label:'Original quality',format:'hls',preferred:true,headers:{Referer:referer,Origin:origin}}];
  },
});

// This plugin declares its own update subscription dimensions and keeps the existing browse entries.
Park.enableUpdateSubscriptions(Park.__pending, {"dimensions":[{"key":"search","label":"Search keyword","hint":"Enter a work, author or topic keyword"},{"key":"filter","label":"Tag or author filter","hint":"Add from the detail page tag menu"},{"key":"code","label":"Full catalogue code","hint":"Enter the full code, for example ABP-123"},{"key":"series","label":"Site series","hint":"Use the series link from the detail page"}],"seriesPattern":"^/cn/series/[a-z0-9_%+-]+$"});

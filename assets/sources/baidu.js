(function () {
'use strict';
const baiduUrl = (value, base = 'https://graph.baidu.com/') => {
  if (typeof value !== 'string' || !/^(https?:)?\/\//i.test(value)) return '';
  try { const url = new URL(value, base); return !url.username && !url.password && /^https?:\/\//i.test(url.href) ? url.href : ''; } catch (_) { return ''; }
};
const serviceUrl = value => { const url = baiduUrl(value); return /^https:\/\/graph\.baidu\.com\//.test(url) ? url : ''; };
const thumbnailUrl = value => {
  const url = baiduUrl(value, 'https://www.baidu.com/');
  // Baidu's image CDN API still returns HTTP; use its HTTPS URL so the plaintext link cannot be intercepted.
  return /^http:\/\/(?:[^/]+\.)?baidu\.com\//i.test(url) ? url.replace(/^http:/i, 'https:') : url;
};
const baiduCards = (doc) => {
  for (const script of doc.querySelectorAll('script')) {
    const text = script.textContent || '';
    if (!text.includes('window.cardData')) continue;
    const assignment = /window\.cardData\s*=\s*/.exec(text);
    if (!assignment || text[assignment.index + assignment[0].length] !== '[') throw Park.error('PARSE', 'Reverse search service returned invalid data');
    const start = assignment.index + assignment[0].length;
    let depth = 0, quoted = false, escaped = false;
    for (let i = start; i < text.length; i++) {
      const char = text[i];
      if (quoted) { if (escaped) escaped = false; else if (char === '\\') escaped = true; else if (char === '"') quoted = false; continue; }
      if (char === '"') quoted = true;
      else if (char === '[') depth++;
      else if (char === ']' && --depth === 0) {
        try { return JSON.parse(text.slice(start, i + 1)); } catch (_) { break; }
      }
    }
    throw Park.error('PARSE', 'Reverse search service returned invalid data');
  }
  return null;
};

Park.register({
  key: 'baidu', name: 'Baidu', version: '0.0.11', minAppVersion: '0.9.2', apiVersion: 2,
  type: 'comic', category: 'other', reverseSearchCategory: 'general',
  homepage: 'https://graph.baidu.com/',
  description: 'General reverse image search; coverage depends on the Baidu index',
  domains: ['baidu.com'],
  parseResults(data) {
    if (!Array.isArray(data)) throw Park.error('PARSE', 'Reverse search service returned invalid data');
    if (data.some(card => card?.cardName === 'noresult')) return [];
    const cards = [];
    for (const card of data) {
      if (!card || typeof card !== 'object') continue;
      if (!['same','simipic'].includes(card.cardName)) continue;
      const list = card?.tplData?.list;
      if (!Array.isArray(list)) throw Park.error('PARSE', 'Reverse search service returned invalid data');
      cards.push(...list);
    }
    if (cards.length > 1000) throw Park.error('PARSE', 'Reverse search service returned invalid data');
    return cards.map(item => {
      if (!item || typeof item !== 'object') throw Park.error('PARSE', 'Reverse search service returned invalid data');
      if (item.title != null && typeof item.title !== 'string' && !(Array.isArray(item.title) && item.title.every(value => typeof value === 'string'))) throw Park.error('PARSE', 'Reverse search service returned invalid data');
      const url = baiduUrl(item.url || item.fromUrl, 'https://www.baidu.com/');
      // The current similar-image API no longer returns page titles; show the real source URL directly and do not infer the work name.
      const title = Park.html.strip(Array.isArray(item.title) ? String(item.title[0] || '') : String(item.title || '')) || url;
      if (!url) throw Park.error('PARSE', 'Reverse search service returned invalid data');
      const thumbnail = thumbnailUrl(item.image_src) || thumbnailUrl(item.thumbUrl);
      return { title, url, images: thumbnail ? [{ url: thumbnail }] : [], details: { title: item.title, url, image: thumbnail, source: String(item.site_name || item.from || '') } };
    });
  },
  async reverseSearch(image) {
    const upload = await this.http.post('https://graph.baidu.com/upload', {
      headers: {'Acs-Token':'', Referer:'https://graph.baidu.com/', Origin:'https://graph.baidu.com'},
      multipart: { fields: { from: 'pc' }, file: { name: 'image', filename: 'image.png', mimeType: image.mimeType, base64: image.base64 } },
      timeout: 80000,
    });
    this.http.ensureOk(upload);
    let payload;
    try { payload = upload.json(); } catch (_) { throw Park.error('PARSE', 'Reverse search service returned invalid data'); }
    if (payload?.status === 1 && payload?.msg === 'Reject') throw Park.error('BLOCKED', 'Baidu rejected the image upload. Try again later or choose another image');
    if (payload?.status !== 0) throw Park.error('PARSE', 'Reverse search service returned invalid data');
    const resultUrl = serviceUrl(payload?.data?.url);
    if (!resultUrl) throw Park.error('PARSE', 'Reverse search service returned invalid data');
    if (new URL(resultUrl).pathname === '/errpage') throw Park.error('BLOCKED', 'Baidu rejected the image upload. Try again later or choose another image');
    const result = await this.http.get(resultUrl, { timeout: 80000 });
    this.http.ensureOk(result);
    const cards = baiduCards(Park.html.parse(result.body));
    if (cards === null) throw Park.error('PARSE', 'Reverse search service returned invalid data');
    if (cards.some(card => card?.cardName === 'captcha')) throw Park.error('BLOCKED', 'Baidu image search requires a verification step. Complete it on the Baidu site and try again later');
    if (cards.some(card => card?.cardName === 'noresult')) return [];
    const similar = cards.find(card => card?.cardName === 'simipic')?.tplData?.firstUrl;
    if (similar) {
      const nextUrl = serviceUrl(similar);
      if (!nextUrl) throw Park.error('PARSE', 'Reverse search service returned invalid data');
      const next = await this.http.get(nextUrl, { timeout: 80000 });
      this.http.ensureOk(next);
      const more = next.json();
      if (!Array.isArray(more?.data?.list)) throw Park.error('PARSE', 'Reverse search service returned invalid data');
      return this.parseResults([{ cardName: 'same', tplData: { list: cards.find(card => card?.cardName === 'same')?.tplData?.list || [] } }, {cardName:'simipic',tplData:{list:more.data.list}}]);
    }
    if (!cards.some(card => ['same','simipic','noresult'].includes(card?.cardName))) throw Park.error('PARSE', 'Reverse search service returned invalid data');
    return this.parseResults(cards);
  },
});
})();

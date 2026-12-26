(function () {
'use strict';
const absoluteUrl = (value, base = 'https://yandex.com/') => {
  if (typeof value !== 'string' || !/^(https?:)?\/\//i.test(value)) return '';
  let url;
  try { const parsed = new URL(value, base); if (parsed.username || parsed.password) return ''; url = parsed.href; } catch (_) { return ''; }
  return /^https?:\/\//i.test(url) ? url : '';
};

Park.register({
  key: 'yandex', name: 'Yandex', version: '0.0.4', minAppVersion: '0.9.2', apiVersion: 2,
  type: 'comic', category: 'other', reverseSearchCategory: 'general',
  homepage: 'https://yandex.com/images/',
  description: 'Reverse image search for source pages and similar images',
  domains: ['yandex.com'], network: { vpnHint: true },
  async reverseSearch(image) {
    const response = await this.http.post('https://yandex.com/images/search', {
      params: { rpt: 'imageview', cbir_page: 'sites' },
      multipart: { fields: { prg: '1' }, file: { name: 'upfile', filename: 'image.png', mimeType: image.mimeType, base64: image.base64 } },
      timeout: 80000,
    });
    this.http.ensureOk(response);
    const doc = Park.html.parse(response.body);
    const root = doc.querySelector('div.Root[id^="ImagesApp-"]');
    const stateText = Park.html.attr(root, 'data-state');
    if (!stateText) throw Park.error('PARSE', 'Reverse search service returned invalid data');
    let state;
    try { state = JSON.parse(stateText); } catch (_) { throw Park.error('PARSE', 'Reverse search service returned invalid data'); }
    const sites = state?.initialState?.cbirSites?.sites;
    if (!Array.isArray(sites) || sites.length > 1000) throw Park.error('PARSE', 'Reverse search service returned invalid data');
    const results = [];
    for (const site of sites) {
      if (!site || typeof site !== 'object') throw Park.error('PARSE', 'Reverse search service returned invalid data');
      const title = typeof site.title === 'string' ? Park.html.strip(site.title) : '';
      const url = absoluteUrl(site.url);
      if (!title || !url) throw Park.error('PARSE', 'Reverse search service returned invalid data');
      const thumbnail = absoluteUrl(site.thumb?.url, 'https://yandex.com/');
      const original = site.originalImage && typeof site.originalImage === 'object' ? site.originalImage : {};
      const originalUrl = absoluteUrl(original.url);
      results.push({
        title, url,
        description: String(site.description || site.domain || '').trim() || undefined,
        images: [...new Set([thumbnail, originalUrl].filter(Boolean))].map(url => ({url})),
        details: { title: site.title, domain: site.domain, description: site.description, originalImage: {width: original.width, height: original.height, url: originalUrl}, thumb: thumbnail },
      });
    }
    return results;
  },
});
})();

(function () {
'use strict';
const ehUrl = (value, base = 'https://e-hentai.org/', image = false) => {
  if (typeof value !== 'string' || !value.trim()) return '';
  try { const url = new URL(value, base); return !url.username && !url.password && url.protocol === 'https:' && (!url.port || url.port === '443') && (/(^|\.)e-hentai\.org$/i.test(url.hostname) || (image && /(^|\.)ehgt\.org$/i.test(url.hostname))) ? url.href : ''; } catch (_) { return ''; }
};

Park.register({
  key: 'ehentai_reverse', name: 'E-Hentai', version: '0.0.7', minAppVersion: '0.9.2', apiVersion: 2,
  type: 'comic', category: 'other', reverseSearchCategory: 'gallery',
  homepage: 'https://e-hentai.org/',
  description: 'Reverse search adult galleries with matching galleries and original tags',
  domains: ['e-hentai.org'], network: { vpnHint: true },
  parseResults(html) {
    const doc = Park.html.parse(html);
    if (/No hits found|No unfiltered results/i.test(html)) return [];
    const nodes = [...doc.querySelectorAll('.itg tr, .itg > .gl1t, .itg > .gl1e')], results = [];
    if (!nodes.length) throw Park.error('PARSE', 'Reverse search service returned invalid data');
    for (const node of nodes) {
      const titleNode = node.querySelector('.glink');
      const title = Park.html.text(titleNode);
      const linkNode = titleNode?.closest('a') || node.querySelector('a[href*="/g/"]');
      const url = ehUrl(Park.html.attr(linkNode, 'href'));
      if (!titleNode) continue;
      if (!title || !/^https:\/\/e-hentai\.org\/g\/\d+\/[a-f0-9]+\/$/i.test(url)) throw Park.error('PARSE', 'Reverse search service returned invalid data');
      const image = node.querySelector('.glthumb img, .gl1e img, .gl3t img');
      const thumbnail = ehUrl(Park.html.attr(image, 'data-src') || Park.html.attr(image, 'src'), 'https://e-hentai.org/', true);
      const tags = [...node.querySelectorAll('.gt[title], .gtl[title]')].map(el => Park.html.attr(el, 'title')).filter(Boolean);
      results.push({ title, url, images: thumbnail ? [{ url: thumbnail }] : [], details: { title, tags, category: Park.html.text(node.querySelector('.cs, .cn')), date: Park.html.text(node.querySelector('[id^="posted"]')) } });
    }
    if (!results.length) throw Park.error('PARSE', 'Reverse search service returned invalid data');
    if (results.length > 1000) throw Park.error('PARSE', 'Reverse search service returned invalid data');
    return results;
  },
  async reverseSearch(image) {
    if (this._searching) throw Park.error('CONFIG', 'A reverse search is still running. Try again shortly');
    this._searching = true;
    try {
      // The original site allows one search every three seconds; time from the end of the last response so consecutive uploads do not trigger empty responses.
      const delay = Math.max(0, 3100 - (Date.now() - (this._searchEnded || 0)));
      if (delay) await new Promise(resolve => setTimeout(resolve, delay));
      return await this.searchImage(image);
    } finally {
      this._searchEnded = Date.now();
      this._searching = false;
    }
  },
  async searchImage(image, retried = false) {
    const response = await this.http.post('https://upld.e-hentai.org/image_lookup.php', {
      multipart: { fields: { f_sfile: 'File Search', fs_similar: 'on' }, file: { name: 'sfile', filename: 'image.png', mimeType: image.mimeType, base64: image.base64 } },
      timeout: 90000, followRedirects: false,
    });
    // The upload API does not keep the checked options in Location, so the results page must explicitly carry the verified similarity search parameters.
    if ([302, 303].includes(response.status)) {
      const location = ehUrl(response.headers.location);
      if (!location) throw Park.error('PARSE', 'Reverse search service returned invalid data');
      const url = new URL(location);
      if (url.hostname !== 'e-hentai.org' || url.pathname !== '/' || !/^[a-f0-9]{40}$/i.test(url.searchParams.get('f_shash') || '')) throw Park.error('PARSE', 'Reverse search service returned invalid data');
      url.searchParams.set('fs_similar', 'on');
      const result = await this.http.get(url.href, {timeout:90000});
      this.http.ensureOk(result);
      return this.parseResults(result.body);
    }
    this.http.ensureOk(response);
    if (/Please wait a bit longer between each file search/i.test(response.body)) {
      if (!retried) {
        await new Promise(resolve => setTimeout(resolve, 4500));
        return this.searchImage(image, true);
      }
      throw Park.error('HTTP', 'Too many requests. Try again later.', {status: 429});
    }
    return this.parseResults(response.body);
  },
});
})();

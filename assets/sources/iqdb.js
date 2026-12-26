Park.register({
  key: 'iqdb', name: 'IQDB', version: '0.0.5', minAppVersion: '0.9.2', apiVersion: 2,
  type: 'comic', category: 'other', reverseSearchCategory: 'gallery', homepage: 'https://iqdb.org/',
  description: 'Find illustration sources; requests may queue at busy times',
  domains: ['iqdb.org'], network: { vpnHint: true },
  async reverseSearch(image) {
    const response = await this.http.post('https://iqdb.org/', {
      multipart: { file: { name: 'file', filename: 'image.png', mimeType: image.mimeType, base64: image.base64 } }, timeout: 80000,
    });
    this.http.ensureOk(response);
    const doc = Park.html.parse(response.body);
    if (!doc.querySelector('#pages') && !/No relevant matches|No matches found/i.test(response.body)) throw Park.error('PARSE', 'Reverse search service returned invalid data');
    const results = [];
    for (const table of doc.querySelectorAll('#pages table, #more1 table, #more2 table')) {
      const anchor = table.querySelector('td.image a');
      if (!anchor) continue;
      const score = Number((Park.html.text(table).match(/(\d+(?:\.\d+)?)% similarity/) || [])[1]);
      if (!Number.isFinite(score) || score < 0 || score > 100) throw Park.error('PARSE', 'Reverse search service returned invalid data');
      const href = Park.html.attr(anchor, 'href');
      if (!/^(https?:)?\/\//i.test(href)) throw Park.error('PARSE', 'Reverse search service returned invalid data');
      const url = href.startsWith('//') ? 'https:' + href : href;
      const label = Park.html.text(table.querySelectorAll('tr')[2]) || url;
      const tags = Park.html.attr(table.querySelector('td.image img'), 'alt').replace(/^.*?Tags:\s*/, '').replace(/^\[IMG\]$/, '');
      const thumbnail = Park.html.attr(table.querySelector('td.image img'), 'src');
      const links = Array.from(table.querySelectorAll('a[href]')).map(a => ({
        label: Park.html.text(a) || label,
        url: new URL(Park.html.attr(a, 'href'), 'https://iqdb.org/').href,
      })).filter(link => /^https?:\/\//i.test(link.url));
      results.push({
        title: label, description: tags, url, similarity: score,
        images: thumbnail ? [{ url: new URL(thumbnail, 'https://iqdb.org/').href }] : [],
        details: {
          matchType: Park.html.text(table.querySelector('th')) || 'Other results',
          metadata: Park.html.text(table), tags, links,
        },
      });
    }
    if (!results.length && !/No relevant matches|No matches found/i.test(response.body)) throw Park.error('PARSE', 'Reverse search service returned invalid data');
    return results.sort((a, b) => b.similarity - a.similarity);
  },
});

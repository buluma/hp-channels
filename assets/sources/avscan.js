Park.register({
  key: 'avscan', name: 'AVScan', version: '0.0.5', minAppVersion: '0.9.2', apiVersion: 2,
  type: 'comic', category: 'other', reverseSearchCategory: 'jav', homepage: 'https://avscan.cc/',
  description: 'Find JAV catalog numbers from screenshots; candidates and related images, personal non-commercial use',
  domains: ['avscan.cc'], network: { vpnHint: true },
  async reverseSearch(image) {
    const response = await this.http.post('https://avscan.cc/search', {
      multipart: { file: { name: 'file', filename: 'image.png', mimeType: image.mimeType, base64: image.base64 } }, timeout: 75000,
    });
    this.http.ensureOk(response);
    const data = response.json();
    if (!Array.isArray(data.results)) throw Park.error('PARSE', 'Reverse search service returned invalid data');
    return data.results.map(row => {
      if (!row || typeof row.best_similarity !== 'number' || !Number.isFinite(row.best_similarity) ||
          row.best_similarity < 0 || row.best_similarity > 100 || typeof row.video_code !== 'string' || !/^[A-Za-z0-9_-]{2,80}$/.test(row.video_code) ||
          !Array.isArray(row.frames)) throw Park.error('PARSE', 'Reverse search service returned invalid data');
      return {
        title: row.video_code, keyword: row.video_code, similarity: row.best_similarity,
        images: row.frames.map(frame => {
          if (!frame || typeof frame.thumb !== 'string' || !frame.thumb.trim()) throw Park.error('PARSE', 'Reverse search service returned invalid data');
          const url = new URL(frame.thumb, 'https://avscan.cc/').href;
          if (!/^https:\/\/avscan\.cc\//.test(url)) throw Park.error('PARSE', 'Reverse search service returned invalid data');
          return { url, label: frame.image_name, similarity: frame.similarity };
        }),
        details: row,
      };
    }).sort((a, b) => b.similarity - a.similarity);
  },
});

Park.register({
  key: 'anime_trace', name: 'AnimeTrace', version: '0.0.5', minAppVersion: '0.9.2', apiVersion: 2,
  type: 'comic', category: 'other', reverseSearchCategory: 'anime', homepage: 'https://www.animetrace.com/',
  description: 'Identify anime and Galgame characters and titles; verify candidates',
  domains: ['animetrace.com'], network: { vpnHint: true },
  async reverseSearch(image) {
    const response = await this.http.post('https://api.animetrace.com/v1/search', { json: { base64: image.base64 }, timeout: 75000 });
    this.http.ensureOk(response);
    const data = response.json();
    if (data.code !== 0 || !Array.isArray(data.data)) throw Park.error('PARSE', 'Reverse search service returned invalid data');
    const found = [];
    for (const face of data.data) {
      if (!Array.isArray(face.character)) throw Park.error('PARSE', 'Reverse search service returned invalid data');
      const { character, ...detection } = face;
      for (const row of character) {
        if (!row.work || !row.character) throw Park.error('PARSE', 'Reverse search service returned invalid data');
        found.push({
          title: row.work, keyword: row.work, description: row.character,
          uncertain: !!face.not_confident,
          details: { ...row, face: detection, ...(data.ai == null ? {} : { ai: data.ai }) },
        });
      }
    }
    return found;
  },
});

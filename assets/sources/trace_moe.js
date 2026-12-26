Park.register({
  key: 'trace_moe', name: 'trace.moe', version: '0.0.6', minAppVersion: '0.9.2', apiVersion: 2,
  type: 'comic', category: 'other', reverseSearchCategory: 'anime', homepage: 'https://trace.moe/',
  description: 'Find anime titles, episodes and timestamps from screenshots; limited free quota',
  domains: ['trace.moe'], network: { vpnHint: true },
  async reverseSearch(image) {
    if (this._searching) throw Park.error('CONFIG', 'A reverse search is still running. Try again shortly');
    this._searching = true;
    try {
      const response = await this.http.post('https://api.trace.moe/search?anilistInfo', {
        bodyBase64: image.base64, headers: { 'Content-Type': image.mimeType }, timeout: 75000,
      });
      if (response.status === 429 || response.status === 402) throw Park.error('HTTP', 'Too many requests, or the quota is used up. Try again later.', { status: response.status });
      this.http.ensureOk(response);
      const data = response.json();
      if (data.error || !Array.isArray(data.result)) throw Park.error('PARSE', 'Reverse search service returned invalid data');
      return data.result.map(row => {
        if (!row || typeof row.similarity !== 'number' || !Number.isFinite(row.similarity) ||
            row.similarity < 0 || row.similarity > 1 || !row.anilist || !row.anilist.id || !row.anilist.title) {
          throw Park.error('PARSE', 'Reverse search service returned invalid data');
        }
        const episode = Array.isArray(row.episode)
          ? (row.episode.map(v => v == null ? '' : String(v).trim()).filter(Boolean).join('-') || null)
          : (typeof row.episode === 'number' && Number.isFinite(row.episode)
            ? row.episode
            : (typeof row.episode === 'string' ? row.episode.trim() || null : null));
        const time = v => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 864000 ? v : null;
        return {
          title: row.anilist.title.native || row.anilist.title.romaji || row.anilist.title.english || row.filename,
          keyword: row.anilist.title.native || row.anilist.title.romaji || row.anilist.title.english || '',
          url: 'https://anilist.co/anime/' + row.anilist.id,
          similarity: row.similarity * 100, episode, from: time(row.from), to: time(row.to),
          images: row.image ? [{ url: row.image }] : [],
          details: row,
        };
      }).sort((a, b) => b.similarity - a.similarity);
    } finally { this._searching = false; }
  },
});

/* RedGifs: temporarily authorized API; the token is kept only in current runtime memory. */
Park.register({
  key: 'redgifs', name: 'RedGifs', version: '0.0.9', minAppVersion: '0.13.6', type: 'video', category: 'shortvideo', language: 'en',
  color: '#e52d27', homepage: 'https://www.redgifs.com/', description: 'Trending short videos, search and MP4 playback',
  domains: ['redgifs.com'], network: {mode: 'native', vpnHint: true}, media: {mode: 'native', scope: 'session', origin: 'https://www.redgifs.com'},
  imageNetwork: {mode: 'browser', origin: 'https://www.redgifs.com', domains: ['redgifs.com']},
  idPattern: '^[A-Za-z0-9]{4,64}$', defaultFeed: 'trending', feeds: [{key: 'trending', label: 'Popular', options: [{key: 'sort', label: 'Sort', default: 'trending', values: [{value: 'trending', label: 'Popular'}, {value: 'latest', label: 'Latest'}]}]},
    {key: 'categories', label: 'Tags', options: [
      {key: 'tagGroup', label: 'Index', default: 'popular', dynamic: true, values: []},
      {key: 'tagRange', label: 'Range', dynamic: true, dependsOn: ['tagGroup'], values: []},
      {key: 'tag', label: 'Tags', default: '', dynamic: true, dependsOn: ['tagGroup', 'tagRange'], values: []},
      {key: 'sort', label: 'Sort', default: 'trending', values: [{value: 'trending', label: 'Popular'}, {value: 'latest', label: 'Latest'}]},
    ]}],
  searchFilters: [{key: 'sort', label: 'Sort', default: 'trending', values: [{value: 'trending', label: 'Popular'}, {value: 'latest', label: 'Latest'}]}],
  token: null,
  async tagDirectory() {
    if (this.tagCache && Date.now() - this.tagCache.time < 300000) return this.tagCache.rows;
    const data = await this.http.json('https://api.redgifs.com/v1/tags');
    if (!Array.isArray(data?.tags)) throw Park.error('PARSE', 'Failed to parse category list');
    const seen = new Set(), rows = [];
    for (const row of data.tags) {
      const name = String(row?.name || '').trim();
      if (!name || name.length > 100 || seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase()); rows.push({name, count: Number(row.count) || 0});
    }
    if (!rows.length) throw Park.error('PARSE', 'No categories found');
    this.tagCache = {time: Date.now(), rows};
    return rows;
  },
  async filterOptions(req) {
    if (req.scope !== 'feed' || req.feed !== 'categories') return [];
    const rows = await this.tagDirectory(), group = String(req.values?.tagGroup || 'popular');
    const bucket = name => /^[a-z]/i.test(name) ? name[0].toLowerCase() : '09';
    if (req.filter === 'tagGroup') {
      const groups = new Set(rows.map(row => bucket(row.name)));
      return [{value: 'popular', label: 'Popular'}, ...['09', ...'abcdefghijklmnopqrstuvwxyz'].filter(x => groups.has(x)).map(x => ({value: x, label: x === '09' ? '0–9 / #' : x.toUpperCase()}))];
    }
    if (!/^(popular|09|[a-z])$/.test(group)) throw Park.error('CONFIG', 'Invalid filter parameters');
    const selected = group === 'popular' ? [...rows].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)) : rows.filter(row => bucket(row.name) === group).sort((a, b) => a.name.localeCompare(b.name));
    const count = Math.ceil(selected.length / 100);
    if (count > 500) throw Park.error('PARSE', 'Failed to parse category list');
    if (req.filter === 'tagRange') return Array.from({length: count}, (_, i) => ({value: String(i + 1), label: String(i * 100 + 1) + '–' + Math.min((i + 1) * 100, selected.length)}));
    if (req.filter !== 'tag') return [];
    const range = Number(req.values?.tagRange);
    if (!Number.isInteger(range) || range < 1 || range > count) throw Park.error('CONFIG', 'Invalid filter parameters');
    return [{value: '', label: 'All'}, ...selected.slice((range - 1) * 100, range * 100).map(row => ({value: row.name, label: row.name}))];
  },
  async auth() { const r = await this.http.get('https://api.redgifs.com/v2/auth/temporary', {timeout: 30000}); if (!r.ok) throw Park.error('HTTP', 'RedGifs authorization failed', {status: r.status}); const d = r.json(); if (!d?.token) throw Park.error('PARSE', 'RedGifs returned invalid data'); this.token = String(d.token); return this.token; },
  async api(path, params, retry = true) { if (!this.token) await this.auth(); const r = await this.http.get('https://api.redgifs.com' + path, {params, headers: {Authorization: 'Bearer ' + this.token}, timeout: 30000}); if (r.status === 401 && retry) { this.token = null; return this.api(path, params, false); } if (!r.ok) throw Park.error('HTTP', 'RedGifs request failed', {status: r.status}); try { return r.json(); } catch (_) { throw Park.error('PARSE', 'RedGifs returned invalid data'); } },
  validId(value) {
    const id = String(value || '');
    if (!/^[A-Za-z0-9]{4,64}$/.test(id)) throw Park.error('NOT_FOUND', 'Invalid short video ID');
    return id;
  },
  item(g) { const id = String(g?.id || ''); const title = String(g?.title || g?.name || id).trim(); const cover = String(g?.urls?.thumbnail || g?.urls?.sd || ''); if (!/^[A-Za-z0-9]{4,64}$/.test(id) || !title || !/^https:\/\//i.test(cover)) return null; return {id, title, cover, coverAspect: Number(g.width) && Number(g.height) ? Number(g.width) / Number(g.height) : 1, duration: Number(g.duration) || 0, url: 'https://www.redgifs.com/watch/' + id}; },
  async listing(req = {}, keyword) {
    const page = Math.max(1, Number(req.page) || 1), order = String(req.options?.sort || 'trending');
    if (!['trending', 'latest'].includes(order)) throw Park.error('CONFIG', 'Invalid filter parameters');
    const d = await this.api('/v2/gifs/search', {search_text: keyword === undefined ? '' : String(keyword).slice(0, 100), order, count: 20, page});
    if (!Array.isArray(d?.gifs)) throw Park.error('PARSE', 'RedGifs returned invalid data');
    const items = d.gifs.map(x => this.item(x)).filter(Boolean);
    if (d.gifs.length && !items.length) throw Park.error('PARSE', 'RedGifs returned invalid data');
    return {items, page, hasNext: Number(d?.pages || 0) > page || !!d?.cursor};
  },
  async feed(key, req = {}) { if (!['trending', 'categories'].includes(key)) throw Park.error('CONFIG', 'Unknown popular list'); const tag = String(req.options?.tag || ''); if (key === 'categories' && tag && !(await this.tagDirectory()).some(row => row.name === tag)) throw Park.error('CONFIG', 'Invalid filter parameters'); return this.listing(req, key === 'categories' ? tag : undefined); }, async search(req) { const q = String(req?.keyword || '').trim(); return this.listing({...req, options: req.filters}, q); },
  async detail(value) { const id = this.validId(value); const d = await this.api('/v2/gifs/' + id), item = this.item(d?.gif || d); if (!item) throw Park.error('NOT_FOUND', 'Short video not found'); return {...item, description: String(d?.gif?.description || ''), chapters: null, tags: []}; },
  async videos(value) { const d = await this.api('/v2/gifs/' + this.validId(value)); const g = d?.gif || d, urls = g?.urls || {}, out = []; for (const [label, url] of [['HD', urls.hd], ['SD', urls.sd]]) if (/^https:\/\//i.test(String(url))) out.push({url: String(url), format: 'mp4', label, headers: {Referer: 'https://www.redgifs.com/'}}); if (out[0]) out[0].preferred = true; if (!out.length) throw Park.error('UNSUPPORTED', 'This short video has no available MP4'); return out; },
});

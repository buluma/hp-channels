(() => {
const filters = defaultSort => [
  {key: 'age', label: 'Age rating', type: 'multi', default: ['general', 'r15', 'r18'], values: [
    {value: 'general', label: 'All ages'}, {value: 'r15', label: 'R15'}, {value: 'r18', label: 'R18'}]},
  {key: 'date', label: 'Upload date', default: 'alltime', values: [
    {value: 'alltime', label: 'All'}, {value: 'week', label: 'This week'}, {value: 'month', label: 'This month'}, {value: 'year', label: 'Past year'}]},
  {key: 'sort', label: 'Sort', default: defaultSort, values: [
    {value: 'relevanceDescending', label: 'Relevance'}, {value: 'dateDescending', label: 'Latest'},
    {value: 'viewsDescending', label: 'Popular'}, {value: 'likesDescending', label: 'Likes'}]},
  {key: 'min', label: 'Minimum duration (minutes)', type: 'number', default: 0},
  {key: 'max', label: 'Maximum duration (minutes)', type: 'number', default: 0},
  {key: 'tracks', label: 'Search track names', type: 'switch', default: false},
];
Park.register({
  key: 'jasmr', name: 'JASMR', version: '0.0.6', minAppVersion: '0.13.6',
  type: 'voice', category: 'asmr', color: '#675B83',
  description: 'Japanese voice works and videos; external subtitles are unavailable',
  homepage: 'https://www.jasmr.net', domains: ['jasmr.net'],
  network: {vpnHint: true},
  media: {mode: 'native', scope: 'session', origin: 'https://www.jasmr.net'},
  imageHeaders: {Referer: 'https://www.jasmr.net/'},
  defaultFeed: 'popular', feeds: [{key: 'popular', label: 'Popular', options: filters('viewsDescending')},
    {key: 'new', label: 'Latest', options: filters('dateDescending')}],
  searchFilters: filters('relevanceDescending'),
  linkPatterns: ['jasmr\\.net/watch/((?:RJ|BJ|VJ)[0-9]{5,12})(?:/|[?#]|$)'],
  idPattern: '^((?:RJ|BJ|VJ)[0-9]{5,12})$', idExample: 'RJ416386',
  BASE: 'https://www.jasmr.net',

  validId(value) {
    const id = String(value).toUpperCase();
    if (!/^(?:RJ|BJ|VJ)[0-9]{5,12}$/.test(id)) throw Park.error('NOT_FOUND', "This content doesn't exist or was removed");
    return id;
  },
  publicUrl(raw) {
    if (typeof raw !== 'string' || !raw) return '';
    let value;
    try { value = new URL(raw, this.BASE); } catch (_) { return ''; }
    if (value.protocol !== 'https:' || value.username || value.password || value.port || value.hash ||
        !(value.hostname === 'jasmr.net' || value.hostname.endsWith('.jasmr.net'))) return '';
    return value.href;
  },
  async json(path, params) {
    const result = await this.http.get(this.BASE + path, {params});
    if (result.status === 401 || result.status === 403) throw Park.error('LOGIN_REQUIRED', 'Sign-in required');
    if (!result.ok) throw Park.error('HTTP', 'HTTP {status}', {params: {status: result.status}, status: result.status});
    if (result.body.length > 4 * 1024 * 1024) throw Park.error('PARSE', 'Invalid media data');
    return result.json();
  },
  title(value) {
    if (typeof value === 'string') return value;
    return value?.japanese || value?.english || value?.chinese || '';
  },
  item(value) {
    const id = this.validId(value.rjCode);
    const title = this.title(value.title);
    if (!title) throw Park.error('PARSE', 'Invalid media data');
    const language = {JP: 'ja', CN: 'zh', EN: 'en', KO: 'ko', ES: 'es'}[value.language] || '';
    const voiceLanguageStatus = value.language === 'CN' ? 'chineseSpoken'
      : language && value.subtitled === false ? 'foreignOriginal' : 'unknown';
    // Search results do not provide media URLs; the details page can tell audio from video by the actual file extension.
    const source = this.publicUrl(value.source);
    const ext = source ? new URL(source).pathname.split('.').pop().toLowerCase() : '';
    const form = ['mp3', 'm4a', 'wav', 'flac'].includes(ext) ? 'audioOnly'
      : ['mp4', 'm3u8'].includes(ext) ? 'videoOnly'
      : value.type === 'audio' ? 'audioOnly' : value.type === 'video' ? 'videoOnly' : '';
    return {id, title, cover: this.publicUrl(value.image || value.thumbnail), coverAspect: 1,
      mediaKind: 'voice', workCode: id, duration: String(value.duration || ''),
      ...(language ? {language, voiceLanguageStatus} : {}),
      ...(form ? {voiceMediaForm: form} : {})};
  },
  async listing(request, defaultSort, keyword = '') {
    const page = Math.max(1, Math.floor(Number(request.page) || 1));
    const selected = request.filters || request.options || {};
    const ages = selected.age ?? ['general', 'r15', 'r18'];
    const date = selected.date || 'alltime', sort = selected.sort || defaultSort;
    const min = Number(selected.min || 0), max = Number(selected.max || 6000);
    const tracks = selected.tracks === true;
    if (!Array.isArray(ages) || ages.some(age => !['general', 'r15', 'r18'].includes(age)) ||
        !['alltime', 'week', 'month', 'year'].includes(date) ||
        !['relevanceDescending', 'dateDescending', 'viewsDescending', 'likesDescending'].includes(sort) ||
        !Number.isSafeInteger(min) || !Number.isSafeInteger(max) || min < 0 || max > 6000 || min > max) {
      throw Park.error('CONFIG', 'Invalid filter parameters');
    }
    if (!ages.length) return {items: [], page, hasNext: false};
    const data = await this.json('/api/v1/search', {page, limit: 24, r18: ages.includes('r18'), r15: ages.includes('r15'),
      all: ages.includes('general'), type: 'video', date, min, max, tracks, exclude: '', sort,
      ...(keyword ? {search: keyword} : {})});
    if (!Array.isArray(data.results) || !Number.isFinite(Number(data.totalCount))) throw Park.error('PARSE', 'Invalid media data');
    return {items: data.results.map(value => this.item(value)), page, total: Number(data.totalCount),
      hasNext: page * 24 < Number(data.totalCount)};
  },
  async feed(key, request) {
    if (key !== 'popular' && key !== 'new') throw Park.error('CONFIG', 'Invalid filter parameters');
    return this.listing(request, key === 'popular' ? 'viewsDescending' : 'dateDescending');
  },
  async search(request) {
    const keyword = String(request.keyword || '').trim();
    if (!keyword) return {items: [], page: 1, hasNext: false};
    return this.listing(request, 'relevanceDescending', keyword);
  },
  async work(id) {
    id = this.validId(id);
    const value = await this.json('/api/v1/videos', {code: id});
    if (value.rjCode !== id || !this.title(value.title)) throw Park.error('PARSE', 'Invalid media data');
    return value;
  },
  async detail(id, preview) {
    const value = await this.work(id);
    const item = this.item(value);
    const circle = value.circle && typeof value.circle === 'object' ? value.circle : {};
    const knownLanguage = preview?.id === item.id ? {language: preview.language, voiceLanguageStatus: preview.voiceLanguageStatus} : {};
    return {...knownLanguage, ...item, url: this.BASE + '/watch/' + item.id,
      authors: [circle.kana || circle.romaji].filter(Boolean),
      description: typeof value.description === 'string' ? value.description : ''};
  },
  async videos(id) {
    const value = await this.work(id);
    if (value.earlyAccessLocked === true) throw Park.error('LOGIN_REQUIRED', 'Sign-in required');
    const url = this.publicUrl(value.source);
    if (!url) throw Park.error('UNSUPPORTED', 'No playable URL is available for this video');
    const ext = new URL(url).pathname.split('.').pop().toLowerCase();
    if (!['mp3', 'm4a', 'wav', 'flac', 'mp4', 'm3u8'].includes(ext)) throw Park.error('UNSUPPORTED', 'Unsupported media format');
    return [{url, format: ext === 'm3u8' ? 'hls' : ext, label: 'Original quality', preferred: true}];
  },
});
})();

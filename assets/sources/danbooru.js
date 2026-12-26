(function () {
'use strict';
const DAN_API = 'https://danbooru.donmai.us';
const DAN_UA = 'HentaiPark (Danbooru image source)';
const danImage = (value) => {
  if (typeof value !== 'string' || !value.trim()) return '';
  try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password && (!url.port || url.port === '443') && url.hostname === 'cdn.donmai.us' ? url.href : ''; } catch (_) { return ''; }
};
const ratingOf = rating => ({g:'safe',s:'sensitive',q:'r18',e:'r18'})[rating] || 'unknown';
const pageOf = value => Math.max(1, Math.floor(Number(value) || 1));
const ratingOption = {key: 'rating', label: 'Site rating', default: '', values: [
  {value: '', label: 'All'}, {value: 'g', label: 'General'}, {value: 's', label: 'Sensitive'},
  {value: 'q', label: 'Questionable'}, {value: 'e', label: 'Explicit'},
]};
const sortOption = {key: 'sort', label: 'Sort', default: '', values: [
  {value: '', label: 'Default'}, {value: 'date', label: 'Latest'}, {value: 'score', label: 'Score'},
]};
function filterTags(keyword, filters = {}, common = {}) {
  const rating = String(filters.rating || ''), sort = String(filters.sort || '');
  if (!['', 'g', 's', 'q', 'e'].includes(rating) || !['', 'date', 'score'].includes(sort)) {
    throw Park.error('CONFIG', 'Invalid filter parameters');
  }
  let words = String(keyword || '').trim().split(/\s+/).filter(Boolean);
  if (rating) words = words.filter(word => !/^-?rating:/i.test(word));
  if (sort) words = words.filter(word => !/^-?order:/i.test(word));
  if (rating) words.push('rating:' + rating);
  if (sort) words.push('order:' + (sort === 'date' ? 'id_desc' : 'score'));
  for (const [dimension, tag] of [['score', 'score'], ['favorites', 'favcount']]) {
    const range = common[dimension];
    if (!range || (range.min === undefined && range.max === undefined)) continue;
    words = words.filter(word => !new RegExp('^-?' + tag + ':', 'i').test(word));
    words.push(tag + ':' + (range.min ?? '') + '..' + (range.max ?? ''));
  }
  return words.join(' ');
}
const idOf = value => { const id=String(value); if (!/^[1-9]\d{0,11}$/.test(id)) throw Park.error('NOT_FOUND',"This content doesn't exist or was removed"); return id; };
const tagsFrom = (post) => {
  const groups = [['artist', 'Artist', 'tag_string_artist'], ['copyright', 'Series', 'tag_string_copyright'], ['character', 'Character', 'tag_string_character'], ['general', 'Tags', 'tag_string_general']];
  return [{namespace:'rating',label:'Original rating',tags:[{name:'rating:'+post.rating,keyword:'rating:'+post.rating}]}, ...groups.map(([namespace, label, key]) => ({ namespace, label, tags: String(post[key] || '').split(/\s+/).filter(Boolean).map(name => ({ name: name.replace(/_/g, ' '), keyword: name })) })).filter(group => group.tags.length)];
};
const readable = post => !post.is_deleted && !post.is_banned && ['jpg','jpeg','png','gif','webp','avif'].includes(post.file_ext) && !!post.file_url;
const postItem = (post) => {
  if (!post || !post.id) throw Park.error('PARSE', 'Danbooru returned invalid data');
  const cover = danImage(post.preview_file_url || post.large_file_url || post.file_url);
  if (!cover) throw Park.error('PARSE', 'Danbooru returned invalid data');
  const characters = String(post.tag_string_character || '').split(/\s+/).filter(Boolean);
  const copyright = String(post.tag_string_copyright || '').split(/\s+/).filter(Boolean);
  return {
    id: idOf(post.id), title: characters.concat(copyright).map(name=>name.replace(/_/g,' ')).join('、') || 'Danbooru ' + post.id,
    cover, url: DAN_API + '/posts/' + post.id,
    subtitle: 'rating:' + post.rating, likes: Number(post.fav_count) || 0, contentRating: ratingOf(post.rating), coverRating: ratingOf(post.rating),
    coverAspect: post.image_width && post.image_height ? post.image_width/post.image_height : null,
    authors: String(post.tag_string_artist || '').split(/\s+/).filter(Boolean), uploaded: post.created_at || '',
    tags: tagsFrom(post), pages: 1,
  };
};

Park.register({
  key: 'danbooru', name: 'Danbooru', version: '0.0.10', minAppVersion: '0.10.5', apiVersion: 2,
  type: 'comic', category: 'illustration', color: '#3B73AF',
  homepage: DAN_API, description: 'Illustration galleries preserving the original general, sensitive and R18 ratings',
  domains: ['donmai.us'], imageHeaders: {'User-Agent': DAN_UA},
  network: { vpnHint: true, headers: { 'User-Agent': DAN_UA, Accept: 'application/json' } },
  defaultFeed: 'popular', feeds: [
    { key: 'popular', label: 'Popular', options: [ratingOption, sortOption], commonFilters: {score: {range: true}, favorites: {range: true}} },
    { key: 'latest', label: 'Latest', options: [ratingOption, {...sortOption, default: 'date'}], commonFilters: {score: {range: true}, favorites: {range: true}} },
    {key: 'category', label: 'Categories', commonFilters: {score: {range: true}, favorites: {range: true}}, options: [ratingOption, {...sortOption, default: 'date'}]}],
  searchFilters: [ratingOption, sortOption],
  searchCommonFilters: {score: {range: true}, favorites: {range: true}},
  linkPatterns: ['danbooru\\.donmai\\.us/posts/(\\d+)'], idPattern: '^(\\d{1,12})$',
  searchHint: 'Use original tags and rating:g/s/q/e. Anonymous searches allow two regular tags; use underscores within tags',
  async listing(path, params, page) {
    const data = await this.http.json(DAN_API + path, { params: { ...params, page: pageOf(page), limit: 20 } });
    if (!Array.isArray(data)) throw Park.error('PARSE', 'Danbooru returned invalid data');
    const items=[];
    for (const post of data) {
      if (!post || !Number.isSafeInteger(post.id) || !['g','s','q','e'].includes(post.rating)) throw Park.error('PARSE','Danbooru returned invalid data');
      if (!readable(post)) continue;
      if (!danImage(post.file_url)) throw Park.error('PARSE','Danbooru returned invalid data');
      items.push(postItem(post));
    }
    return {items,page:pageOf(page),hasNext:data.length>=20};
  },
  async feed(key, req) {
    if (key === 'category') return this.listing('/posts.json', {tags: filterTags('', {sort: 'date', ...req.options}, req.common)}, req.page);
    if (!['popular', 'latest'].includes(key)) throw Park.error('CONFIG', 'Unknown Danbooru feed');
    return this.listing('/posts.json', {tags: filterTags(key === 'popular' ? 'order:rank' : '', req.options, req.common)}, req.page);
  },
  async search(req) {
    const keyword = filterTags(req.keyword, req.filters, req.common);
    if (!keyword) return { items: [], page: 1, hasNext: false };
    return this.listing('/posts.json', {tags:keyword}, req.page);
  },
  async searchSuggestions(keyword) {
    const match = /^(.*\s)?(-?)([^\s:]+)$/.exec(String(keyword || ''));
    if (!match) return [];
    const rows = await this.http.json(DAN_API + '/tags.json', {params: {
      'search[name_matches]': match[3] + '*', 'search[order]': 'count', limit: 10,
    }});
    if (!Array.isArray(rows)) throw Park.error('PARSE', 'Danbooru returned invalid data');
    return rows.filter(row => typeof row.name === 'string').slice(0, 10).map(row => ({
      keyword: (match[1] || '') + match[2] + row.name, label: row.name.replace(/_/g, ' '), subtitle: '',
    }));
  },
  async post(value) {
    const id = idOf(value);
    const post = await this.http.json(DAN_API + '/posts/' + id + '.json');
    if (!post || String(post.id)!==id || !['g','s','q','e'].includes(post.rating)) throw Park.error('PARSE','Danbooru returned invalid data');
    if (!readable(post)) throw Park.error('NOT_FOUND','This Danbooru post has no available original image');
    if (!danImage(post.file_url)) throw Park.error('PARSE','Danbooru returned invalid data');
    return post;
  },
  async comments(value, req = {}) {
    const id = idOf(value), page = pageOf(req.page);
    if (req.parentId) return {items: [], hasNext: false};
    const rows = await this.http.json(DAN_API + '/comments.json', {params: {
      group_by: 'comment', 'search[post_id]': id, limit: 20, page,
    }});
    if (!Array.isArray(rows) || rows.some(c => !c.id || String(c.post_id) !== id || typeof c.body !== 'string'))
      throw Park.error('PARSE', 'Invalid comment data');
    return {items: rows.filter(c => !c.is_deleted).map(c => ({id: String(c.id),
      author: {name: String(c.creator?.name || c.creator_name || c.creator_id || ''),
        url: c.creator_id ? DAN_API + '/users/' + c.creator_id : undefined},
      body: Park.comments.text(c.body), date: c.created_at, likes: Number(c.score) || 0,
    })).filter(c => c.body.length), hasNext: rows.length === 20};
  },

  async detail(id) {
    const post = await this.post(id);
    const item = postItem(post);
    return { ...item, chapters: null, description: ['rating:' + post.rating, Number.isFinite(post.score) ? 'score:' + post.score : '', String(post.source || '')].filter(Boolean).join('\n'), tags: tagsFrom(post) };
  },
  async chapter(id, chapterId) {
    if (chapterId && chapterId !== '_') throw Park.error('NOT_FOUND', "This content doesn't exist or was removed");
    const post = await this.post(id);
    const url = danImage(post.file_url);
    if (!url) throw Park.error('PARSE', 'This Danbooru post has no available original image');
    return { pages: [{ url, width: Number(post.image_width) || undefined, height: Number(post.image_height) || undefined }] };
  },
});
})();

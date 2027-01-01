Park.register({
  key: 'google_lens', name: 'Google Lens', version: '0.0.16', minAppVersion: '0.9.2', apiVersion: 2,
  type: 'comic', category: 'other', reverseSearchCategory: 'general', homepage: 'https://lens.google.com/',
  description: 'General reverse image search; upload in the in-app browser and find exact sources',
  domains: ['google.com'], network: { vpnHint: true },
  reverseSearch() {
    return { browser: {
      url: 'https://www.google.com/?hl=en',
      uploadUrl: 'https://lens.google.com/v3/upload?hl=en&re=df&stcs=' + Date.now() + '&vpw=1920&vph=1080&ep=subb',
      fileField: 'encoded_image', resultPath: '/search', resultQuery: 'vsrid',
      // Keep the mode selected by the upload response.  Replacing it with a
      // fixed udm value turns the Lens result into an ordinary Google search
      // on current Google endpoints.  Only pin the language parameter.
      resultParams: { hl: 'en' },
      resultSelector: '#rso a[href], #search a[href^="/goto?"], #search a[href^="/url?"], #search a[href^="/imgres?"], #search a[href^="http"]',
      emptySelector: 'body', emptyText: 'No matches for your search',
    } };
  },
  async reverseSearchResult(page) {
    const parsed = Park.html.parse(page.html);
    // The HTML contains invisible scripts and noscript text, which must not be used to judge a normal results page as broken.
    for (const node of parsed.querySelectorAll('script, style, noscript, template')) node.remove();
    const text = Park.html.text(parsed.querySelector('body') || parsed.documentElement);
    if (!/^https:\/\/www\.google\.com\/search\?/.test(page.url) || !/[?&]vsrid=/.test(page.url)) {
      throw Park.error('PARSE', 'Reverse search service returned invalid data');
    }
    if (/unusual traffic|expired visual search|enable javascript/i.test(text)) {
      throw Park.error('PARSE', 'Reverse search service returned invalid data');
    }
    const candidates = [], seen = new Map();
    for (const anchor of parsed.querySelectorAll('#rso a[href], #search a[href]')) {
      const raw = Park.html.attr(anchor, 'href');
      const thumbnail = anchor.querySelector('img');
      const title = (Park.html.text(anchor) || Park.html.attr(anchor, 'aria-label') || Park.html.attr(thumbnail, 'alt')).trim();
      if (title.length > 4096) throw Park.error('PARSE', 'Reverse search service returned invalid data');
      let url = '', redirect = '';
      if (/^\/(goto|url|imgres)\?/.test(raw)) {
        for (const name of ['imgrefurl', 'url', 'q']) {
          const value = (raw.match(new RegExp('[?&]' + name + '=([^&]+)')) || [])[1];
          if (!value) continue;
          let decoded;
          try { decoded = decodeURIComponent(value.replace(/\+/g, ' ')); } catch (_) { continue; }
          if (/^https?:\/\//i.test(decoded)) { url = decoded; break; }
        }
        if (!url) redirect = 'https://www.google.com' + raw;
      } else if (/^https?:\/\//i.test(raw)) { url = raw; }
      else continue;
      if (url && (!/^https?:\/\/(?![^/]*@)[^/\s?#]+(?:[/?#]|$)/i.test(url) ||
          /^https?:\/\/(?:[^/]+\.)?google\.com(?:[/:?#]|$)/i.test(url))) continue;
      const key = url || redirect;
      const image = Park.html.attr(thumbnail, 'src') || Park.html.attr(thumbnail, 'data-src');
      if (seen.has(key)) {
        const existing = seen.get(key);
        if (image && !existing.images.includes(image)) existing.images.push(image);
        if (title && !existing.titles.includes(title)) existing.titles.push(title);
        continue;
      }
      const candidate = { title: title || key, url, redirect, images: image ? [image] : [], titles: title ? [title] : [] };
      seen.set(key, candidate); candidates.push(candidate);
      if (candidates.length > 1000) throw Park.error('PARSE', 'Reverse search service returned invalid data');
    }
    if (!candidates.length) {
      if (/No matches for your search|No exact matches found|No results found|No matching images found|couldn't find any results/i.test(text)) return [];
      throw Park.error('PARSE', 'Reverse search service returned invalid data');
    }
    return this.reverseSearchMore({ candidates, matches: [] }, { batchSize: 20 });
  },
  async reverseSearchMore(continuation, options = {}) {
    if (!Array.isArray(continuation?.candidates) || !Array.isArray(continuation.matches)) {
      throw Park.error('PARSE', 'Reverse search service returned invalid data');
    }
    const { candidates, matches } = continuation;
    if (!options.batchSize) return this.resolveCandidates(candidates, matches);
    // The native host runs redirect requests one at a time. Limit network waits per batch; direct links can be resolved together.
    const limit = Math.min(20, Math.max(1, Math.floor(options.batchSize)));
    let requests = 0, size = 0;
    for (const candidate of candidates) {
      if (size >= limit || (!candidate.url && ++requests > 4)) break;
      size++;
    }
    const rows = await this.resolveCandidates(candidates.slice(0, size), matches);
    return candidates.length > size
      ? { matches: rows, continuation: { candidates: candidates.slice(size), matches: rows } }
      : rows;
  },
  async resolveCandidates(candidates, previous = []) {
    const resolved = new Array(candidates.length);
    let next = 0, failure;
    // Only recognize HTTP redirects issued by the service. When a script page is returned, keep the original result link and do not execute the script.
    await Promise.all(Array.from({ length: Math.min(4, candidates.length) }, async () => {
      while (next < candidates.length) {
        const index = next++, candidate = candidates[index];
        try {
          let url = candidate.url, indirect = false;
          if (!url) {
            if (!/^https:\/\/www\.google\.com\/(goto|url|imgres)\?[^\s#]+$/.test(candidate.redirect)) {
              throw Park.error('PARSE', 'Reverse search service returned invalid data');
            }
            const response = await this.http.get(candidate.redirect, { followRedirects: false, timeout: 8000 });
            if ([301, 302, 303, 307, 308].includes(response.status)) url = response.headers.location || '';
            else if (response.status === 200 && candidate.titles.length &&
                /^https:\/\/www\.google\.com\/goto\?url=[^&]+/.test(candidate.redirect) &&
                candidate.redirect.length <= 4096 && /<script\b/i.test(response.body)) {
              url = candidate.redirect;
              indirect = true;
            } else if ([200, 404, 410].includes(response.status)) {
              // The page names no target or the link has expired. Leave out only this result (HP-265).
              // With no usable result at all, the check at the end still reports an error.
              continue;
            }
          }
          resolved[index] = { ...candidate, url, indirect };
        } catch (error) { failure = failure || error; }
      }
    }));
    const matches = previous.map(match => ({ ...match, images: [...match.images],
      details: { ...match.details, titles: [...match.details.titles] } }));
    const urls = new Map(matches.map(match => [match.url, match]));
    for (const candidate of resolved) {
      if (!candidate) continue;
      const url = candidate.url;
      if (!/^https?:\/\/(?![^/]*@)[^/\s?#]+(?:[/?#]|$)/i.test(url)) {
        throw Park.error('PARSE', 'Reverse search service returned invalid data');
      }
      // Like a direct link, a redirect to one of Google's own pages is not a source.
      if (!candidate.indirect && /^https?:\/\/(?:[^/]+\.)?google\.com(?:[/:?#]|$)/i.test(url)) continue;
      const images = candidate.images.filter(image => /^(https?:\/\/|data:image\/(?:png|jpeg|webp|gif);base64,)/i.test(image)).map(url => ({ url }));
      if (urls.has(url)) {
        const existing = urls.get(url);
        for (const image of images) {
          if (!existing.images.some(i => i.url === image.url)) existing.images.push(image);
        }
        for (const title of candidate.titles) {
          if (!existing.details.titles.includes(title)) existing.details.titles.push(title);
        }
        continue;
      }
      const match = {
        title: candidate.title, url, indirect: candidate.indirect,
        images, details: { title: candidate.title, titles: candidate.titles, url },
      };
      urls.set(url, match); matches.push(match);
    }
    if (failure) throw failure;
    if (!matches.length) throw failure || Park.error('PARSE', 'Reverse search service returned invalid data');
    return matches;
  },
});

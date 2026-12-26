Park.register({
  ...Park.createVoiceArchive({base: 'https://asmrmoon.com', feeds: {
    chinese: '/中文音声', japanese: '/日韩音声', english: '/English', all: '/',
  }, languageRoots: {'/中文音声': 'chineseSpoken'}}),
  key: 'asmrmoon', name: 'ASMR Moon', version: '0.0.5', minAppVersion: '0.13.3',
  type: 'voice', category: 'asmr', color: '#665D89',
  description: 'Chinese, Japanese, Korean and English voice archive with folders and search',
  homepage: 'https://asmrmoon.com', domains: ['asmrmoon.com'],
  network: {vpnHint: true},
  media: {mode: 'native', scope: 'session', origin: 'https://asmrmoon.com'},
  defaultFeed: 'chinese',
  feeds: [{key: 'chinese', label: 'Chinese'}, {key: 'japanese', label: 'Japanese and Korean'}, {key: 'english', label: 'English'}, {key: 'all', label: 'Root folder'}],
  searchFilters: [
    {key: 'section', label: 'Categories', default: 'all', values: [{value: 'all', label: 'All'},
      {value: 'chinese', label: 'Chinese'}, {value: 'japanese', label: 'Japanese and Korean'}, {value: 'english', label: 'English'}]},
    {key: 'scope', label: 'Type', default: 'directory', values: [{value: 'all', label: 'All'},
      {value: 'directory', label: 'Contents'}, {value: 'file', label: 'Files'}]},
  ],
});

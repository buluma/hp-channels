Park.register({
  ...Park.createVoiceArchive({base: 'https://www.asmrgay.com', feeds: {
    chinese: '/asmr/中文音声', translated: '/asmr/橙澄子汉化组', english: '/asmr/英语音声', all: '/',
  }, languageRoots: {'/asmr/中文音声': 'chineseSpoken'}, subtitleRoots: {'/asmr/橙澄子汉化组': 'zh'}}),
  key: 'asmrgay', name: 'ASMR Gay', version: '0.0.5', minAppVersion: '0.13.3',
  type: 'voice', category: 'asmr', color: '#6A5E82',
  description: 'Chinese and translated voice archive with folders and search',
  homepage: 'https://www.asmrgay.com', domains: ['asmrgay.com'],
  network: {vpnHint: true},
  media: {mode: 'native', scope: 'session', origin: 'https://www.asmrgay.com'},
  defaultFeed: 'chinese',
  feeds: [{key: 'chinese', label: 'Chinese'}, {key: 'translated', label: 'Chinese translations'}, {key: 'english', label: 'English'}, {key: 'all', label: 'Root folder'}],
  searchFilters: [
    {key: 'section', label: 'Categories', default: 'all', values: [{value: 'all', label: 'All'},
      {value: 'chinese', label: 'Chinese'}, {value: 'translated', label: 'Chinese translations'}, {value: 'english', label: 'English'}]},
    {key: 'scope', label: 'Type', default: 'directory', values: [{value: 'all', label: 'All'},
      {value: 'directory', label: 'Contents'}, {value: 'file', label: 'Files'}]},
  ],
});

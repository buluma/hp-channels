const labels = values => values.map(([value, label]) => ({value, label}));
const filters = [
  {key: 'gender', label: '性别', default: 'all', values: labels([['all', '全部'], ['f', '女性'], ['m', '男性'], ['c', '情侣'], ['t', '跨性别']])},
  {key: 'region', label: '地区', default: 'all', values: labels([['all', '全部'], ['africa', '非洲'], ['asia', '亚洲'], ['europe', '欧洲'],
    ['north-america', '北美洲'], ['south-america', '南美洲'], ['other', '其他']])},
];
// The site has no Africa region: those rooms are inside its Other, where the country tells them apart when it is filled in.
const regions = {africa: 'O', asia: 'AS', europe: 'ER', 'north-america': 'NA', 'south-america': 'SA', other: 'O'};
const africa = new Set(('DZ AO BJ BW BF BI CV CM CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU YT MA MZ NA NE NG ' +
  'RE RW SH ST SN SC SL SO ZA SS SD TZ TG TN UG EH ZM ZW').split(' '));
Park.register({
  i18n: { 'zh-Hant': {'Chaturbate':'Chaturbate','公开直播间':'公開直播間','直播':'直播','热门':'熱門','标签':'標籤','直播请求失败':'直播請求失敗','直播数据无效':'直播資料無效','直播间不存在或已下线':'直播間不存在或已下線','直播间暂无可用播放地址':'直播間暫無可用播放位址','未知直播列表':'未知直播列表','性别':'性別','女性':'女性','男性':'男性','情侣':'情侶','跨性别':'跨性別','地区':'地區','非洲':'非洲','亚洲':'亞洲','欧洲':'歐洲','北美洲':'北美洲','南美洲':'南美洲','其他':'其他','全部':'全部','筛选参数无效':'篩選參數無效'}, ja:{'公开直播间':'公開ライブ配信','直播':'ライブ','热门':'人気','标签':'タグ','直播请求失败':'ライブ配信の取得に失敗しました','直播数据无效':'ライブデータが無効です','直播间不存在或已下线':'ライブ配信が終了したか見つかりません','直播间暂无可用播放地址':'再生可能なライブ配信がありません','未知直播列表':'不明なライブ一覧','性别':'性別','女性':'女性','男性':'男性','情侣':'カップル','跨性别':'トランスジェンダー','地区':'地域','非洲':'アフリカ','亚洲':'アジア','欧洲':'ヨーロッパ','北美洲':'北アメリカ','南美洲':'南アメリカ','其他':'その他','全部':'すべて','筛选参数无效':'絞り込み条件が無効です'}, ko:{'公开直播间':'공개 라이브 방송','直播':'라이브','热门':'인기','标签':'태그','直播请求失败':'라이브 요청에 실패했습니다','直播数据无效':'라이브 데이터가 올바르지 않습니다','直播间不存在或已下线':'라이브 방송이 종료되었거나 없습니다','直播间暂无可用播放地址':'재생 가능한 라이브 방송이 없습니다','未知直播列表':'알 수 없는 라이브 목록','性别':'성별','女性':'여성','男性':'남성','情侣':'커플','跨性别':'트랜스젠더','地区':'지역','非洲':'아프리카','亚洲':'아시아','欧洲':'유럽','北美洲':'북아메리카','南美洲':'남아메리카','其他':'기타','全部':'전체','筛选参数无效':'필터 값이 올바르지 않습니다'}, en:{'公开直播间':'Public live rooms','直播':'Live','热门':'Popular','标签':'Tags','直播请求失败':'Live request failed','直播数据无效':'Invalid live data','直播间不存在或已下线':'Live room is offline or unavailable','直播间暂无可用播放地址':'No playable live stream is available','未知直播列表':'Unknown live feed','性别':'Gender','女性':'Women','男性':'Men','情侣':'Couples','跨性别':'Trans','地区':'Region','非洲':'Africa','亚洲':'Asia','欧洲':'Europe','北美洲':'North America','南美洲':'South America','其他':'Other','全部':'All','筛选参数无效':'Invalid filter'}, es:{'公开直播间':'Salas públicas','直播':'Directo','热门':'Popular','标签':'Etiquetas','直播请求失败':'Error al solicitar el directo','直播数据无效':'Datos de directo no válidos','直播间不存在或已下线':'La sala no existe o está desconectada','直播间暂无可用播放地址':'No hay una emisión reproducible disponible','未知直播列表':'Lista de directos desconocida','性别':'Género','女性':'Mujeres','男性':'Hombres','情侣':'Parejas','跨性别':'Trans','地区':'Región','非洲':'África','亚洲':'Asia','欧洲':'Europa','北美洲':'América del Norte','南美洲':'América del Sur','其他':'Otros','全部':'Todos','筛选参数无效':'Filtro no válido'}, ru:{'公开直播间':'Открытые эфиры','直播':'Эфир','热门':'Популярное','标签':'Теги','直播请求失败':'Ошибка запроса эфира','直播数据无效':'Некорректные данные эфира','直播间不存在或已下线':'Эфир недоступен или завершён','直播间暂无可用播放地址':'Нет доступного потока для воспроизведения','未知直播列表':'Неизвестный список эфиров','性别':'Пол','女性':'Женщины','男性':'Мужчины','情侣':'Пары','跨性别':'Трансгендеры','地区':'Регион','非洲':'Африка','亚洲':'Азия','欧洲':'Европа','北美洲':'Северная Америка','南美洲':'Южная Америка','其他':'Другое','全部':'Все','筛选参数无效':'Недопустимый фильтр'}, ar:{'公开直播间':'غرف بث عامة','直播':'بث مباشر','热门':'الشائع','标签':'الوسوم','直播请求失败':'فشل طلب البث','直播数据无效':'بيانات البث غير صالحة','直播间不存在或已下线':'غرفة البث غير متاحة أو غير متصلة','直播间暂无可用播放地址':'لا يوجد بث متاح للتشغيل','未知直播列表':'قائمة بث غير معروفة','性别':'الجنس','女性':'نساء','男性':'رجال','情侣':'أزواج','跨性别':'متحولون جنسيًا','地区':'المنطقة','非洲':'أفريقيا','亚洲':'آسيا','欧洲':'أوروبا','北美洲':'أمريكا الشمالية','南美洲':'أمريكا الجنوبية','其他':'أخرى','全部':'الكل','筛选参数无效':'عامل التصفية غير صالح'} },
  key:'chaturbate', name:'Chaturbate', version:'0.0.4', minAppVersion:'0.13.6', type:'video', category:'live', language:'en',
  color:'#f15b5b', description:'公开直播间', homepage:'https://chaturbate.com/', domains:['chaturbate.com'],
  network:{mode:'native',origin:'https://chaturbate.com'}, media:{mode:'native',scope:'session',origin:'https://chaturbate.com'},
  chat:{domains:['realtime.pa.highwebmedia.com']},
  // Rooms are single-segment profile URLs; deeper paths (/tag/x/, /accounts/login/) are site pages, not rooms.
  idPattern:'^[A-Za-z0-9_]{1,64}$', linkPatterns:['chaturbate\\.com/([A-Za-z0-9_]{1,64})/?(?:[?#]|$)'], defaultFeed:'popular', feeds:[{key:'popular',label:'热门',options:filters}], searchFilters:filters,
  // Usernames are case-insensitive on the site (uppercase paths redirect); one lowercase ID keeps favorites and history single.
  roomId(value){const id=String(value||'').toLowerCase();if(!/^[a-z0-9_]{1,64}$/.test(id))throw Park.error('NOT_FOUND','直播间不存在或已下线');return id},
  // The site lists tags only as hashtags; search reads a leading # as one of them.
  tagGroup(names){const tags=[...new Set(names.map(t=>String(t).trim()).filter(Boolean))].map(name=>({name,keyword:'#'+name}));return tags.length?[{namespace:'tag',label:'标签',tags}]:[]},
  // CDN hosts rotate (live.mmcdn.com edges today); require a public HTTPS URL and let the framework authorize that exact URL.
  publicUrl(value){try{const url=new URL(String(value||'').trim());return url.protocol==='https:'?Park.url.parse(url.href,undefined,[url.hostname]):null}catch(_){return null}},
  async json(path){const r=await this.http.get('https://chaturbate.com'+path,{timeout:30000});if(!r.ok)throw Park.error('HTTP','直播请求失败',{status:r.status});try{return r.json()}catch(_){throw Park.error('PARSE','直播数据无效')}},
  item(x){const id=String(x?.username||'').toLowerCase();if(!/^[a-z0-9_]{1,64}$/.test(id)||x.current_show!=='public')return null;return {id,title:id,cover:String(x.img||''),coverAspect:16/9,views:Number(x.num_users)||0,url:'https://chaturbate.com/'+id+'/',mediaKind:'video',chapters:null,tags:this.tagGroup(Array.isArray(x.tags)?x.tags:[])}},
  async list(page,options={},search={}){
    const pick=key=>{const value=options[key]??'all';if(!filters.find(x=>x.key===key).values.some(x=>x.value===value))throw Park.error('CONFIG','筛选参数无效');return value};
    const gender=pick('gender'),region=pick('region'),offset=(page-1)*90,query=new URLSearchParams({limit:'90',offset:String(offset)});
    if(gender!=='all')query.set('genders',gender);
    if(region!=='all')query.set('regions',regions[region]);
    for(const [key,value] of Object.entries(search))if(value)query.set(key,value);
    const d=await this.json('/api/ts/roomlist/room-list/?'+query);if(!Array.isArray(d.rooms))throw Park.error('PARSE','直播数据无效');
    const inRegion=x=>regions[region]!=='O'||africa.has(String(x?.country||'').toUpperCase())===(region==='africa');
    return {rooms:d.rooms.filter(inRegion),hasNext:offset+90<Number(d.total_count||0)};
  },
  pageNumber(req){return Math.max(1,Math.floor(Number(req.page)||1))},
  async feed(key,req={}){if(key!=='popular')throw Park.error('CONFIG','未知直播列表');const page=this.pageNumber(req),{rooms,hasNext}=await this.list(page,req.options);return {items:rooms.map(x=>this.item(x)).filter(Boolean),page,hasNext}},
  // Keyword results start with the real matches and are then filled up with unrelated rooms, under a total that varies. Keep the rooms that match, and stop once most of a page is filler.
  async search(req={}){
    const page=this.pageNumber(req),words=String(req.keyword||'').trim().split(/\s+/).filter(x=>x&&x!=='#'),isTag=x=>x.startsWith('#');
    const tags=words.filter(isTag).map(x=>x.slice(1).toLowerCase()),terms=words.filter(x=>!isTag(x));
    if(!words.length)return {items:[],page,hasNext:false};
    const {rooms,hasNext}=await this.list(page,req.filters,{hashtags:tags.join(','),keywords:terms.join(' ')});
    const matches=rooms.filter(x=>{const own=(Array.isArray(x?.tags)?x.tags:[]).map(t=>String(t).toLowerCase()),text=[x?.username,x?.subject,x?.room_subject,x?.location,...own].join(' ').replace(/<[^>]*>/g,' ').toLowerCase();
      return tags.every(t=>own.includes(t))&&terms.every(t=>text.includes(t.toLowerCase()))});
    return {items:matches.map(x=>this.item(x)).filter(Boolean),page,hasNext:hasNext&&matches.length*2>=rooms.length&&matches.length>0};
  },
  // The dossier is a JS string literal holding JSON; match the whole literal (escapes included), then decode it twice.
  parseRoom(html,id){const m=String(html).match(/window\.initialRoomDossier\s*=\s*("(?:[^"\\]|\\.)*")\s*;/);if(!m)throw Park.error('PARSE','直播数据无效');let d;try{d=JSON.parse(JSON.parse(m[1]))}catch(_){throw Park.error('PARSE','直播数据无效')}if(String(d?.broadcaster_username||'').toLowerCase()!==id||d.room_status!=='public'||d.can_view_room!==true)return null;return d},
  async room(id){const r=await this.http.get('https://chaturbate.com/'+encodeURIComponent(id)+'/',{timeout:30000});if(r.status===404)throw Park.error('NOT_FOUND','直播间不存在或已下线');if(!r.ok)throw Park.error('HTTP','直播请求失败',{status:r.status});return this.parseRoom(r.body,id)},
  async detail(value){const id=this.roomId(value),d=await this.room(id);if(!d)throw Park.error('NOT_FOUND','直播间不存在或已下线',{diagnostics:{reason:'OFFLINE'}});const title=String(d.room_title||id);return {id,title,cover:'https://thumb.live.mmcdn.com/riw/'+encodeURIComponent(id)+'.jpg',coverAspect:16/9,views:Number(d.num_viewers)||0,url:'https://chaturbate.com/'+id+'/',description:'',tags:this.tagGroup([...title.matchAll(/#([A-Za-z0-9_]+)/g)].map(x=>x[1].toLowerCase())),mediaKind:'video',chapters:null}},
  // Guests get a chat token for the topics they ask for; only the public message topic is requested.
  async liveChat(value){
    const id=this.roomId(value),d=await this.room(id);if(!d)throw Park.error('NOT_FOUND','直播间不存在或已下线',{diagnostics:{reason:'OFFLINE'}});
    const uid=String(d.room_uid||'');if(!/^[A-Za-z0-9]{1,64}$/.test(uid))throw Park.error('PARSE','直播数据无效');
    const topic='RoomMessageTopic#RoomMessageTopic:'+uid,csrf=(await this.cookies.get('https://chaturbate.com'))?.csrftoken||'';
    const r=await this.http.post('https://chaturbate.com/push_service/auth/',{readOnly:true,timeout:30000,headers:{Referer:'https://chaturbate.com/'+id+'/','X-Requested-With':'XMLHttpRequest'},
      form:{presence_id:'+'+(await Park.crypto.uuid()).replace(/-/g,'').slice(0,11),topics:JSON.stringify({[topic]:{broadcaster_uid:uid}}),csrfmiddlewaretoken:csrf}});
    if(!r.ok)throw Park.error('HTTP','直播请求失败',{status:r.status});
    let access;try{access=r.json()}catch(_){throw Park.error('PARSE','直播数据无效')}
    const channel=access?.channels?.[topic],host=access?.settings?.host,token=access?.token;
    if(typeof channel!=='string'||!channel||typeof token!=='string'||!token||!this.chat.domains.includes(host))throw Park.error('PARSE','直播数据无效');
    return {transport:'websocket',url:'wss://'+host+'/?'+new URLSearchParams({access_token:token,format:'json',heartbeats:'true',v:'3'}),headers:{Origin:'https://chaturbate.com'},state:{channel}};
  },
  // Emoticons arrive as %%%[emoticon name|image|width|height|link]%%%; show their name.
  chatMessage(data){
    if(data?._topic!=='RoomMessageTopic'||typeof data.message!=='string'||typeof data.from_user?.username!=='string')return null;
    return {id:String(data.id||''),text:data.message.replace(/%%%\[emoticon ([^|\]]*)[^\]]*\]%%%/g,':$1').trim().slice(0,2000),author:data.from_user.username.slice(0,100)};
  },
  // The site's chat runs on Ably. Actions: 4 connected, 10 attach, 11 attached, 15 message; 6, 8, 9 and 13 end the connection or the channel.
  liveChatEvent(state, event) {
    const out = {state: {...state}, send: [], messages: []};
    if (event.type !== 'message') return out;
    let packet; try { packet = JSON.parse(event.data); } catch (_) { throw Park.error('PARSE', '直播数据无效'); }
    if ([6, 8, 9, 13].includes(packet?.action)) return {...out, error: true};
    if (packet?.action === 4 && !state.joined) { out.state.joined = true; out.send.push(JSON.stringify({action: 10, channel: state.channel})); }
    if (packet?.channel !== state.channel) return out;
    if (packet.action === 11) out.connected = true;
    if (packet.action === 15) for (const row of Array.isArray(packet.messages) ? packet.messages : []) {
      let data; try { data = JSON.parse(row.data); } catch (_) { continue; }
      const message = this.chatMessage(data, row.name);
      if (message?.text) out.messages.push(message);
    }
    return out;
  },
  async videos(value){const id=this.roomId(value),d=await this.room(id);if(!d)throw Park.error('UNSUPPORTED','直播间暂无可用播放地址',{diagnostics:{reason:'OFFLINE'}});const u=this.publicUrl(d.hls_source);if(!u)throw Park.error('UNSUPPORTED','直播间暂无可用播放地址');return [{url:u.href,format:'hls',label:'直播',preferred:true,headers:{Referer:'https://chaturbate.com/'+id+'/'}}]}
});

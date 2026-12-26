const labels = values => values.map(([value, label]) => ({value, label}));
const filters = [
  {key: 'gender', label: 'Gender', default: 'all', values: labels([['all', 'All'], ['f', 'Women'], ['m', 'Men'], ['c', 'Couples'], ['t', 'Trans']])},
  {key: 'region', label: 'Region', default: 'all', values: labels([['all', 'All'], ['africa', 'Africa'], ['asia', 'Asia'], ['europe', 'Europe'],
    ['north-america', 'North America'], ['south-america', 'South America'], ['other', 'Other']])},
];
// The site has no Africa region: those rooms are inside its Other, where the country tells them apart when it is filled in.
const regions = {africa: 'O', asia: 'AS', europe: 'ER', 'north-america': 'NA', 'south-america': 'SA', other: 'O'};
const africa = new Set(('DZ AO BJ BW BF BI CV CM CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU YT MA MZ NA NE NG ' +
  'RE RW SH ST SN SC SL SO ZA SS SD TZ TG TN UG EH ZM ZW').split(' '));
Park.register({
  key:'chaturbate', name:'Chaturbate', version:'0.0.5', minAppVersion:'0.13.6', type:'video', category:'live', language:'en',
  color:'#f15b5b', description:'Public live rooms', homepage:'https://chaturbate.com/', domains:['chaturbate.com'],
  network:{mode:'native',origin:'https://chaturbate.com'}, media:{mode:'native',scope:'session',origin:'https://chaturbate.com'},
  chat:{domains:['realtime.pa.highwebmedia.com']},
  // Rooms are single-segment profile URLs; deeper paths (/tag/x/, /accounts/login/) are site pages, not rooms.
  idPattern:'^[A-Za-z0-9_]{1,64}$', linkPatterns:['chaturbate\\.com/([A-Za-z0-9_]{1,64})/?(?:[?#]|$)'], defaultFeed:'popular', feeds:[{key:'popular',label:'Popular',options:filters}], searchFilters:filters,
  // Usernames are case-insensitive on the site (uppercase paths redirect); one lowercase ID keeps favorites and history single.
  roomId(value){const id=String(value||'').toLowerCase();if(!/^[a-z0-9_]{1,64}$/.test(id))throw Park.error('NOT_FOUND','Live room is offline or unavailable');return id},
  // The site lists tags only as hashtags; search reads a leading # as one of them.
  tagGroup(names){const tags=[...new Set(names.map(t=>String(t).trim()).filter(Boolean))].map(name=>({name,keyword:'#'+name}));return tags.length?[{namespace:'tag',label:'Tags',tags}]:[]},
  // CDN hosts rotate (live.mmcdn.com edges today); require a public HTTPS URL and let the framework authorize that exact URL.
  publicUrl(value){try{const url=new URL(String(value||'').trim());return url.protocol==='https:'?Park.url.parse(url.href,undefined,[url.hostname]):null}catch(_){return null}},
  async json(path){const r=await this.http.get('https://chaturbate.com'+path,{timeout:30000});if(!r.ok)throw Park.error('HTTP','Live request failed',{status:r.status});try{return r.json()}catch(_){throw Park.error('PARSE','Invalid live data')}},
  item(x){const id=String(x?.username||'').toLowerCase();if(!/^[a-z0-9_]{1,64}$/.test(id)||x.current_show!=='public')return null;return {id,title:id,cover:String(x.img||''),coverAspect:16/9,views:Number(x.num_users)||0,url:'https://chaturbate.com/'+id+'/',mediaKind:'video',chapters:null,tags:this.tagGroup(Array.isArray(x.tags)?x.tags:[])}},
  async list(page,options={},search={}){
    const pick=key=>{const value=options[key]??'all';if(!filters.find(x=>x.key===key).values.some(x=>x.value===value))throw Park.error('CONFIG','Invalid filter');return value};
    const gender=pick('gender'),region=pick('region'),offset=(page-1)*90,query=new URLSearchParams({limit:'90',offset:String(offset)});
    if(gender!=='all')query.set('genders',gender);
    if(region!=='all')query.set('regions',regions[region]);
    for(const [key,value] of Object.entries(search))if(value)query.set(key,value);
    const d=await this.json('/api/ts/roomlist/room-list/?'+query);if(!Array.isArray(d.rooms))throw Park.error('PARSE','Invalid live data');
    const inRegion=x=>regions[region]!=='O'||africa.has(String(x?.country||'').toUpperCase())===(region==='africa');
    return {rooms:d.rooms.filter(inRegion),hasNext:offset+90<Number(d.total_count||0)};
  },
  pageNumber(req){return Math.max(1,Math.floor(Number(req.page)||1))},
  async feed(key,req={}){if(key!=='popular')throw Park.error('CONFIG','Unknown live feed');const page=this.pageNumber(req),{rooms,hasNext}=await this.list(page,req.options);return {items:rooms.map(x=>this.item(x)).filter(Boolean),page,hasNext}},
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
  parseRoom(html,id){const m=String(html).match(/window\.initialRoomDossier\s*=\s*("(?:[^"\\]|\\.)*")\s*;/);if(!m)throw Park.error('PARSE','Invalid live data');let d;try{d=JSON.parse(JSON.parse(m[1]))}catch(_){throw Park.error('PARSE','Invalid live data')}if(String(d?.broadcaster_username||'').toLowerCase()!==id||d.room_status!=='public'||d.can_view_room!==true)return null;return d},
  async room(id){const r=await this.http.get('https://chaturbate.com/'+encodeURIComponent(id)+'/',{timeout:30000});if(r.status===404)throw Park.error('NOT_FOUND','Live room is offline or unavailable');if(!r.ok)throw Park.error('HTTP','Live request failed',{status:r.status});return this.parseRoom(r.body,id)},
  async detail(value){const id=this.roomId(value),d=await this.room(id);if(!d)throw Park.error('NOT_FOUND','Live room is offline or unavailable',{diagnostics:{reason:'OFFLINE'}});const title=String(d.room_title||id);return {id,title,cover:'https://thumb.live.mmcdn.com/riw/'+encodeURIComponent(id)+'.jpg',coverAspect:16/9,views:Number(d.num_viewers)||0,url:'https://chaturbate.com/'+id+'/',description:'',tags:this.tagGroup([...title.matchAll(/#([A-Za-z0-9_]+)/g)].map(x=>x[1].toLowerCase())),mediaKind:'video',chapters:null}},
  // Guests get a chat token for the topics they ask for; only the public message topic is requested.
  async liveChat(value){
    const id=this.roomId(value),d=await this.room(id);if(!d)throw Park.error('NOT_FOUND','Live room is offline or unavailable',{diagnostics:{reason:'OFFLINE'}});
    const uid=String(d.room_uid||'');if(!/^[A-Za-z0-9]{1,64}$/.test(uid))throw Park.error('PARSE','Invalid live data');
    const topic='RoomMessageTopic#RoomMessageTopic:'+uid,csrf=(await this.cookies.get('https://chaturbate.com'))?.csrftoken||'';
    const r=await this.http.post('https://chaturbate.com/push_service/auth/',{readOnly:true,timeout:30000,headers:{Referer:'https://chaturbate.com/'+id+'/','X-Requested-With':'XMLHttpRequest'},
      form:{presence_id:'+'+(await Park.crypto.uuid()).replace(/-/g,'').slice(0,11),topics:JSON.stringify({[topic]:{broadcaster_uid:uid}}),csrfmiddlewaretoken:csrf}});
    if(!r.ok)throw Park.error('HTTP','Live request failed',{status:r.status});
    let access;try{access=r.json()}catch(_){throw Park.error('PARSE','Invalid live data')}
    const channel=access?.channels?.[topic],host=access?.settings?.host,token=access?.token;
    if(typeof channel!=='string'||!channel||typeof token!=='string'||!token||!this.chat.domains.includes(host))throw Park.error('PARSE','Invalid live data');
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
    let packet; try { packet = JSON.parse(event.data); } catch (_) { throw Park.error('PARSE', 'Invalid live data'); }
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
  async videos(value){const id=this.roomId(value),d=await this.room(id);if(!d)throw Park.error('UNSUPPORTED','No playable live stream is available',{diagnostics:{reason:'OFFLINE'}});const u=this.publicUrl(d.hls_source);if(!u)throw Park.error('UNSUPPORTED','No playable live stream is available');return [{url:u.href,format:'hls',label:'Live',preferred:true,headers:{Referer:'https://chaturbate.com/'+id+'/'}}]}
});

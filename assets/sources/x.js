/* X recommendations and search require sign-in. Public subscriptions keep a separate anonymous read path. */
(function(){
  'use strict';
  const HOME='https://x.com';
  const FAIL='Site API changed; try again later';
  let bootstrap;
  function normalize(input){
    let s=String(input||'').trim();
    if(/^community:[1-9]\d{0,24}$/.test(s))return {id:s,label:s,kind:'community'};
    if(/^https?:\/\//i.test(s)){
      const u=new URL(s);
      if(u.protocol!=='https:'||!['x.com','www.x.com','twitter.com','www.twitter.com'].includes(u.hostname)||u.username||u.password) throw Park.error('CONFIG','Invalid subscription target');
      const parts=u.pathname.split('/').filter(Boolean);
      if(parts.length===3&&parts[0]==='i'&&parts[1]==='communities'&&/^[1-9]\d{0,24}$/.test(parts[2]))return {id:'community:'+parts[2],label:'community:'+parts[2],kind:'community'};
      if(parts.length>2||(parts.length===2&&!['media','with_replies'].includes(parts[1])))throw Park.error('CONFIG','Invalid subscription target');
      s=parts[0]||'';
    }
    s=s.replace(/^@/,'').toLowerCase();
    if(!/^[a-z0-9_]{1,15}$/.test(s)||['home','explore','i','settings','search'].includes(s)) throw Park.error('CONFIG','Invalid subscription target');
    return {id:s,label:'@'+s};
  }
  function walk(v,p){let out=[];if(v&&typeof v==='object'){if(p(v))out.push(v);for(const x of Object.values(v))out.push(...walk(x,p));}return out;}
  function initialState(html){
    const marker=/(?:window\.)?__INITIAL_STATE__\s*=\s*/.exec(html);
    if(!marker)throw Park.error('PARSE',FAIL);
    const start=marker.index+marker[0].length;let depth=0,quote=false,escape=false;
    for(let i=start;i<html.length;i++){const c=html[i];if(quote){if(escape)escape=false;else if(c==='\\')escape=true;else if(c==='"')quote=false;}else{if(c==='"')quote=true;else if(c==='{')depth++;else if(c==='}'&&--depth===0)return JSON.parse(html.slice(start,i+1));}}
    throw Park.error('PARSE',FAIL);
  }
  function registerOperations(state, text){
    // Relay metadata contains the operation kind as well as the persisted ID.
    const registry=/\bid\s*:\s*[\x60"']([\w-]{4,128})[\x60"']\s*,\s*metadata\s*:\s*\{[^{}]{0,256}\}\s*,\s*name\s*:\s*[\x60"'](\w+)[\x60"']\s*,\s*operationKind\s*:\s*[\x60"'](query|mutation)[\x60"']/g;
    for(const match of text.matchAll(registry)){
      const [,id,name,kind]=match;
      const tail=text.slice(match.index+match[0].length,match.index+match[0].length+4096);
      const providers=/^\s*,\s*text\s*:\s*null\s*,\s*providedVariables\s*:\s*\{([^{}]+)\}/.exec(tail);
      const flags=providers?.[1].match(/__relay_internal__pv__\w+(?=\s*:)/g)||[];
      state.operations.set(name,{id,kind,flags});
    }
  }

  function clientAssets(entry,url){
    // Vite records route dependencies by index. Keep those and static imports
    // ahead of unrelated routes, which can exceed the browsing time budget.
    const paths=new Set();
    function add(path){
      if(/^(?:\.\/)?(?:assets\/)?[\w.-]+\.js$/.test(path))paths.add(new URL(path,url).href);
    }
    const manifest=/\.f\s*=\s*(\[[^\]]+\])/.exec(entry);
    const home=/preloadSavedHomeTabFirstPage[\s\S]{0,512}?__vite__mapDeps\(\[([\d,\s]+)\]/.exec(entry);
    if(manifest&&home){
      let assets;
      try{assets=JSON.parse(manifest[1]);}catch{assets=[];}
      for(const index of home[1].split(','))add(assets[Number(index)]);
    }
    for(const match of entry.matchAll(/\bfrom\s*["'\x60]([^"'\x60]+\.js)["'\x60]/g))add(match[1]);
    for(const match of entry.matchAll(/["'\x60]((?:\.\/)?(?:assets\/)?[\w.-]+\.js)["'\x60]/g)){
      add(match[1]);
      if(paths.size>=256)break;
    }
    return [...paths];
  }

  function webClient(html){
    const text=html.replace(/\\(["/])/g,'$1');
    const entry=/\/\/abs\.twimg\.com\/x-web\/(?:[\w-]+\/)*entry-client-([\w-]+)\.js\b/.exec(text);
    if(!entry)return null;
    if(entry[1].startsWith('logged-out-'))throw Park.error('LOGIN_REQUIRED','Your login is invalid. Sign in again.');
    const client=/\b(AAAAAAAA[A-Za-z0-9%_-]{50,180})\b/.exec(text);
    if(!client)throw Park.error('PARSE',FAIL);
    const state={
      time:Date.now(), entry:'https:'+entry[0], operations:new Map(), assets:null,
      bearer:decodeURIComponent(client[1]),
      screenName:/"screen_name"\s*:\s*"([A-Za-z0-9_]{1,15})"/.exec(text)?.[1]
    };
    registerOperations(state,text);
    const early=/\/graphql\/([\w-]+)\/earlyActiveUserRequestQuery\b/.exec(text);
    const inline=/"(?:id|queryId)"\s*:\s*"([\w-]+)"[^{}]{0,120}"(?:name|operationName)"\s*:\s*"earlyActiveUserRequestQuery"/.exec(text);
    if(early||inline)state.operations.set('earlyActiveUserRequestQuery',{id:(early||inline)[1],kind:'query'});
    return state;
  }

  async function resolveOperation(source,state,name){
    if(state.operations.has(name))return state.operations.get(name);
    if(state.loading)await state.loading;
    if(state.operations.has(name))return state.operations.get(name);
    state.loading=(async()=>{
      if(!state.assets){
        const entry=await source.http.text(state.entry);
        registerOperations(state,entry);
        state.assets=clientAssets(entry,state.entry);
      }
      let budget=15;
      while(!state.operations.has(name)&&state.assets.length&&budget>0){
        const batch=state.assets.slice(0,3);
        const scripts=await Promise.allSettled(batch.map(url=>source.http.text(url)));
        for(const script of scripts){
          if(script.status==='fulfilled'&&script.value.length<=4*1024*1024)registerOperations(state,script.value);
        }
        if(scripts.every(script=>script.status==='rejected'))throw scripts[0].reason;
        state.assets.splice(0,batch.length);
        budget-=batch.length;
      }
    })();
    try{await state.loading;}finally{state.loading=null;}
    const operation=state.operations.get(name);
    if(!operation)throw Park.error('PARSE',FAIL);
    return operation;
  }

  async function prepare(source,refresh){
    if(!refresh&&bootstrap&&Date.now()-bootstrap.time<15*60*1000)return bootstrap;
    const r=await source.http.get(HOME+'/home');
    if(r.status===429)throw Park.error('BLOCKED','Too many requests. Try again later.');
    if(!r.ok)throw Park.error('LOGIN_REQUIRED','Your login is invalid. Sign in again.');
    const client=webClient(r.body);
    if(client){
      if(bootstrap?.entry===client.entry&&Date.now()-bootstrap.time<15*60*1000){
        for(const [name,op] of bootstrap.operations)if(!client.operations.has(name))client.operations.set(name,op);
        client.assets=bootstrap.assets?.slice();
        client.time=bootstrap.time;
      }
      bootstrap=client;
      return client;
    }
    const doc=Park.html.parse(r.body);
    const scripts=Array.from(doc.querySelectorAll('script[src]')).map(n=>n.getAttribute('src')).filter(s=>{try{const u=new URL(s);return u.protocol==='https:'&&u.hostname==='abs.twimg.com'&&u.pathname.includes('/main.');}catch{return false;}});
    if(scripts.length!==1)throw Park.error('LOGIN_REQUIRED','Your login is invalid. Sign in again.');
    const js=await source.http.text(scripts[0],{headers:{Cookie:''}});
    const bearer=/["'](AAAAAAAA[A-Za-z0-9%_-]{50,})["']/.exec(js);
    if(!bearer)throw Park.error('PARSE',FAIL);
    const state=initialState(r.body),features={};
    for(const d of walk(state.featureSwitch||{},()=>true))for(const [k,v]of Object.entries(d)){
      if(typeof v==='boolean')features[k]=v;else if(v&&typeof v.value==='boolean')features[k]=v.value;
    }
    const chunks=[];
    const runtime=Array.from(doc.querySelectorAll('script')).map(s=>s.textContent||'').find(s=>s.includes('.u='))||'';
    const names={},hashes={};
    for(const m of runtime.matchAll(/(?:\{|,)(\d+):"([A-Za-z0-9_.~-]+)"/g)){
      if(/bundle\.(?:HomeTimeline|Tweet|Bookmark|UserProfile|UserFollowLists|Search|Communities)/.test(m[2]))names[m[1]]=m[2];
      else if(/^[a-f0-9]{8,64}$/.test(m[2]))hashes[m[1]]=m[2];
    }
    const suffix=/\}\)\[[a-zA-Z]\]\+"([a-z]*\.js)"/.exec(runtime)?.[1];
    if(suffix)for(const [id,name]of Object.entries(names).sort((a,b)=>(a[1]==='bundle.HomeTimeline'?-1:1)-(b[1]==='bundle.HomeTimeline'?-1:1))){
      if(hashes[id])chunks.push(new URL(name+'.'+hashes[id]+suffix,new URL('.',scripts[0])).href);
    }
    bootstrap={time:Date.now(),js,bearer:decodeURIComponent(bearer[1]),features,chunks};return bootstrap;
  }
  async function api(source,name,variables){
    const cookies=await source.cookies.get(HOME+'/');
    if(!cookies.auth_token||!cookies.ct0)throw Park.error('LOGIN_REQUIRED','Sign in to X to use recommendations and search');
    const b=await prepare(source,name==='Viewer');
    let url,payload,write;
    if(b.entry){
      if(name==='Viewer'){
        name=b.operations.has('earlyActiveUserRequestQuery')?'earlyActiveUserRequestQuery':'viewerQuery';
        variables={};
      }
      if(name==='HomeTimeline'){
        variables={count:variables.count,requestContext:variables.cursor?'navigate':'launch',
          seenTweetIds:[],topicIds:[],tag:null,...(variables.cursor?{cursor:variables.cursor}:{})};
      }
      if(name==='UserByScreenName'){
        variables={screenName:variables.screen_name,withIdentity:false};
      }
      const operation=await resolveOperation(source,b,name);
      for(const flag of operation.flags||[])variables[flag]=flag.endsWith('viewerisloggedinrelayprovider');
      url='https://api.x.com/graphql/'+operation.id+'/'+name;
      write=operation.kind==='mutation';
      if(write!==['FavoriteTweet','UnfavoriteTweet','CreateBookmark','DeleteBookmark','FriendshipsCreate'].includes(name))
        throw Park.error('PARSE',FAIL);
      payload=write?{queryId:operation.id,variables}:{variables};
    }else{
      const pattern=new RegExp('queryId:"([A-Za-z0-9_-]+)",operationName:"'+name+'".{0,200}?featureSwitches:(\\[[^\\]]*\\])(?:,fieldToggles:(\\[[^\\]]*\\]))?');
      let m=pattern.exec(b.js);
      if(!m&&(b.chunks.length||b.chunkLoad)){
        if(!b.chunkLoad)b.chunkLoad=(async()=>{
          try {
            for(const url of b.chunks){
              const chunk=await source.http.text(url,{headers:{Cookie:'',Authorization:''}});
              if(chunk.length>4*1024*1024)throw Park.error('PARSE',FAIL);
              b.js+='\n'+chunk;
            }
            b.chunks=[];
          } catch(e){ bootstrap=null;throw e; }
        })();
        await b.chunkLoad;
        m=pattern.exec(b.js);
      }
      if(!m)throw Park.error('PARSE',FAIL);
      payload={variables,features:Object.fromEntries(JSON.parse(m[2]).map(k=>[k,b.features[k]===true])),fieldToggles:Object.fromEntries((m[3]?JSON.parse(m[3]):[]).map(k=>[k,false]))};
      url=HOME+'/i/api/graphql/'+m[1]+'/'+name;
      write=['FavoriteTweet','UnfavoriteTweet','CreateBookmark','DeleteBookmark','FriendshipsCreate'].includes(name);
    }
    const headers={Authorization:'Bearer '+b.bearer,'X-CSRF-Token':cookies.ct0,'X-Twitter-Auth-Type':'OAuth2Session','X-Twitter-Active-User':'yes',Referer:HOME+'/'};
    const res=write
      ? await source.http.post(url,{json:payload,headers})
      : await source.http.get(url,{params:Object.fromEntries(Object.entries(payload).map(([k,v])=>[k,JSON.stringify(v)])),headers});
    if(res.status===404){bootstrap=null;throw Park.error('PARSE',FAIL);}
    if(res.status===429)throw Park.error('BLOCKED','Too many requests. Try again later.');
    if(res.status===401){source.store.set('account',null);bootstrap=null;throw Park.error('LOGIN_REQUIRED','Your login is invalid. Sign in again.');}
    let data;try{data=res.json();}catch{throw Park.error('PARSE',FAIL);}
    if(res.status===401||data.errors?.some(e=>[32,89,239].includes(e.code))){source.store.set('account',null);bootstrap=null;throw Park.error('LOGIN_REQUIRED','Your login is invalid. Sign in again.');}
    if(res.status===429||data.errors?.some(e=>e.code===88))throw Park.error('BLOCKED','Too many requests. Try again later.');
    if(!res.ok||!data.data||data.errors?.length)throw Park.error('BLOCKED','Access is restricted. Check permissions on the original site, or follow or join there.');
    if(b.entry&&name==='UserByScreenName'&&data.data.user_result_by_screen_name){
      return {...data.data,user:data.data.user_result_by_screen_name};
    }
    return data.data;
  }
  async function currentUser(source){
    const data=await api(source,'Viewer',{withCommunitiesMemberships:true,withSubscribedTab:true,withCommunitiesMetadata:true});
    const viewer=data.viewer||data.viewer_v2;
    const active=viewer?.user_results?.result||viewer?.user||data.activeUser||data.user?.result;
    if(active?.rest_id)return active;
    if(bootstrap?.entry&&bootstrap.screenName&&viewer){
      const profile=await api(source,'UserByScreenName',{screen_name:bootstrap.screenName});
      if(profile.user?.result?.rest_id)return profile.user.result;
    }else if(!bootstrap?.entry){
      const user=walk(data,x=>x.__typename==='User'&&x.rest_id)[0];
      if(user)return user;
    }
    throw Park.error('LOGIN_REQUIRED','Your login is invalid. Sign in again.');
  }
  async function accountStatus(source){
    const cookies=await source.cookies.get(HOME+'/');
    if(!cookies.auth_token||!cookies.ct0){
      bootstrap=null;
      source.store.set('account',null);
      return {loggedIn:false};
    }
    const user=await currentUser(source);
    const name=user.core?.screen_name||user.legacy?.screen_name||user.screen_name||'X';
    source.store.set('account',{name});
    return {loggedIn:true,name};
  }
  function isoDate(value){const d=new Date(value);return Number.isNaN(d.getTime())?'':d.toISOString();}
  async function homeTimeline(source,req){return api(source,'HomeTimeline',{count:20,includePromotedContent:false,latestControlAvailable:true,requestContext:'launch',withCommunity:true,...(req.cursor?{cursor:req.cursor}:{})});}
  function tweetPost(tweet,userId){
    let t=tweet?.tweet||tweet;if(!t?.rest_id||!t.legacy)return null;
    if (t.legacy.retweeted_status_result) {
      if (userId) return null;
      const original=t.legacy.retweeted_status_result.result;
      t=original?.tweet||original;
      if(!t?.rest_id||!t.legacy)return null;
    }
    const author=t.core?.user_results?.result;
    if(userId && (author?.rest_id!==userId||t.legacy.retweeted_status_result))return null;
    const attachments=t.legacy.extended_entities?.media||[];
    const media=attachments.map(m=>{
      if(m.type==='photo')return {id:String(m.id_str||m.id||m.media_key),type:'image',url:m.media_url_https,preview:m.media_url_https};
      const v=(m.video_info?.variants||[]).filter(v=>v.content_type==='video/mp4').sort((a,b)=>(b.bitrate||0)-(a.bitrate||0))[0];
      return v?{id:String(m.id_str||m.id||m.media_key),type:'video',url:v.url,preview:m.media_url_https}:null;
    }).filter(Boolean);
    const handle=author?.core?.screen_name||author?.legacy?.screen_name||'';
    const name=author?.core?.name||author?.legacy?.name||'';
    const note=t.note_tweet?.note_tweet_results?.result;
    const hashtags=note?.entity_set?.hashtags||t.legacy.entities?.hashtags;
    const tags=[],seenTags=new Set();
    for(const h of Array.isArray(hashtags)?hashtags:[]){
      const tag=typeof h?.text==='string'?h.text.trim():'';
      if(!tag||tag.length>240||seenTags.has(tag.toLowerCase()))continue;
      seenTags.add(tag.toLowerCase());tags.push(tag);
    }
    return {id:t.rest_id,title:name||'@'+handle,uploader:handle,authors:handle?[handle]:[],tags,text:note?.text||t.legacy.full_text||'',date:isoDate(t.legacy.created_at),url:HOME+'/i/status/'+t.rest_id,media};
  }
  function timelinePosts(data,userId){
    const entries=walk(data,d=>d.entryId&&d.content);
    const tweets=[];
    for(const e of entries){if(/^promoted/.test(e.entryId))continue;
      const c=e.content;const direct=c.itemContent?.tweet_results?.result;if(direct)tweets.push(direct);
      for(const i of c.items||[]){const t=i.item?.itemContent?.tweet_results?.result;if(t)tweets.push(t);}
    }
    return [...new Map(tweets.map(t=>tweetPost(t,userId)).filter(Boolean).map(p=>[p.id,p])).values()];
  }
  function workId(id) {
    id=String(id);
    if(!/^[1-9]\d{0,24}$/.test(id))throw Park.error('NOT_FOUND',"This content doesn't exist or was removed");
    return id;
  }
  async function tweet(source,id) {
    const data=await api(source,'TweetResultByRestId',{tweetId:workId(id),withCommunity:true,includePromotedContent:false,withVoice:true});
    const result=walk(data,v=>v.rest_id===String(id)&&v.legacy)[0];
    if(!result)throw Park.error('NOT_FOUND',"This content doesn't exist or was removed");
    return result;
  }
  function commentTimeline(data) {
    const instructions=data?.threaded_conversation_with_injections_v2?.instructions;
    if(!Array.isArray(instructions))throw Park.error('PARSE','Invalid comment data');
    const rows=[],cursors=[];
    let terminated=false,cleared=false;
    const add=item=>{
      if(item?.itemType!=='TimelineTweet'||item.promotedMetadata)return;
      const result=item.tweet_results?.result;
      const value=result?.tweet||result;
      if(value?.rest_id&&value.legacy&&!value.legacy.retweeted_status_result)rows.push(value);
    };
    for(const instruction of instructions){
      if(instruction.type==='TimelineClearCache'){
        rows.length=0;cursors.length=0;terminated=false;cleared=true;
        continue;
      }
      if(instruction.type==='TimelineTerminateTimeline'&&instruction.direction==='Bottom')terminated=true;
      if(instruction.type!=='TimelineAddEntries')continue;
      const entries=instruction.entries;
      if(!Array.isArray(entries))throw Park.error('PARSE','Invalid comment data');
      for(const entry of entries){
        const content=entry?.content;
        if(!content||content.promotedMetadata||/(?:^|-)promoted-/.test(entry.entryId||''))continue;
        if(content.entryType==='TimelineTimelineCursor'&&content.cursorType==='Bottom'){
          if(typeof content.value!=='string'||content.value.length>32768)throw Park.error('PARSE','Invalid comment data');
          if(content.value)cursors.push(content.value);
        }else if(content.entryType==='TimelineTimelineItem')add(content.itemContent);
        else if(content.entryType==='TimelineTimelineModule'){
          if(!Array.isArray(content.items))throw Park.error('PARSE','Invalid comment data');
          for(const child of content.items){
            if(!/(?:^|-)promoted-/.test(child.entryId||''))add(child.item?.itemContent);
          }
        }
      }
    }
    if(new Set(cursors).size>1)throw Park.error('PARSE','Invalid comment data');
    return {rows,cursor:cursors[0],terminated,cleared};
  }
  async function commentFocus(source,root,focusId,rows) {
    if(focusId===root.rest_id)return root;
    const byId=new Map(rows.map(value=>[value.rest_id,value]));
    const focus=byId.get(focusId)||await tweet(source,focusId);
    const conversation=root.legacy.conversation_id_str;
    if(!conversation||focus.legacy.conversation_id_str!==conversation)throw Park.error('NOT_FOUND',"This content doesn't exist or was removed");
    if(conversation===root.rest_id)return focus;
    // The work itself may be a reply; side branches of the same conversation are not its comments.
    const visited=new Set([focusId]);
    let current=focus,lookups=0;
    for(let depth=0;depth<64;depth++){
      const parent=current.legacy.in_reply_to_status_id_str;
      if(parent===root.rest_id)return focus;
      if(!parent||parent===conversation||visited.has(parent))break;
      visited.add(parent);
      if(!byId.has(parent)){
        if(++lookups>8)throw Park.error('UNSUPPORTED','Comments are unavailable for this content');
        byId.set(parent,await tweet(source,parent));
      }
      current=byId.get(parent);
      if(current.legacy.conversation_id_str!==conversation)break;
      if(depth===63)throw Park.error('UNSUPPORTED','Comments are unavailable for this content');
    }
    throw Park.error('NOT_FOUND',"This content doesn't exist or was removed");
  }
  function commentItem(value,parentId) {
    const legacy=value.legacy,author=value.core?.user_results?.result;
    const note=value.note_tweet?.note_tweet_results?.result;
    let text=note?.text??legacy.full_text??'';
    if(typeof text!=='string')throw Park.error('PARSE','Invalid comment data');
    const urls=note?.entity_set?.urls||legacy.entities?.urls||[];
    for(const link of Array.isArray(urls)?urls:[]){
      const target=Park.comments.url(link.expanded_url);
      if(target&&typeof link.url==='string'&&link.url)text=text.split(link.url).join(target);
    }
    const body=Park.comments.text(text);
    const attachments=legacy.extended_entities?.media||[];
    for(const attachment of Array.isArray(attachments)?attachments:[]){
      const url=attachment.type==='photo'?Park.comments.url(attachment.media_url_https):null;
      if(url)body.push({type:'image',url});
    }
    if(!body.length&&attachments.length){
      const url=HOME+'/i/status/'+value.rest_id;
      body.push({type:'link',text:url,url});
    }
    if(!body.length)return null;
    const handle=author?.core?.screen_name||author?.legacy?.screen_name||'';
    const count=number=>Number.isSafeInteger(number)&&number>=0?number:undefined;
    const replyCount=count(legacy.reply_count)||0;
    return {id:workId(value.rest_id),parentId:parentId||undefined,
      author:{name:author?.core?.name||author?.legacy?.name||'',
        url:/^[A-Za-z0-9_]{1,15}$/.test(handle)?HOME+'/'+handle:undefined,
        avatar:Park.comments.url(author?.avatar?.image_url||author?.legacy?.profile_image_url_https)||undefined},
      body,date:isoDate(legacy.created_at),likes:count(legacy.favorite_count),replyCount,repliesAvailable:replyCount>0};
  }
  async function comments(source,value,req={}) {
    const id=workId(value),parent=req.parentId==null?null:workId(req.parentId),focus=parent||id;
    const page=Number(req.page||1);
    if(!Number.isSafeInteger(page)||page<1||!['default',''].includes(req.sort||'default'))throw Park.error('CONFIG','Invalid comment data');
    let previous;
    if(req.cursor!=null){
      let cursor;
      try{if(typeof req.cursor!=='string'||req.cursor.length>65536)throw new Error();cursor=JSON.parse(req.cursor);}catch{throw Park.error('CONFIG','Invalid comment data');}
      if(cursor?.work!==id||cursor.focus!==focus||cursor.kind!=='Bottom'||typeof cursor.value!=='string'||!cursor.value||cursor.value.length>32768||/[\x00-\x1f\x7f]/.test(cursor.value))throw Park.error('CONFIG','Invalid comment data');
      previous=cursor.value;
    }else if(page!==1)throw Park.error('CONFIG','Invalid comment data');
    // Always confirm the original work is still readable first; parent-comment requests must not bypass the original work's permissions.
    const root=await tweet(source,id);
    const data=await api(source,'TweetDetail',{focalTweetId:focus,referrer:'tweet',
      with_rux_injections:false,rankingMode:'Relevance',includePromotedContent:false,
      withCommunity:true,withQuickPromoteEligibilityTweetFields:true,withBirdwatchNotes:true,
      withVoice:true,isReaderMode:false,...(previous?{cursor:previous}:{})});
    const timeline=commentTimeline(data),focal=await commentFocus(source,root,focus,timeline.rows);
    const seen=new Set(),items=[];
    for(const row of timeline.rows){
      if(row.rest_id===focus||row.legacy.in_reply_to_status_id_str!==focus||
          row.legacy.conversation_id_str!==focal.legacy.conversation_id_str||seen.has(row.rest_id))continue;
      seen.add(row.rest_id);
      const item=commentItem(row,parent);
      if(item)items.push(item);
    }
    if(items.length>200)throw Park.error('PARSE','Invalid comment data');
    const hasNext=!timeline.terminated&&!!timeline.cursor&&timeline.cursor!==previous;
    const reset=!!previous&&timeline.cleared;
    return {items,page:reset?1:page,reset,hasNext,
      cursor:hasNext?JSON.stringify({work:id,focus,kind:'Bottom',value:timeline.cursor}):undefined,
      total:Number.isSafeInteger(focal.legacy.reply_count)&&focal.legacy.reply_count>=0?focal.legacy.reply_count:undefined};
  }
  const mediaFilter={key:'mediaType',label:'Media type',type:'select',default:'all',values:[{value:'all',label:'All'},{value:'image',label:'Images'},{value:'video',label:'Video'},{value:'text',label:'Text only'},{value:'mediaOnly',label:'Media only'}]};
  function publicPost(t){
    const handle=t.author?.screen_name||'';
    return {id:String(t.id),title:t.author?.name||handle,uploader:handle,authors:handle?[handle]:[],text:t.text||'',url:t.url||HOME+'/i/status/'+t.id,date:isoDate(t.created_at),media:[...(t.media?.photos||[]).map(p=>({type:'image',url:p.url,preview:p.url})),...(t.media?.videos||[]).map(v=>({type:'video',url:v.url,preview:v.thumbnail_url||''}))]};
  }
  function postWork(post,type){
    const media=post.media.filter(m=>type==='all'||type==='mediaOnly'||m.type===type);
    if((type==='text'&&post.media.length)||(type==='mediaOnly'&&!post.media.length)||(['image','video'].includes(type)&&!media.length))return null;
    const first=media[0];
    return {...post,media:post.media,subtitle:post.text,cover:first?.preview||'',presentation:'post',mediaKind:first?.type==='video'?'video':media.length?'comic':'article',coverAspect:first?.type==='video'?16/9:1,pages:post.media.length};
  }
  function workPage(data,req,mediaType='all'){
    if(!['all','image','video','text','mediaOnly'].includes(mediaType))throw Park.error('CONFIG','Invalid media type');
    const cursor=walk(data,x=>x.cursorType==='Bottom'&&x.value).at(-1)?.value;
    const items=timelinePosts(data).map(post=>{
      const media=post.media.filter(m=>mediaType==='all'||mediaType==='mediaOnly'||m.type===mediaType);
      if((mediaType==='text'&&post.media.length)||(mediaType==='mediaOnly'&&!post.media.length)||(['image','video'].includes(mediaType)&&!media.length))return null;
      const first=media[0];
      return {...post,media:post.media,subtitle:post.text,cover:first?.preview||'',
        presentation:'post',
        mediaKind:first?.type==='video'?'video':'comic',coverAspect:first?.type==='video'?16/9:1,
        pages:post.media.length};
    }).filter(Boolean);
    return {items,page:Math.max(1,Number(req.page)||1),cursor,hasNext:!!cursor&&cursor!==req.cursor};
  }
  async function community(source,target){
    const data=await api(source,'CommunityByRestId',{communityId:target.id.slice('community:'.length)});
    const result=data.communityResults?.result;
    if(result?.__typename!=='Community'||!result.name)throw Park.error('NOT_FOUND',"This content doesn't exist or was removed");
    return {...target,label:result.name};
  }
  async function communityPosts(source,target,cursor){
    const data=await api(source,'CommunityTweetsTimeline',{
      communityId:target.id.slice('community:'.length),count:20,
      displayLocation:'Community',rankingMode:'Relevance',withCommunity:true,
      ...(cursor?{cursor}:{})
    });
    const result=data.communityResults?.result;
    if(result?.__typename!=='Community')throw Park.error('NOT_FOUND',"This content doesn't exist or was removed");
    const timeline=result.ranked_community_timeline?.timeline;
    if(!timeline)throw Park.error('PARSE',FAIL);
    const page=workPage(timeline,{cursor});
    return {items:page.items,cursor:page.cursor,hasNext:page.hasNext};
  }
  Park.register({key:'x',name:'X / Twitter',version: '0.0.30', minAppVersion: '0.13.6',postShortVideos:true,type:'video',category:'other',homepage:HOME,domains:['x.com','twitter.com','abs.twimg.com','pbs.twimg.com','video.twimg.com','api.fxtwitter.com'],network:{vpnHint:true},media:{mode:'native',scope:'session',origin:HOME},description:'Sign in to browse recommendations, follow creators and view your following list',idExample:'NASA',
    linkPatterns:['(?:x|twitter)\\.com/(?:[A-Za-z0-9_]+/status|i/(?:web/)?status)/(\\d+)(?:[/?#]|$)'],
    idPattern:'^([1-9]\\d{14,24})$',
    defaultFeed:'recommend',feeds:[{key:'recommend',label:'Recommended',options:[mediaFilter]},{key:'photos',label:'Gallery'},{key:'videos',label:'Video collection'}],
    comments(id,req={}) { return comments(this,id,req); },
    async detail(id) {
      const post=tweetPost(await tweet(this,id));
      const first=post.media[0];
      return {...post,description:post.text,subtitle:post.text,cover:first?.preview||'',mediaKind:first?.type==='video'?'video':'comic',
        tags:post.tags.length?[{namespace:'tag',label:'Tags',tags:post.tags.map(name=>({name,keyword:'#'+name}))}]:[],
        pages:post.media.filter(m=>m.type==='image').length,chapters:post.media.length?null:[]};
    },
    async chapter(id) {
      const post=tweetPost(await tweet(this,id));
      return {pages:post.media.filter(m=>m.type==='image').map(m=>({url:m.url}))};
    },
    async videos(id) {
      const post=tweetPost(await tweet(this,id));
      return post.media.filter(m=>m.type==='video').map((m,i)=>({url:m.url,label:String(i+1),type:'mp4'}));
    },
    async interaction(id,req={}) {
      let result=await tweet(this,id);
      const states=()=> {
        if(typeof result.legacy.favorited!=='boolean'||typeof result.legacy.bookmarked!=='boolean')throw Park.error('PARSE','Invalid site interaction data');
        return [{type:'like',value:result.legacy.favorited},{type:'favorite',value:result.legacy.bookmarked}];
      };
      if(req.value!==undefined){
        if(!['like','favorite'].includes(req.type)||typeof req.value!=='boolean')throw Park.error('CONFIG','Invalid site interaction data');
        if(states().find(s=>s.type===req.type).value!==req.value){
          const name=req.type==='like'?(req.value?'FavoriteTweet':'UnfavoriteTweet'):(req.value?'CreateBookmark':'DeleteBookmark');
          await api(this,name,{tweet_id:workId(id)});
          result=await tweet(this,id);
          if(states().find(s=>s.type===req.type).value!==req.value)throw Park.error('AUTH','Site action failed. Please retry');
        }
      }
      return states();
    },
    searchHint:'Sign in to search posts, users or topics',searchFilters:[mediaFilter,{key:'sort',label:'Sort',type:'select',default:'Top',values:[{value:'Top',label:'Popular'},{value:'Latest',label:'Latest'}]}],
    async feed(key,req={}){
      if(!['recommend','photos','videos'].includes(key))throw Park.error('CONFIG','Unknown recommendation list');
      if(Number(req.page)>1&&!req.cursor)throw Park.error('CONFIG','Load recommendations in order');
      const data=await homeTimeline(this,req);
      return workPage(data,req,key==='photos'?'image':key==='videos'?'video':req.options?.mediaType||'all');
    },
    async search(req={}){
      const keyword=String(req.keyword||'').trim();
      if(!keyword)return {items:[],page:1,hasNext:false};
      if(Number(req.page)>1&&!req.cursor)throw Park.error('CONFIG','Load search results in order');
      const type=req.filters?.mediaType||'all';
      if(!['all','image','video','text','mediaOnly'].includes(type))throw Park.error('CONFIG','Invalid media type');
      const sort=req.filters?.sort||'Top';
      if(!['Top','Latest'].includes(sort))throw Park.error('CONFIG','Invalid search order');
      const data=await api(this,'SearchTimeline',{rawQuery:keyword,count:20,querySource:'typed_query',product:type==='image'?'Photos':type==='video'?'Videos':sort,withGrokTranslatedBio:false,...(req.cursor?{cursor:req.cursor}:{})});
      return workPage(data,req,type);
    },
    account:{type:'cookies',title:'Sign in to X',hint:'Use auth_token and ct0; enable sensitive content on the site',loginUrl:HOME+'/i/flow/login',loginDomains:['x.com','twitter.com','accounts.google.com','appleid.apple.com','account.apple.com','oauth.twitter.com'],cookieUrl:HOME+'/',requiredCookies:['auth_token','ct0'],fields:[{key:'auth_token',label:'auth_token',secret:true},{key:'ct0',label:'ct0',secret:true}],
      async login(values){
        await this.cookies.set(HOME+'/',{auth_token:values.auth_token,ct0:values.ct0});
        bootstrap=null;
        this.store.set('account',null);
        try{
          const status=await accountStatus(this);
          if(!status.loggedIn)throw Park.error('LOGIN_REQUIRED','Your login is invalid. Sign in again.');
          return {name:status.name};
        }catch(error){
          bootstrap=null;
          await this.cookies.clear(HOME+'/');
          throw error;
        }
      },
      async logout(){
        await this.cookies.clear(HOME+'/');
        this.store.set('account',null);
        bootstrap=null;
      },
      async status(){return accountStatus(this);}
    },
    subscription:{joinedCreators:true,async media(scope,options={}){
      let result;
      if(scope.search)result=await this.search({...options,...scope.search});
      else if(scope.target)result=await this.subscription.posts.call(this,scope.target,options);
      else {
        if(!['recommend','photos','videos'].includes(scope.feed))throw Park.error('CONFIG','Unknown recommendation list');
        const kind=scope.feed==='photos'?'image':scope.feed==='videos'?'video':scope.options?.mediaType||'all';
        if(!['all','image','video','text','mediaOnly'].includes(kind))throw Park.error('CONFIG','Invalid media type');
        result=workPage(await homeTimeline(this,options),options,kind);
      }
      if(scope.target&&scope.options?.mediaType&&scope.options.mediaType!=='all'){
        const kind=scope.options.mediaType;
        if(!['image','video','text','mediaOnly'].includes(kind))throw Park.error('CONFIG','Invalid media type');
        result.items=result.items.flatMap(post=>{
          const media=post.media||[];
          if((kind==='text'&&media.length)||(kind==='mediaOnly'&&!media.length)||(['image','video'].includes(kind)&&!media.some(m=>m.type===kind)))return [];
          return [{...post,media:kind==='image'||kind==='video'?media.filter(m=>m.type===kind):media}];
        });
      }
      return {...result,items:result.items.map(p=>({...p,presentation:'post',
        media:p.media.map((m,i)=>({...m,id:m.id||String(i)}))}))};
    },communities:true,communityHint:'Sign in and paste a community link to browse posts. Short video mode plays videos from that community only.',communityExample:'https://x.com/i/communities/1234567890123456789',hint:'Sign in to X first; entering an @id follows that creator.',normalize,
      async resolve(input){const target=normalize(input);if(target.kind==='community')return community(this,target);if(!this.store.get('account'))throw Park.error('LOGIN_REQUIRED','Sign in to X first');const d=await api(this,'UserByScreenName',{screen_name:target.id,withSafetyModeUserFields:true,withGrokTranslatedBio:false});const u=d.user?.result;if(!u?.rest_id)throw Park.error('NOT_FOUND',"This content doesn't exist or was removed");await api(this,'FriendshipsCreate',{user_id:u.rest_id,include_blocked_by:true,include_blocking:true,include_followed_by:true,include_want_retweets:true,include_mute_edge:true,include_can_dm:true});return {id:target.id,label:u.core?.name||u.legacy?.name||target.label};},
      async targets(options={}){
        if(!this.store.get('account'))throw Park.error('LOGIN_REQUIRED','Sign in to X first');
        const self=await currentUser(this);
        if(!self?.rest_id)throw Park.error('LOGIN_REQUIRED','Your login is invalid. Sign in again.');
        if(options.mode==='page'){
          const query=String(options.query||'').trim();
          let data,targets;
          if(options.kind==='community'){
            data=await api(this,'CommunitiesMembershipsTimeline',{userId:self.rest_id,withCommunity:true,...(options.cursor?{cursor:options.cursor}:{})});
            targets=walk(data,x=>x.__typename==='Community'&&x.rest_id&&x.name).map(c=>({id:'community:'+c.rest_id,label:c.name,kind:'community'}));
          }else if(query){
            data=await api(this,'SearchTimeline',{rawQuery:query,count:20,querySource:'typed_query',product:'People',withGrokTranslatedBio:false,...(options.cursor?{cursor:options.cursor}:{})});
            targets=walk(data,x=>x.__typename==='User'&&x.rest_id&&(x.relationship_perspectives?.following===true||x.legacy?.following===true)).map(u=>{const id=String(u.core?.screen_name||u.legacy?.screen_name||'').toLowerCase();return id?{id,label:'@'+id,kind:'creator'}:null;}).filter(Boolean);
          }else{
            data=await api(this,'Following',{userId:self.rest_id,count:100,includePromotedContent:false,withVoice:true,...(options.cursor?{cursor:options.cursor}:{})});
            targets=walk(data,x=>x.__typename==='User'&&x.rest_id).map(u=>{const id=String(u.core?.screen_name||u.legacy?.screen_name||'').toLowerCase();return id?{id,label:'@'+id,kind:'creator'}:null;}).filter(Boolean);
          }
          const cursor=walk(data,x=>x.cursorType==='Bottom'&&x.value).at(-1)?.value||null;
          return {targets,queryApplied:!!query&&options.kind!=='community',cursor,hasNext:!!cursor&&cursor!==options.cursor};
        }
        if(options.kind==='community') {
          const targets=[],seen=new Set(),seenCursors=new Set();
          let cursor;
          do {
            const data=await api(this,'CommunitiesMembershipsTimeline',{userId:self.rest_id,withCommunity:true,...(cursor?{cursor}:{})});
            for(const c of walk(data,x=>x.__typename==='Community'&&x.rest_id&&x.name)){
              const id='community:'+c.rest_id;
              if(!seen.has(id)){seen.add(id);targets.push({id,label:c.name,kind:'community'});}
            }
            const next=walk(data,x=>x.cursorType==='Bottom'&&x.value).at(-1)?.value;
            if(!next)break;
            if(seenCursors.has(next))throw Park.error('PARSE',FAIL);
            seenCursors.add(next);
            cursor=next;
          } while(cursor);
          return targets;
        }
        const authors=[],seen=new Set(),cursors=new Set();let cursor;
        do{
          const data=await api(this,'Following',{userId:self.rest_id,count:100,includePromotedContent:false,withVoice:true,...(cursor?{cursor}:{})});
          for(const u of walk(data,x=>x.__typename==='User'&&x.rest_id)){
            const id=String(u.core?.screen_name||u.legacy?.screen_name||'').toLowerCase();
            if(id&&!seen.has(id)){seen.add(id);authors.push({id,label:'@'+id,kind:'creator'});}
          }
          const next=walk(data,x=>x.cursorType==='Bottom'&&x.value).at(-1)?.value;
          if(!next)break;
          if(cursors.has(next))throw Park.error('PARSE',FAIL);
          cursors.add(next);
          cursor=next;
        }while(cursor);
        return authors;
      },
      async posts(input,options){const target=normalize(input),cursor=options?.cursor;
        if(target.kind==='community')return communityPosts(this,target,cursor);
        const cookies=await this.cookies.get(HOME+'/');
        if(!cookies.auth_token||!cookies.ct0){
          if(this.store.get('account'))throw Park.error('LOGIN_REQUIRED','Your login is invalid. Sign in again.');
          const r=await this.http.get('https://api.fxtwitter.com/2/profile/'+target.id+'/media',{params:cursor?{cursor}:undefined,headers:{Cookie:'',Authorization:''}});
          if(!r.ok)throw Park.error('LOGIN_REQUIRED','Anonymous access is limited. Sign in and try again.');const d=r.json();if(d.code!==200)throw Park.error('LOGIN_REQUIRED','Anonymous access is limited. Sign in and try again.');
          const items=(d.results||[]).map(t=>({id:String(t.id),title:t.author?.name||t.author?.screen_name||'@'+target.id,uploader:t.author?.screen_name||'',authors:t.author?.screen_name?[t.author.screen_name]:[],text:t.text||'',url:t.url||HOME+'/'+target.id+'/status/'+t.id,date:isoDate(t.created_at),media:[...(t.media?.photos||[]).map(p=>({type:'image',url:p.url,preview:p.url})),...(t.media?.videos||[]).map(v=>({type:'video',url:v.url,preview:v.thumbnail_url||''}))]})).filter(p=>p.media.length);
          return {items,cursor:d.cursor?.bottom,hasNext:!!d.cursor?.bottom};
        }
        const user=await api(this,'UserByScreenName',{screen_name:target.id,withSafetyModeUserFields:true,withGrokTranslatedBio:false});const u=user.user?.result;
        if(!u?.rest_id)throw Park.error('NOT_FOUND',"This content doesn't exist or was removed");
        const data=await api(this,'UserTweets',{userId:u.rest_id,count:20,includePromotedContent:false,withQuickPromoteEligibilityTweetFields:true,withVoice:true,...(cursor?{cursor}:{})});
        const bottom=walk(data,x=>x.cursorType==='Bottom'&&x.value).at(-1)?.value;
        const items=timelinePosts(data,u.rest_id);
        if(!items.length&&!bottom&&u.privacy?.protected&&!u.relationship_perspectives?.following)throw Park.error('BLOCKED','Access is restricted. Check permissions on the original site, or follow or join there.');
        return {items,cursor:bottom,hasNext:!!bottom&&bottom!==cursor};
      }
    }
  });
})();

// This plugin declares its own update subscription dimensions and keeps the existing browse entries.
Park.enableUpdateSubscriptions(Park.__pending, {"dimensions":[{"key":"posts","label":"Channel or creator","hint":"Username, channel name or profile link"},{"key":"search","label":"Search keyword","hint":"Enter a work, author or topic keyword"},{"key":"filter","label":"Tag or author filter","hint":"Add from the detail page tag menu"}],"searchFilters":{"sort":"Latest"}});

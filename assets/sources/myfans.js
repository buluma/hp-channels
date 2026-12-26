(function(){
 'use strict';
 const HOME='https://myfans.jp',BASE='https://api.myfans.jp/api';
 function normalize(input){let s=String(input||'').trim();if(/^https?:\/\//i.test(s)){const u=new URL(s);if(u.protocol!=='https:'||!['myfans.jp','www.myfans.jp'].includes(u.hostname)||u.username||u.password)throw Park.error('CONFIG','Invalid subscription target');const p=u.pathname.split('/').filter(Boolean);if(p.length!==1)throw Park.error('CONFIG','Invalid subscription target');s=p[0];}s=s.replace(/^@/,'');if(!/^[a-zA-Z0-9_-]{1,64}$/.test(s))throw Park.error('CONFIG','Invalid subscription target');return {id:s,label:s};}
 // On the official site General = all ages and Woman = general adult; apply this to lists, search and details alike.
 async function api(source,path,params){const r=await source.http.get(BASE+path,{params:{...params,sexual_orientation:'woman'},headers:{'Content-Type':'application/json','google-ga-data':'event328','x-vercel-env':'production','X-Mf-Locale':'ja',Origin:HOME,Referer:HOME+'/',Cookie:''}});if(!r.ok)throw Park.error(r.status===404?'NOT_FOUND':'BLOCKED','Access restricted; check permissions on the site');return r.json();}
 const postIdPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
 function comment(row,workId,parentId){
   if(!postIdPattern.test(String(row?.id||''))||typeof row.body!=='string')throw Park.error('PARSE','Site API changed; try again later');
   const user=row.user||{},replyCount=Math.max(0,Number(row.replies_count)||0);
   return {id:workId+'/'+row.id,author:{name:typeof user.name==='string'?user.name:'',
     avatar:Park.comments.url(user.avatar_url,HOME)||undefined,
     url:/^[a-zA-Z0-9_-]{1,64}$/.test(user.username||'')?HOME+'/'+user.username:undefined},
     body:Park.comments.text(row.body),date:row.created_at||undefined,
     likes:Number.isFinite(row.likes_count)?Math.max(0,row.likes_count):undefined,
     parentId:parentId||undefined,replyCount,repliesAvailable:!parentId&&replyCount>0};
 }
 function post(p) {
   const media = [];
   // The site's player prefers main and otherwise plays trial; visible only indicates full-text access.
   const main = Array.isArray(p.videos?.main)
     ? p.videos.main.filter(v => v.url) : [];
   const trial = Array.isArray(p.videos?.trial)
     ? p.videos.trial.filter(v => v.url) : [];
   const videos = main.length ? main : trial;
   for (const v of videos) {
     media.push({
       type: 'video', url: v.url,
       preview: v.image_url || p.thumbnail_url || '',
       format: new URL(v.url).pathname.endsWith('.m3u8') ? 'hls' : 'mp4',
       previewOnly: !main.length
     });
   }
   // images on a video post are covers; when there is a video, do not show the blurred cover as a gallery.
   if (p.kind !== 'video' || !videos.length) {
     for (const i of Array.isArray(p.images) ? p.images : []) {
       if (i.url) media.push({
         type: 'image', url: i.url, preview: i.square_thumbnail_url || i.url,
         previewOnly: p.visible !== true, blurred: p.visible !== true
       });
     }
   }
   if (!media.length && p.thumbnail_url) media.push({
     type: 'image', url: p.thumbnail_url, preview: p.thumbnail_url, previewOnly: true,
     blurred: p.visible !== true
   });
   return {
     id: String(p.id), title: p.user?.name || '', text: p.body || '',
     url: HOME + '/posts/' + p.id, date: p.published_at || '',
     locked: p.visible !== true && !videos.length, media: media.map((m,i)=>({...m,id:String(i)})),
     coverBlurred: media[0]?.blurred === true
   };
 }
 async function workPage(source,d,req){
   if(!Array.isArray(d.data))throw Park.error('PARSE','Site API changed; try again later');
   const page=Math.max(1,Number(req.page)||1);
   // Ranking and recommendation APIs may return only summaries; fill in the real media rather than passing covers off as photo sets.
   const posts=await Park.utils.mapLimit(d.data,3,async p=>{
     if(Array.isArray(p.images)||(p.videos&&typeof p.videos==='object'))return p;
     const detail=await api(source,'/v2/posts/'+encodeURIComponent(p.id));
     if(detail.id!==p.id||(!Array.isArray(detail.images)&&!detail.videos))throw Park.error('PARSE','Site API changed; try again later');
     return {...p,...detail};
   });
   const items=posts.map(post).map(p=>({...p,subtitle:p.text,cover:p.media[0]?.preview||'',mediaKind:p.media[0]?.type==='video'?'video':'comic',presentation:'post'}));
   const next=d.pagination?.next;
   const hasNext=next!=null||(d.pagination?.next===undefined&&d.data.length===10&&(d.pagination?.total_pages==null||page<d.pagination.total_pages));
   return {items,page,cursor:hasNext?String(next||page+1):null,hasNext};
 }
 Park.register({
  previewContent: true,key:'myfans',name:'myfans.jp',version: '0.0.15', minAppVersion: '0.13.6',postShortVideos:true,type:'comic',category:'other',homepage:HOME,domains:['myfans.jp','api.myfans.jp','mfcdn.jp'],network:{vpnHint:true},media:{mode:'native',scope:'session',origin:HOME},description:'Creator subscriptions with public images, videos and video previews; member content requires site authorization',idExample:'haruni',
  defaultFeed:'recommend',feeds:[{key:'recommend',label:'Pickup'},{key:'ranking',label:'Rankings',options:[{key:'category',label:'Categories',default:'all',dynamic:true,values:[]},{key:'term',label:'Period',default:'daily',values:[{value:'daily',label:'Daily'},{value:'weekly',label:'Weekly'}]}]}],
  async categories(){
   if(this.categoryCache&&Date.now()-this.categoryCache.time<300000)return this.categoryCache.values;
   const data=await api(this,'/genres');
   if(!Array.isArray(data))throw Park.error('PARSE','Failed to parse category list');
   const values=[{value:'all',label:'All'}],seen=new Set(['all']);
   for(const row of data){
    if(!/^f-[a-z0-9-]{1,100}$/.test(row?.key||'')||typeof row.name!=='string'||!row.name.trim()||seen.has(row.key))continue;
    seen.add(row.key);values.push({value:row.key,label:row.name.trim()});
   }
   if(values.length<2||values.length>500)throw Park.error('PARSE','Failed to parse category list');
   this.categoryCache={time:Date.now(),values};return values;
  },
  async filterOptions(req){
   if(req.scope!=='feed'||req.feed!=='ranking'||req.filter!=='category')return [];
   return this.categories();
  },
  rankings:[{key:'ranking',label:'Rankings',category:'other',metric:'Site popularity',feed:'ranking'}],
  async comments(value,req={}){
   const workId=String(value||''),page=Number(req.cursor||req.page||1);
   if(!postIdPattern.test(workId)||!Number.isInteger(page)||page<1||page>100000||
      !['default',''].includes(req.sort||'default'))throw Park.error('CONFIG','Invalid pagination parameters');
   const parentId=String(req.parentId||'');
   if(parentId){
    const parts=parentId.split('/');
    if(parts.length!==2||parts[0]!==workId||!postIdPattern.test(parts[1]))throw Park.error('CONFIG','Invalid pagination parameters');
    if(page>1)return {items:[],page,hasNext:false};
    // The official reply-thread API returns the full array directly and does not accept the top-level comments' page pagination.
    const rows=await api(this,'/v1/comments/'+encodeURIComponent(parts[1])+'/replies');
    if(!Array.isArray(rows))throw Park.error('PARSE','Site API changed; try again later');
    const items=rows.map(row=>comment(row,workId,parentId));
    return {items,page,hasNext:false,total:items.length};
   }
   const data=await api(this,'/v2/posts/'+encodeURIComponent(workId)+'/comments',{page,per_page:20});
   if(!Array.isArray(data?.data)||!data.pagination||Number(data.pagination.current)!==page)
    throw Park.error('PARSE','Site API changed; try again later');
   const next=data.pagination.next;
   if(next!=null&&(!Number.isInteger(next)||next<=page))throw Park.error('PARSE','Site API changed; try again later');
   const seen=new Set(),items=data.data.map(row=>comment(row,workId)).filter(row=>!seen.has(row.id)&&seen.add(row.id));
   const hasNext=items.length>0&&next!=null;
   return {items,page,hasNext,cursor:hasNext?String(next):undefined};
  },
  async search(req={}){
   const keyword=String(req.keyword||'').trim();
   if(!keyword)return {items:[],page:1,hasNext:false};
   if(Number(req.page)>1&&!req.cursor)throw Park.error('CONFIG','Invalid pagination parameters');
   const d=await api(this,'/stream/posts',{query:keyword,sort_key:'publish_start_at',per_page:10,...(req.cursor?{cursor:req.cursor}:{page:1})});
   const result=await workPage(this,d,req);
   const cursor=d.cursor?.next;
   return {...result,cursor,hasNext:!!cursor&&cursor!==req.cursor};
  },
  async feed(key,req={}){
   if(!['recommend','ranking'].includes(key))throw Park.error('CONFIG','Invalid pagination parameters');
   const page=Number(req.cursor||req.page||1);
   if(!Number.isInteger(page)||page<1||page>100000)throw Park.error('CONFIG','Invalid pagination parameters');
   const term=req.options?.term||'daily';
   if(!['daily','weekly'].includes(term))throw Park.error('CONFIG','Invalid pagination parameters');
   const category=String(req.options?.category||'all');
   if(key==='ranking'&&category!=='all'&&!(await this.categories()).some(x=>x.value===category))throw Park.error('CONFIG','Invalid category');
   let d;
   if(key==='ranking'&&page===1&&category==='all'){
    // /zh-CN/ranking/posts defaults to the daily chart; only take the overall chart, since category charts must not mix into overall ranks.
    const groups=await api(this,'/ranking/posts',{term,all_posts_limit:10});
    const all=Array.isArray(groups)?groups.find(g=>g.genre?.key==='all'):null;
    if(!all||!Array.isArray(all.data))throw Park.error('PARSE','Site API changed; try again later');
    d={data:all.data};
   }else{
    // The “全部” (All) entry on the official overview provides further pages of the same chart.
    d=await api(this,key==='ranking'?'/ranking/posts/'+encodeURIComponent(category):'/stream/posts/pick',{page,per_page:10,...(key==='ranking'?{term}:{})});
   }
   return workPage(this,d,{page});
  },
  subscription:{hint:'View public images, videos and video previews in the app. Full member content depends on site permissions.',normalize,
   async resolve(input){const t=normalize(input),u=await api(this,'/v2/users/show_by_username',{username:t.id});if(!u.id)throw Park.error('NOT_FOUND',"This content doesn't exist or was removed");return {id:t.id,label:u.name||t.label};},
   async posts(input,options){const t=normalize(input),u=await api(this,'/v2/users/show_by_username',{username:t.id});if(!u.id)throw Park.error('NOT_FOUND',"This content doesn't exist or was removed");const page=Number(options?.cursor||1);if(!Number.isInteger(page)||page<1||page>100000)throw Park.error('CONFIG','Invalid pagination parameters');const d=await api(this,'/stream/users/'+encodeURIComponent(u.id)+'/posts',{page,per_page:10});return workPage(this,d,{page});},
   async media(scope,options={}){
    if(scope.search)return this.search({...options,...scope.search});
    return scope.target?this.subscription.posts.call(this,scope.target,options):this.feed(scope.feed,{...options,options:scope.options});
   }
  }
 });
})();

// This plugin declares its own update subscription dimensions and keeps the existing browse entries.
Park.enableUpdateSubscriptions(Park.__pending, {"dimensions":[{"key":"posts","label":"Channel or creator","hint":"Username, channel name or profile link"},{"key":"search","label":"Search keyword","hint":"Enter a work, author or topic keyword"}]});

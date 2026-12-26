(function(){
 'use strict';
 const HOME='https://www.fanbox.cc',BASE='https://api.fanbox.cc';
 function normalize(input){let s=String(input||'').trim();if(/^https?:\/\//i.test(s)){const u=new URL(s);if(u.protocol!=='https:'||u.username||u.password)throw Park.error('CONFIG','Invalid subscription target');if(u.hostname.endsWith('.fanbox.cc')&&!['www.fanbox.cc','api.fanbox.cc'].includes(u.hostname)&&u.pathname==='/')s=u.hostname.slice(0,-10);else if(u.hostname==='www.fanbox.cc'&&/^\/@[a-zA-Z0-9_-]+\/?$/.test(u.pathname))s=u.pathname.replace(/^\/@|\/$/g,'');else throw Park.error('CONFIG','Invalid subscription target');}s=s.replace(/^@/,'');if(!/^[a-zA-Z0-9_-]{1,64}$/.test(s))throw Park.error('CONFIG','Invalid subscription target');return {id:s,label:s};}
 async function api(source,url,params){const r=await source.http.get(url,{params,headers:{Origin:HOME,Referer:HOME+'/',Cookie:''}});if(!r.ok)throw Park.error('BLOCKED','Access restricted; check permissions on the site');return r.json().body;}
 async function postInfo(source,id){const p=(await api(source,BASE+'/post.info',{postId:id}))?.post;if(!p||String(p.id)!==String(id))throw Park.error('PARSE','Site API changed; try again later');return p;}
 Park.register({
  previewContent: true,key:'fanbox',name:'pixivFANBOX',version: '0.0.10', minAppVersion: '0.13.6',type:'comic',category:'other',homepage:HOME,domains:['fanbox.cc','pixiv.pximg.net'],network:{vpnHint:true},description:'Creator listings with public cover previews; member content not verified',idExample:'rosuuri',
 async comments(value,req={}) {
  const id=String(value||''),page=Math.max(1,Math.floor(Number(req.page)||1));
  if(!/^[1-9]\d{0,19}$/.test(id))throw Park.error('CONFIG','Invalid work ID');
  if(req.parentId)return {items:[],page,hasNext:false};
  const post=await postInfo(this,id);
  if(post.isRestricted)throw Park.error('BLOCKED','Access restricted; check permissions on the site');
  const cursorUrl=(value)=>{
   let u;try{u=new URL(value);}catch(_){throw Park.error('CONFIG','Invalid pagination parameters');}
   return u;
  };
  if(page>1&&!req.cursor)throw Park.error('CONFIG','Invalid pagination parameters');
  const current=req.cursor?cursorUrl(String(req.cursor)):null;
  const data=await api(this,current?.href||BASE+'/post.getComments',current?undefined:{postId:id,limit:10,offset:0});
  if(data?.viewMode==='PLEDGE_INSUFFICIENT')throw Park.error('BLOCKED','Access restricted; check permissions on the site');
  const list=data?.commentList;
  if(!list&&['COMMENTING_RESTRICTED','OWNER'].includes(data?.viewMode))throw Park.error('BLOCKED','Access restricted; check permissions on the site');
  if(!list||!Array.isArray(list.items))throw Park.error('PARSE','Invalid comment data');
  const seen=new Set();
  const parseComment=(row,root)=>{
   const cid=String(row?.id||''),parent=String(row?.parentCommentId||'0'),rootId=String(row?.rootCommentId||'0');
   if(!/^[1-9]\d*$/.test(cid)||typeof row.body!=='string'||(root?rootId!==root:rootId!=='0'||parent!=='0'))throw Park.error('PARSE','Invalid comment data');
   if(seen.has(cid))return null;
   seen.add(cid);
   const body=Park.comments.text(row.body),replies=[];
   if(!root){
    if(!Array.isArray(row.replies))throw Park.error('PARSE','Invalid comment data');
    const nested=row.replies.map(r=>parseComment(r,cid)).filter(Boolean),byId=new Map(nested.map(r=>[r.id,r]));
    for(const reply of nested){
     const visited=new Set([reply.id]);let parent=reply.parentId;
     while(parent!==cid){if(visited.has(parent)||!byId.has(parent))throw Park.error('PARSE','Invalid comment data');visited.add(parent);parent=byId.get(parent).parentId;}
     if(reply.parentId===cid)replies.push(reply);else byId.get(reply.parentId).replies.push(reply);
    }
    for(const reply of nested)reply.replyCount=reply.replies.length;
   }
   if(!body.length)return null;
   return {id:cid,parentId:root?parent:undefined,author:{name:String(row.user?.name||''),avatar:Park.comments.url(row.user?.iconUrl,HOME)||undefined},
    body,date:String(row.createdDatetime||''),likes:Math.max(0,Number(row.likeCount)||0),replies,replyCount:replies.length};
  };
  const items=list.items.map(row=>parseComment(row)).filter(Boolean);
  let cursor=null;
  if(list.nextUrl){
   const next=cursorUrl(String(list.nextUrl));
   if(Number(next.searchParams.get('offset'))<=Number(current?.searchParams.get('offset')||0))throw Park.error('PARSE','Invalid comment data');
   cursor=next.href;
  }
  return {items,page,cursor,hasNext:!!cursor};
 },
 subscription:{hint:'Public listings and cover previews supported; post content and member sign-in are not verified yet.',normalize,
  async resolve(input){return normalize(input);},
  async posts(input,options){const t=normalize(input);const d=await api(this,BASE+'/post.paginateCreator',{creatorId:t.id});const urls=d.pageUrls||[];const index=Number(options?.cursor||0);if(!Number.isInteger(index)||index<0||index>100000)throw Park.error('CONFIG','Invalid pagination parameters');if(index>=urls.length)return {items:[],hasNext:false};const u=new URL(urls[index]);if(u.origin!==BASE||u.pathname!=='/post.listCreator'||u.searchParams.get('creatorId')!==t.id)throw Park.error('PARSE','Site API changed; try again later');const page=await api(this,u.href);return {items:(page.posts||[]).map(p=>({id:p.id,title:p.title||'',text:p.excerpt||'',date:p.publishedDatetime||'',url:`https://${t.id}.fanbox.cc/posts/${p.id}`,locked:p.isRestricted===true,media:p.cover?.url?[{type:'image',url:p.cover.url,preview:p.cover.url,previewOnly:true}]:[]})),cursor:String(index+1),hasNext:index+1<urls.length};},
  async media(scope,options={}){
   const target=normalize(scope.target),result=await this.subscription.posts.call(this,target.id,options);
   const items=await Park.utils.mapLimit(result.items,3,async summary=>{
    if(summary.locked)return {...summary,id:String(summary.id),presentation:'post',media:summary.media.map((m,i)=>({...m,id:String(i)}))};
    const p=await postInfo(this,summary.id);
    const media=[];
    const add=(i,id)=>{if(i?.originalUrl)media.push({id:String(id),type:'image',url:i.originalUrl,preview:i.thumbnailUrl||i.originalUrl});};
    if(!p.isRestricted&&p.body){
     if(p.type==='image')for(let i=0;i<(p.body.images||[]).length;i++)add(p.body.images[i],String(i));
     if(p.type==='article')for(let i=0;i<(p.body.blocks||[]).length;i++){const block=p.body.blocks[i];if(block.type==='image')add(p.body.imageMap?.[block.imageId],String(i));}
    }else if(p.cover?.url)media.push({id:'cover',type:'image',url:p.cover.url,preview:p.cover.url,previewOnly:true});
    return {...summary,id:String(p.id),presentation:'post',title:p.title||summary.title,
      text:p.body?.text||(p.type==='article'?(p.body?.blocks||[]).map(b=>b.text||'').filter(Boolean).join('\n'):summary.text),locked:p.isRestricted===true,media};
   });
   return {...result,items};
  }
 }
 });
})();

// This plugin declares its own update subscription dimensions and keeps the existing browse entries.
Park.enableUpdateSubscriptions(Park.__pending, {"dimensions":[{"key":"posts","label":"Channel or creator","hint":"Username, channel name or profile link"}]});

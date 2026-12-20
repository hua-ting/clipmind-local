'use strict';
const $ = id => document.getElementById(id);
const esc = x => String(x).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const base = id => '/api/media/'+id;
const stamp = s => {
  let v=Math.max(0,Math.floor(s)), h=Math.floor(v/3600);
  return (h?h+':':'')+String(Math.floor(v/60)%60).padStart(2,'0')+':'+String(v%60).padStart(2,'0');
};
let library=[], hits=[], transcript=[], active=null, player=null, tab='all', selected=-1, panel='text', searchId=0, openId=0, poll;
function tell(text=''){ $('notice').textContent=text; $('notice').hidden=!text; }
async function api(url,opts){
  let response=await fetch(url,opts);
  if(!response.ok){
    let error=await response.json().catch(()=>({}));
    throw new Error(error.message || '处理失败，请检查本地服务及运行日志。');
  }
  return response.json();
}
function artwork(){
  let bars=Array.from({length:43},(_,i)=>'<i style="height:'+(6+Math.abs(Math.sin(i*.8)*Math.sin(i*.16)*44))+'%"></i>');
  return '<div class="audioArt">'+bars.join('')+'</div>';
}
function frame(m,sec){return base(m.id)+'/frames/'+sec;}
function showShelf(){
  const items=library.filter(m=>m.status==='READY');
  $('total').textContent=items.length;
  const shown=items.filter(m=>tab==='all'||(m.frames.length?'video':'audio')===tab);
  $('library').innerHTML=shown.map(m=>{
    const sec=m.frames.find(n=>n>=Math.min(90,m.duration*.25))??m.frames[0];
    const cover=m.frames.length?'<img alt="" loading="lazy" src="'+frame(m,m.source.startsWith('ClipMind')?0:sec)+'">':artwork();
    return '<button class="card" data-id="'+m.id+'"><div class="cover">'+cover+
      '<span class="badge">'+(m.frames.length?'▶　视频':'♫　音频')+'</span><span class="clock">'+stamp(m.duration)+'</span></div>'+
      '<div class="cardText"><h3>'+esc(m.title)+'</h3><div class="sub"><span>'+esc(m.source)+'</span><span>'+m.count+' 条字幕</span></div></div></button>';
  }).join('')||'<p class="empty">暂时没有可用的媒体。点击右上角导入，或直接把文件拖到此处。</p>';
  const labels={QUEUED:'等待处理',AUDIO:'提取音频',ASR:'语音转写',FRAMES:'提取画面',INDEX:'构建索引',FAILED:'处理失败，请检查文件格式和音轨'};
  $('jobs').innerHTML=library.filter(m=>m.status!=='READY').map(m=>'<div class="job"><b>'+esc(m.title)+'</b><span>'+
    (labels[m.status]||'准备中')+'　'+(m.status==='FAILED'?'<button data-retry="'+m.id+'">重试</button>':m.progress+'%')+'</span></div>').join('');
}
async function refresh(){
  clearTimeout(poll);
  try{
    library=await api('/api/media');
    showShelf();
    if(library.some(m=>!['READY','FAILED'].includes(m.status)))poll=setTimeout(refresh,1700);
  }catch(e){ tell(e.message);poll=setTimeout(refresh,3500); }
}
function viewing(yes){
  for(let id of ['intro','suggestions','shelf'])$(id).hidden=yes;
  $('studio').hidden=!yes;
  document.body.classList.toggle('viewing',yes);
}
function back(){
  ++searchId; ++openId;
  if(player)player.pause();
  player=active=null; hits=[]; transcript=[]; selected=-1;
  $('screen').replaceChildren(); $('q').value='';$('clear').hidden=true;
  tell();viewing(false);window.scrollTo(0,0);
}
function renderPanel(mode){
  panel=mode;
  const results=mode==='hits';
  $('resultsTab').hidden=!hits.length;
  $('resultsTab').textContent='搜索结果 '+hits.length;
  $('resultsTab').classList.toggle('on',results);
  $('transcriptTab').classList.toggle('on',!results);
  $('rows').innerHTML=(results?hits:transcript).map((row,i)=>{
    let title=results?library.find(m=>m.id===row.id)?.title:'';
    return '<button class="row'+(results&&selected===i?' selected':'')+'" data-i="'+i+'"><div><time>'+stamp(row.start)+'</time>'+
      esc(title||'')+'</div>'+esc(row.text)+'</button>';
  }).join('');
  if(!results) follow(true);
}
function follow(force=false){
  if(!player||panel!=='text')return;
  const i=transcript.findLastIndex(s=>s.start<=player.currentTime+.05);
  const row=$('rows').children[i];
  if(!row||(!force&&row.classList.contains('selected')))return;
  $('rows').querySelector('.selected')?.classList.remove('selected');
  row.classList.add('selected');
  $('rows').scrollTop=row.offsetTop-$('rows').firstChild.offsetTop-$('rows').clientHeight*.33;
}
function seek(sec,play=true){
  if(!player)return;
  player.currentTime=Math.min(sec,Math.max(0,active.duration-.1));
  if(play)player.play().catch(err=>{if(err.name!=='AbortError')tell('点击播放器继续播放。')});
  follow(true);
}
async function openMedia(id,sec,play,mode){
  const call=++openId;
  if(!active||active.id!==id){
    if(player)player.pause();
    active=library.find(m=>m.id===id);
    transcript=[]; viewing(true);
    const m=active, video=m.frames.length>0;
    $('screen').innerHTML=video?'<video controls playsinline preload="metadata"></video>':artwork()+'<audio controls preload="metadata"></audio>';
    player=$('screen').querySelector('video,audio');
    player.src=base(id)+'/stream';
    player.addEventListener('timeupdate',()=>follow());
    player.onerror=()=>tell('浏览器无法播放此编码。建议使用 H.264 + AAC 的 MP4 或 MP3 文件。');
    $('name').textContent=m.title;
    $('detail').textContent=m.source+'　·　'+stamp(m.duration)+'　·　'+m.count+' 条自动字幕';
    $('stripTitle').textContent=video?'画面时间轴':'音频';
    $('strip').innerHTML=m.frames.map(n=>'<button data-time="'+n+'" aria-label="跳转到 '+stamp(n)+'"><img loading="lazy" alt="" src="'+frame(m,n)+'"><span class="clock">'+stamp(n)+'</span></button>').join('');
  }
  $('mode').textContent=hits.length?'跨媒体搜索 · 按相关度排列':'本地播放 · 字幕跟随';
  renderPanel(mode);
  seek(sec,play);
  if(!transcript.length){
    try{
      const data=await api(base(id)+'/transcript');
      if(openId!==call)return;
      transcript=data.segments;
      if(panel==='text')renderPanel(panel);
    }catch(e){tell(e.message);}
  }
}
async function search(){
  const q=$('q').value.trim();
  if(!q){back();return;}
  const call=++searchId; tell('正在搜索本地媒体…');
  try {
    const matches=await api('/api/search?q='+encodeURIComponent(q));
    if(searchId!==call)return;
    if(!matches.length){tell('还没有建立索引的媒体，请等待处理完成。');return;}
    hits=matches; selected=0; tell();
    await openMedia(hits[0].id,hits[0].start,false,'hits');
    $('rows').scrollTop=0;
    if(hits[0].score<.32)tell('匹配度较低，以下片段仅供参考。');
  }catch(e){tell(e.message);}
}
async function upload(files){
  if(!files.length)return;
  back();$('upload').disabled=true;
  const issues=[];
  for(let file of files){
    const data=new FormData();data.append('file',file);
    tell('正在导入 '+file.name+'…');
    try{
      const result=await api('/api/media',{method:'POST',body:data,headers:{'X-ClipMind':'local'}});
      if(library.some(m=>m.id===result.id)) issues.push(file.name+' 已在媒体库中。');
    }catch(e){issues.push(file.name+'　'+e.message);}
    await refresh();
  }
  $('upload').disabled=false;tell(issues.join(' '));
}
$('upload').onclick=()=>$('file').click();
$('file').onchange=e=>{upload([...e.target.files]);e.target.value='';};
$('jobs').onclick=async e=>{
  const id=e.target.dataset.retry;
  if(id)try{await api(base(id)+'/retry',{method:'POST',headers:{'X-ClipMind':'local'}});await refresh();}catch(err){tell(err.message);}
};
$('q').oninput=()=>$('clear').hidden=!$('q').value;
$('search').onsubmit=e=>{e.preventDefault();search();};
$('suggestions').onclick=e=>{if(e.target.matches('button')){$('q').value=e.target.textContent;$('clear').hidden=false;search();}};
$('tabs').onclick=e=>{
  if(!e.target.dataset.type)return;
  tab=e.target.dataset.type;
  for(let b of $('tabs').children)b.classList.toggle('on',b===e.target);
  showShelf();
};
$('library').onclick=e=>{
  const card=e.target.closest('[data-id]');
  if(card){tell();hits=[];openMedia(card.dataset.id,0,false,'text');}
};
$('rows').onclick=e=>{
  const el=e.target.closest('[data-i]');
  if(!el)return;
  let i=Number(el.dataset.i);
  if(panel==='hits'){
    selected=i;const top=$('rows').scrollTop;
    openMedia(hits[i].id,hits[i].start,true,'hits');
    $('rows').scrollTop=top;
  }else seek(transcript[i].start);
};
$('strip').onclick=e=>{const b=e.target.closest('[data-time]');if(b)seek(Number(b.dataset.time));};
$('resultsTab').onclick=()=>renderPanel('hits');
$('transcriptTab').onclick=()=>renderPanel('text');
$('export').onclick=()=>{
  if(!transcript.length)return;
  const md='# '+active.title+'\n\n'+active.source+' · 自动转写，可能有误\n\n'+transcript.map(r=>'- ['+stamp(r.start)+'] '+r.text).join('\n');
  let url=URL.createObjectURL(new Blob([md],{type:'text/markdown;charset=utf-8'}));
  let a=document.createElement('a');a.href=url;a.download=active.title+'.md';a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);
};
$('return').onclick=$('home').onclick=$('clear').onclick=back;
document.addEventListener('dragover',e=>{e.preventDefault();if(e.dataTransfer.types.includes('Files'))$('drop').hidden=false;});
$('drop').ondragleave=()=>$('drop').hidden=true;
document.addEventListener('drop',e=>{e.preventDefault();$('drop').hidden=true;if(!$('upload').disabled)upload([...e.dataTransfer.files]);});
document.addEventListener('keydown',e=>{if(e.key==='Escape')back();});
refresh();

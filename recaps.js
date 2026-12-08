/* Shared night albums. The unguessable night link grants access to the album. */
(() => {
  'use strict';
  const API='https://pint-live-data-akka.akkaguwy.chatgpt.site';
  const $=id=>document.getElementById(id),safe=s=>String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const storage={get(k,f){try{return JSON.parse(localStorage.getItem(k))??f}catch{return f}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch{}}};
  let chosenFile=null;
  let nights=storage.get('pint-recap-nights',[]),current=null,signature='',busy=false,loading=false,requestId=crypto.randomUUID(),createId=crypto.randomUUID(),previewURL,selectedFile=null;
  const form=$('recap-moment-form'),status=$('recap-status'),fileInput=$('recap-media');
  const localTime=date=>{const d=new Date(date);return new Date(d-d.getTimezoneOffset()*60000).toISOString().slice(0,16)};
  function message(s){status.textContent=s}
  function link(id){const u=new URL(location.href);u.search='';u.hash='';u.searchParams.set('screen','recaps');u.searchParams.set('night',id);return u.href}
  async function call(path,body){const r=await fetch(API+path,{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,cache:'no-store',signal:AbortSignal.timeout(20000)});const v=await r.json();if(!r.ok)throw Error(v.error||'Request failed');return v}
  $('recap-venues').innerHTML=(typeof window.PintDirectory?.pubs==='function'?window.PintDirectory.pubs():[]).map(p=>`<option value="${safe(p.name)}"></option>`).join('');
  function list(){
    $('recap-saved').innerHTML=nights.length?nights.map(n=>`<div class="recap-saved-item"><button class="button button-outline" type="button" data-night="${safe(n.id)}">${safe(n.title)}</button><button class="button recap-remove-night" type="button" data-remove-night="${safe(n.id)}" aria-label="Remove ${safe(n.title)} from My nights">Remove</button></div>`).join(''):'<p class="small-print">No nights saved in this app yet. Join with a link or start one below.</p>';
    const last=nights[0];$('home-recap-label').textContent=last?'Live nights · '+last.title:'Start or join a night out';
  }
  function remember(n){nights=[n,...nights.filter(x=>x.id!==n.id)].slice(0,30);storage.set('pint-recap-nights',nights);list()}
  function timeline(moments){drawLive(moments);const next=JSON.stringify(moments);if(next===signature)return;signature=next;
    $('recap-summary').textContent=`${moments.length} moments · ${moments.filter(m=>m.mediaType==='image/jpeg').length} photos · ${moments.filter(m=>String(m.mediaType||'').startsWith('video/')).length} videos`;
    $('recap-timeline').innerHTML=moments.length?moments.map(m=>{const src=API+'/api/recaps/media/'+current.id+'/'+m.id;return `<article class="recap-card"><div class="recap-card-head"><time datetime="${new Date(m.occurredAt).toISOString()}">${safe(new Date(m.occurredAt).toLocaleString(undefined,{weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}))}</time><strong>${safe(m.venue||'Somewhere on the night')}</strong><small>Added by ${safe(m.author)}</small></div>${m.mediaType==='image/jpeg'?`<a href="${src}" target="_blank" rel="noopener"><img src="${src}" alt="${safe(m.note||'Night photo')}" loading="lazy" /></a>`:m.mediaType?`<video controls playsinline preload="metadata" src="${src}"></video><p><a href="${src}" target="_blank" rel="noopener">Open video ↗</a></p>`:''}${m.note?`<p>${safe(readableNote(m))}</p>`:''}</article>`}).join(''):'<p class="recap-empty">The night starts here. Add the first photo, video or memory.</p>';
  }
  async function load(id,quiet=false){if(loading)return false;loading=true;if(!quiet)message('Loading your night…');try{const v=await call('/api/recaps?id='+encodeURIComponent(id));if(current?.id!==id){signature='';current=v.night;entry.hidden=true;}remember(v.night);$('recap-album').hidden=false;$('recap-title').textContent=v.night.title;$('recap-share-link').value=link(id);timeline(v.moments);if(!quiet)message('');return true;}catch(e){message(e.message+' Your upload has not been cleared.');return false;}finally{loading=false}}

  // Live controls use ordinary shared moments, preserving compatibility with existing albums.
  const marker='[PINT LIVE] ';
  let liveMoments=[], livePending=false, retryEvent=null;
  const panel=document.createElement('section');
  panel.className='recap-live-panel';
  panel.innerHTML='<div style="background:#193c2c;color:#fff;border:1px solid #a98b56;border-radius:16px;padding:18px;margin:16px 0"><h3 id="live-state">Live Night Out</h3><p id="live-current"></p><p id="live-stats"></p><p id="live-members"></p><div style="display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(130px,1fr))"><button type="button" class="button button-gold" data-live="join">Join the night</button><button type="button" class="button button-outline" data-live="checkin">Check into pub</button><button type="button" class="button button-outline" data-live="photo">Photo / video</button><button type="button" class="button button-outline" data-live="quote">Add a quote</button><button type="button" class="button button-outline" data-live="vote">Vote next pub</button><button type="button" class="button button-outline" data-live="finish">Finish night</button></div><form id="live-entry" hidden style="margin-top:12px"><label id="live-label" for="live-value">Pub</label><input id="live-value" maxlength="100" list="recap-venues" required style="width:100%;margin:8px 0"><button class="button button-gold" type="submit">Save</button><button class="button button-outline" type="button" data-live="cancel">Cancel</button></form><p id="live-votes"></p><p class="small-print">Shared with anyone holding this night link. Votes and names are self-reported. No GPS tracking.</p></div>';
  $('recap-album').insertBefore(panel,$('recap-album').firstChild);
  const entry=$('live-entry'),value=$('live-value');
  let action='';
  function parseLive(m){
    if(typeof m.note!=='string'||!m.note.startsWith(marker))return null;
    try{const x=JSON.parse(m.note.slice(marker.length));return ['start','join','checkin','vote','finish'].includes(x.type)?x:null}catch{return null}
  }
  function drawLive(moments){
    liveMoments=moments;
    const events=moments.map(m=>({m,x:parseLive(m)})).filter(e=>e.x).sort((a,b)=>Number(a.m.occurredAt)-Number(b.m.occurredAt)||String(a.m.id).localeCompare(String(b.m.id)));
    const last=events.filter(e=>e.x.type==='start'||e.x.type==='finish').at(-1);
    const finished=last?.x.type==='finish', active=last?.x.type==='start';
    const stops=events.filter(e=>e.x.type==='checkin'), people=new Set(moments.map(m=>m.author).filter(Boolean));
    $('live-state').textContent=finished?'Night finished · recap':active?'● LIVE NIGHT OUT':'Live Night Out';
    $('live-current').textContent=stops.length?'Current pub: '+stops.at(-1).m.venue:'No pub checked in yet';
    $('live-stats').textContent=stops.length+' check-ins · '+moments.filter(m=>m.mediaType==='image/jpeg').length+' photos · '+moments.filter(m=>String(m.mediaType||'').startsWith('video/')).length+' videos';
    $('live-members').textContent=people.size?'Contributors: '+[...people].join(', '):'Invite your mates to join';
    const votes=new Map();
    const since=Number(stops.at(-1)?.m.occurredAt||0);
    events.filter(e=>e.x.type==='vote'&&Number(e.m.occurredAt)>=since).forEach(e=>votes.set(String(e.m.author).trim().toLowerCase(),e.m.venue));
    const tally=new Map();for(const pub of votes.values())tally.set(pub,(tally.get(pub)||0)+1);
    $('live-votes').textContent=tally.size?'Next pub votes: '+[...tally].sort((a,b)=>b[1]-a[1]).map(([p,n])=>p+' ('+n+')').join(' · '):'No votes for the next pub yet.';
    panel.querySelector('[data-live="join"]').textContent=active?'Join the night':finished?'Reopen night':'Start live night';
    for(const type of ['checkin','vote','finish'])panel.querySelector('[data-live="'+type+'"]').disabled=!active||livePending;
    panel.querySelector('[data-live="join"]').disabled=livePending;
  }
  async function postLive(type,pub=''){
    if(!current||busy||loading||livePending){message('Another action is in progress. Try again shortly.');return}
    const author=form.elements.author.value.trim()||window.prompt('Your display name');
    if(!author||!author.trim())return;
    const name=author.trim().slice(0,40);form.elements.author.value=name;
    const nightId=current.id,key=JSON.stringify([nightId,type,pub,name]);
    if(retryEvent?.key!==key)retryEvent={key,id:crypto.randomUUID(),time:Date.now()};
    const data=new FormData();
    Object.entries({id:retryEvent.id,nightId,author:name,venue:pub,note:marker+JSON.stringify({type}),occurredAt:String(retryEvent.time)}).forEach(([k,v])=>data.set(k,v));
    busy=true;livePending=true;drawLive(liveMoments);message('Saving live update…');
    try{
      const response=await fetch(API+'/api/recaps/moments',{method:'POST',body:data,signal:AbortSignal.timeout(30000)});
      if(!response.ok)throw Error('Could not save live update. Try again.');
      retryEvent=null;storage.set('pint-recap-author',name);entry.hidden=true;
      const refreshed=await load(nightId,true);if(refreshed)message('Live update saved for everyone.');
    }catch(e){message(e.message+' You can retry the same action.')}finally{busy=false;livePending=false;drawLive(liveMoments)}
  }
  panel.addEventListener('click',e=>{
    const type=e.target.closest('[data-live]')?.dataset.live;if(!type||busy||loading)return;
    if(type==='cancel'){entry.hidden=true;return}
    if(type==='photo'||type==='quote'){const details=form.closest('details');if(details)details.open=true;form.scrollIntoView({block:'center',behavior:'smooth'});if(type==='quote')form.elements.note.focus();return}
    if(type==='join'){const state=panel.querySelector('[data-live="join"]').textContent;postLive(state==='Join the night'?'join':'start');return}
    if(type==='finish'){if(confirm('Mark this night as finished for everyone? Photos and notes remain available.'))postLive('finish');return}
    action=type;entry.hidden=false;value.value='';$('live-label').textContent=type==='vote'?'Which pub next?':'Which pub are you at?';value.focus();
  });
  entry.addEventListener('submit',e=>{e.preventDefault();if(value.value.trim())postLive(action,value.value.trim().slice(0,100))});
  function readableNote(m){const x=parseLive(m);return x?({start:'Live night started',join:'Joined the night',checkin:'Checked into '+m.venue,vote:'Voted for '+m.venue,finish:'Night finished'})[x.type]:m.note}

  function invitedNightId(input){
    const value=String(input||'').trim();
    if(/^[0-9a-f-]{36}$/i.test(value))return value;
    try{
      const url=new URL(value);
      const id=url.searchParams.get('night');
      return id&&/^[0-9a-f-]{36}$/i.test(id)?id:null;
    }catch{return null}
  }
  $('recap-join').addEventListener('submit',async e=>{
    e.preventDefault();
    if(busy||loading){message('Finish the current action before joining another night.');return}
    const id=invitedNightId(e.target.elements.invite.value);
    if(!id){message('Paste a valid PINT night invitation link.');return}
    const button=e.submitter||e.target.querySelector('button[type="submit"]');
    button.disabled=true;
    try{
      if(await load(id)){
        const url=new URL(location.href);
        url.searchParams.set('screen','recaps');
        url.searchParams.set('night',id);
        history.replaceState(history.state,'',url);
        e.target.reset();
        message('Joined! This night is saved in My nights on this device. You can now add photos and memories.');
      }
    }finally{button.disabled=false}
  });
  $('recap-create').addEventListener('submit',async e=>{e.preventDefault();if(busy){message('Wait for your upload to finish.');return}const b=e.submitter;b.disabled=true;message('Creating night…');try{const v=await call('/api/recaps',{id:createId,title:e.target.elements.title.value.trim()});createId=crypto.randomUUID();e.target.reset();await load(v.night.id);const u=new URL(location.href);u.searchParams.set('night',v.night.id);history.replaceState(history.state,'',u);}catch(e){message(e.message)}finally{b.disabled=false}});
  $('recap-saved').addEventListener('click',e=>{
    const removal=e.target.closest('[data-remove-night]');
    if(removal){
      if(busy||loading){message('Finish the current action before removing a night.');return}
      const id=removal.dataset.removeNight;
      const night=nights.find(n=>n.id===id);
      if(!night)return;
      const active=current?.id===id;
      const warning=`Remove "${night.title}" from My nights on this device?\n\nThis does NOT delete the shared night, its photos or videos. Your mates and anyone with the invitation link can still open it.${active?' Any unposted moment in this night will be cleared.':''}`;
      if(!window.confirm(warning))return;
      nights=nights.filter(n=>n.id!==id);
      storage.set('pint-recap-nights',nights);
      if(active){
        current=null;signature='';entry.hidden=true;liveMoments=[];
        $('recap-album').hidden=true;
        $('recap-title').textContent='';
        $('recap-summary').textContent='';
        $('recap-timeline').replaceChildren();
        chosenFile=null;clearPreview();
        fileInput.value='';$('recap-camera-photo').value='';$('recap-camera-video').value='';
        form.elements.note.value='';form.elements.venue.value='';
      }
      const url=new URL(location.href);
      if(url.searchParams.get('night')===id){
        url.searchParams.delete('night');
        history.replaceState(history.state,'',url);
      }
      list();
      message('Removed from My nights on this device. The shared album is still available through its invitation link.');
      return;
    }
    const id=e.target.closest('[data-night]')?.dataset.night;
    if(id){
      if(busy||loading){message('Finish the current action before opening a night.');return}
      const u=new URL(location.href);u.searchParams.set('night',id);
      history.replaceState(history.state,'',u);load(id);
    }
  });
  $('recap-share').addEventListener('click',async()=>{if(!current)return;const url=link(current.id);try{if(navigator.share)await navigator.share({title:current.title,text:'Add your photos, videos and memories to our PINT night.',url});else{await navigator.clipboard.writeText(url);message('Night link copied. Send it to your mates.')}}catch(e){if(e.name!=='AbortError'){ $('recap-share-link').focus();$('recap-share-link').select();message('Copy the night link below.')}}});
  $('recap-refresh').addEventListener('click',()=>current&&load(current.id));
  const previews=$('recap-preview');function clearPreview(){if(previewURL)URL.revokeObjectURL(previewURL);previewURL=null;previews.replaceChildren()}
  function chooseMedia(e){
    const f=e.target.files?.[0];
    if(!f)return; // Cancelling the camera must not discard an earlier attachment.
    const isPhoto=f.type.startsWith('image/');
    const maxMB=isPhoto?20:30;
    if(f.size>maxMB*1024*1024){message('Choose a '+(isPhoto?'photo':'video')+' of '+maxMB+' MB or less.');e.target.value='';return}
    requestId=crypto.randomUUID();clearPreview();chosenFile=f;
    previewURL=URL.createObjectURL(f);
    const el=document.createElement(f.type.startsWith('video/')?'video':'img');
    el.src=previewURL;if(el.tagName==='VIDEO'){el.controls=true;el.playsInline=true}else el.alt='Selected photo';
    previews.append(el);
    const label=document.createElement('p');label.textContent=f.name+' · '+(f.size/1024/1024).toFixed(1)+' MB';previews.append(label);
    message(isPhoto?'Photo ready. Tap Add moment to upload it to this night.':'Video ready. Tap Add moment to upload it to this night.');
  }
  [fileInput,$('recap-camera-photo'),$('recap-camera-video')].forEach(el=>el.addEventListener('change',chooseMedia));
  $('recap-remove-media').addEventListener('click',()=>{fileInput.value='';$('recap-camera-photo').value='';$('recap-camera-video').value='';chosenFile=null;clearPreview();requestId=crypto.randomUUID()});
  form.addEventListener('input',()=>{requestId=crypto.randomUUID()});
  form.elements.author.value=storage.get('pint-recap-author','')||window.PintProfile?.load()?.name||'';
  form.elements.occurredAt.value=localTime(Date.now());
  form.addEventListener('submit',async e=>{e.preventDefault();if(!current||busy)return;const file=chosenFile,note=form.elements.note.value.trim();if(!file&&!note){message('Add a photo, video or note.');return}busy=true;const fields=[...form.elements];fields.forEach(el=>el.disabled=true);$('recap-progress').hidden=false;const progress=$('recap-progress');progress.value=0;message('Preparing your moment…');
    try{const data=new FormData();data.set('id',requestId);data.set('nightId',current.id);['author','venue','note'].forEach(k=>data.set(k,form.elements[k].value.trim()));data.set('occurredAt',String(new Date(form.elements.occurredAt.value).getTime()));if(file){if(file.type.startsWith('image/')){const jpeg=await window.PintPhotos.resize(file);data.set('media',await(await fetch(jpeg)).blob(),'photo.jpg')}else data.set('media',file)}
      await new Promise((resolve,reject)=>{const xhr=new XMLHttpRequest();xhr.open('POST',API+'/api/recaps/moments');xhr.timeout=180000;xhr.upload.onprogress=e=>{if(e.lengthComputable){progress.value=Math.round(e.loaded/e.total*100);message('Uploading '+progress.value+'%…')}};xhr.onload=()=>{let v;try{v=JSON.parse(xhr.responseText)}catch{}if(xhr.status>=200&&xhr.status<300)resolve();else reject(Error(v?.error||'Upload failed. Tap Add moment to retry.'))};xhr.onerror=()=>reject(Error('Connection lost. Tap Add moment to retry.'));xhr.ontimeout=()=>reject(Error('Upload timed out. Tap Add moment to retry.'));xhr.send(data)});
      storage.set('pint-recap-author',form.elements.author.value);form.elements.note.value='';fileInput.value='';$('recap-camera-photo').value='';$('recap-camera-video').value='';chosenFile=null;clearPreview();requestId=crypto.randomUUID();form.elements.occurredAt.value=localTime(Date.now());await load(current.id,true);message('Moment added for everyone ✓');
    }catch(e){message(e.message)}finally{busy=false;fields.forEach(el=>el.disabled=false);progress.hidden=true}
  });
  function fromURL(){const id=new URL(location.href).searchParams.get('night');if(id&&/^[0-9a-f-]{36}$/i.test(id)&&current?.id!==id)load(id)}
  document.addEventListener('pint:screen-change',e=>{if(e.detail.screen==='recaps'){fromURL();if(!current&&nights[0])load(nights[0].id)}});window.addEventListener('popstate',fromURL);
  setInterval(()=>{if(current&&!busy&&!document.hidden&&document.body.dataset.screen==='recaps')load(current.id,true)},8000);
  window.addEventListener('beforeunload',e=>{if(busy){e.preventDefault();e.returnValue=''}});list();fromURL();
})();

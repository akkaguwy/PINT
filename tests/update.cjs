'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('pwa.js','utf8');

function makeCase(installedVersion,serverVersion,updatedUrl){
  const nodes=Object.fromEntries(['pint-update-notice','pint-update-title','pint-update-now','pint-update-later','pint-update-message'].map(id=>[id,{
    id,hidden:true,disabled:false,textContent:'',listeners:{},addEventListener(name,callback){this.listeners[name]=callback}
  }]));
  const callbacks={};
  const timers=new Map();
  const window={
    setTimeout(fn,delay){timers.set(1,{fn,delay});return 1},clearTimeout(id){timers.delete(id)},
    addEventListener(type,cb){callbacks[type]=cb},
    setInterval(){}
  };
  const document={
    baseURI:'https://akkaguwy.github.io/PINT/',
    hidden:false,
    getElementById:id=>nodes[id],
    querySelector:()=>({content:installedVersion}),
    addEventListener(type,cb){callbacks[type]=cb}
  };
  const location={
    href:updatedUrl||'https://akkaguwy.github.io/PINT/?destination=Dublin&screen=home&v='+installedVersion,
    replace(next){this.replaced=next}
  };
  const fetch=async(url,options)=>{
    assert.match(url.href,/pint_check=/);
    assert.equal(options.cache,'no-store');
    return {ok:true,text:async()=>"const CACHE_NAME='pint-offline-v"+serverVersion+"';"};
  };
  const navigator={onLine:true};
  vm.runInNewContext(source,{
    window,document,location,navigator,history:{replaceState(_s,_t,url){location.href=url}},
    fetch,URL,console,Date
  });
  return {nodes,callbacks,location,window,navigator,timers};
}

(async()=>{
  const newer=makeCase('4.5','4.6');
  newer.callbacks.load();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(newer.nodes['pint-update-notice'].hidden,false);
  assert.match(newer.nodes['pint-update-message'].textContent,/4\.6/);
  await newer.nodes['pint-update-now'].listeners.click();
  assert.ok(newer.location.replaced);
  const next=new URL(newer.location.replaced);
  assert.equal(next.searchParams.get('destination'),'Dublin');
  assert.equal(next.searchParams.get('screen'),'home');
  assert.equal(next.searchParams.get('v'),'4.6');
  assert.ok(next.searchParams.get('updated'));

  const landed=makeCase('4.6','4.6',next.href);
  assert.equal(landed.nodes['pint-update-notice'].hidden,false);
  assert.match(landed.nodes['pint-update-title'].textContent,/latest version/);
  assert.equal(landed.nodes['pint-update-now'].hidden,true);
  assert.equal(landed.timers.get(1).delay,3000);
  landed.timers.get(1).fn();
  assert.equal(landed.nodes['pint-update-notice'].hidden,true);
  assert(!new URL(landed.location.href).searchParams.has('updated'));
  const stale=makeCase('4.5','4.6',next.href);
  assert.equal(stale.nodes['pint-update-now'].hidden,false);
  assert.equal(stale.timers.size,0);
  const html=fs.readFileSync('index.html','utf8'), worker=fs.readFileSync('sw.js','utf8');
  assert.equal(html.match(/name="pint-version" content="([\d.]+)"/)[1],worker.match(/pint-offline-v([\d.]+)/)[1]);
  const current=makeCase('4.5','4.5');
  current.callbacks.load();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(current.nodes['pint-update-notice'].hidden,true);

  const old=makeCase('4.5','4.4');
  old.callbacks.load();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(old.nodes['pint-update-notice'].hidden,true);
  // A sender on an older build must share the *currently published* version.
  const sender=makeCase('4.5','4.6');
  assert.equal(await sender.window.PintUpdates.getPublishedVersion(),'4.6');
  assert.equal(sender.nodes['pint-update-notice'].hidden,false);
  // Offline sharing can still construct a link; the receiver fetches current HTML.
  sender.navigator.onLine=false;
  assert.equal(await sender.window.PintUpdates.getPublishedVersion(),'4.5');
  const app=fs.readFileSync('app.js','utf8');
  assert.match(app,/PintUpdates\?\.getPublishedVersion\?\.\(\)/);
  assert.match(app,/&fresh=/);
  console.log('PINT update detection, fresh-link sharing, offline fallback and route preservation passed');
})().catch(err=>{console.error(err);process.exitCode=1});

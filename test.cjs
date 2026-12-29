/* node test.cjs | node test.cjs --local (reads extension packages only) */
const assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const {webcrypto:crypto, randomUUID}=require("node:crypto");
const root=__dirname;
let installed=[], approval=true, code="", net=false, failDownload=false, badMetadata=false;
const files=new Map(), cloud=new Map(), collections=[], prefs=new Map(), metadata=new Map();
const AM={
  SCOPE_PROFILE:1, STATE_DOWNLOADED:3,
  getAddonsByTypes:async()=>installed,
  getAddonByID:async id=>installed.find(x=>x.id===id),
  async getInstallForFile(file) {
    const rec=metadata.get(await b.sha(files.get(file)));
    assert(rec);
    return {state:3,addon:{type:"extension",...rec,id:badMetadata?"other@example.org":rec.id},
      install(){installed=installed.filter(a=>a.id!==rec.id);installed.push(rec)},cancel(){}};
  }
};
const IOUtils={
  makeDirectory:async()=>{},remove:async p=>files.delete(p),
  stat:async p=>({type:"regular",size:files.get(p).length,lastModified:1}),
  read:async p=>files.get(p),write:async(p,v)=>files.set(p,v),
  exists:async p=>files.has(p),readUTF8:async p=>files.get(p),writeUTF8:async(p,v)=>files.set(p,v)
};
const Services={
  io:{newURI:s=>({QueryInterface:()=>({file:{path:s.slice(5)}})})}, uuid:{generateUUID:()=>"{"+randomUUID()+"}"},
  vc:{compare:(a,b)=>a.localeCompare(b,"en",{numeric:true})},
  prefs:{prefHasUserValue:k=>prefs.has(k)},prompt:{confirm:()=>approval,prompt:(w,t,m,v)=>{v.value=code;return true},alert(){}}
};
const Zotero={
  version:"10.0.6",
  getMainWindow:()=>null,Users:{getCurrentUserID:()=>42},Libraries:{userLibraryID:1},
  Prefs:{get:k=>prefs.get(k),set:(k,v)=>prefs.set(k,v)}, Profile:{dir:"Mac"},
  Sync:{Runner:{downloadFile:async i=>{if(!failDownload) files.set(i.key,cloud.get(i.key))}}},
  Collections:{getByLibrary:()=>collections},
  Collection:class {items=[];saveTx(){this.id=1;collections.push(this)} getChildItems(){return this.items}},
  Item:class {isNote(){return true} isAttachment(){return false} getNoteTitle(){return this.t}
    setNote(t){this.t=t} getNote(){return this.t} setCollections(){} loadDataType(){}
    saveTx(){if(!collections[0].items.includes(this))collections[0].items.push(this)}},
  File:{pathToFile:p=>p},Attachments:{importFromFile:async({file,title})=>{
    const key=String(cloud.size+1).padStart(8,"A");
    const item={key,isAttachment:()=>true,isStoredFileAttachment:()=>true,isNote:()=>false,
      getField:()=>title,getFilePathAsync:async()=>files.has(key)?key:false};
    cloud.set(key,files.get(file));collections[0].items.push(item);return item;
  }}
};
const b=vm.runInNewContext(fs.readFileSync(path.join(root,"src/bootstrap.js"),"utf8")+
  "\n"+fs.readFileSync(path.join(root,"src/settings.js"),"utf8")+
  "\n"+fs.readFileSync(path.join(root,"src/panel.js"),"utf8")+
  "\n;({identity,fingerprint,verify,seal,setup,publish,receive,readState,sha,scan,plan,run,nutstore,installBytes,official,MODE,SELF,startup,shutdown,diagnose,openBridge,intervalMinutes,updateSelection,inspectPlan,exclusions})",
  {ChromeUtils:{importESModule:()=>({AddonManager:AM})},Zotero,Services,PathUtils:{join:path.join,tempDir:"tmp"},
    Components:{interfaces:{}},IOUtils,crypto,TextEncoder,TextDecoder,atob,btoa,Uint8Array,
    setInterval(){},clearInterval(){},setTimeout(){},clearTimeout(){},fetch:async()=>{net=true;throw Error("Unexpected fetch")}});
async function addon(id,name,version,buf) {
  const hash=await b.sha(buf);
  files.set(hash,buf);
  const obj={id,name,version,scope:1,isActive:true,getResourceURI:()=>({spec:"jar:file:"+hash+"!/"})};
  metadata.set(hash,obj);installed.push(obj);return obj;
}
// Minimal DOM for panel state and event tests, no browser or network.
async function checkPanel(expectedAction) {
  class Element {
    constructor(tag){ this.localName=tag; this.children=[]; this.events={}; }
    appendChild(n){ this.children.push(n); }
    remove(){ this.removed=true; }
    setAttribute(k,v){ this[k]=v; }
    attachShadow(){ return this.shadow=new Element("shadow"); }
    addEventListener(k,fn){ this.events[k]=fn; }
    replaceChildren(){ this.children=[]; }
    focus(){}
    all(){ return [this,...this.children.flatMap(x=>x.all())]; }
  }
  const doc={documentElement:new Element("html"),createElementNS:(ns,tag)=>new Element(tag)};
  const w={document:doc};
  await b.openBridge(w);b.openBridge(w);
  assert.equal(doc.documentElement.children.length,1);
  const host=doc.documentElement.children[0], list=()=>host.shadow.all();
  assert(list().some(x=>x.textContent===expectedAction));
  const input=list().find(x=>x.localName==="input");
  input.value="no-such-pkg-987654";input.events.input();
  assert(list().some(x=>x.textContent==="没有匹配的插件"));
  input.value="Nutstore";input.events.input();
  assert(list().some(x=>x.textContent==="Nutstore"));
  await list().find(x=>x.className==="x").events.click();
  assert(host.removed);
}
async function main() {
  if(process.argv.includes("--local")) {
    const entries=JSON.parse(fs.readFileSync(0,"utf8").replace(/^\uFEFF/,""));
    for(const {id,name,version,file} of entries) {
      const data=fs.readFileSync(file);
      if(id===b.official.id) assert.equal(await b.sha(data),b.official.hash);
      await addon(id,name,version,data);
    }
    assert.equal((await b.scan()).length,entries.length);
    console.log("Real XPI inventory & Nutstore pin checked:",entries.length);
  } else {
    await addon(b.official.id,"Nutstore","2.1.2",Buffer.from("mock nutstore"));
    await addon("jasminum@linxzh.com","Jasminum","1",Buffer.from("mock jasmine"));
  }
  const n=installed.length;
  assert(n>=2);
  installed.push({id:b.SELF,scope:1},{id:"system@example.com",isSystem:true,scope:1});
  assert.equal((await b.scan()).length,n);
  const diagnostic=await b.diagnose();
  if(process.argv.includes("--local")) assert.match(diagnostic,/未发现安装包读取异常/);
  assert.equal(collections.length,0);
  const good="extensions.jasminum.autoSplitName",bad="extensions.jasminum.llmApiKey";
  prefs.set("sync.storage.protocol","webdav");prefs.set("sync.storage.enabled",true);
  prefs.set(b.MODE,"on-demand");prefs.set(good,true);prefs.set(bad,"excluded");
  assert.match(await b.nutstore(),/已有/);assert.equal(net,false);
  await b.setup(true,{});
  const source=await b.readState();
  assert.equal(source.rev,1);assert.equal(prefs.get(b.MODE),"on-sync");assert.equal(cloud.size,n);
  await b.publish(source);assert.equal(cloud.size,n);assert.equal((await b.readState()).rev,1);
  const note=collections[0].items.find(i=>i.isNote()),text=note.t;
  const {data}=await b.verify(text,source.pub,"42");
  assert.equal(data.prefs[good],true);assert(!JSON.stringify(data).includes("excluded"));
  assert(!text.includes(source.secret));assert.equal(data.packages.length,n);
  await assert.rejects(b.verify(text.replace("ZB1.","ZB1.X"),source.pub,"42"));
  await assert.rejects(b.verify(text,(await b.identity()).pub,"42"));
  await assert.rejects(b.verify(text,source.pub,"43"));
  await assert.rejects(b.verify(await b.seal({...data,prefs:{[bad]:"key"}},source),source.pub,"42"));
  const tamper=text.replace(/\.([a-zA-Z0-9+/=]+)<\/p>$/,(_,s)=>"."+(s[0]==="A"?"B":"A")+s.slice(1)+"</p>");
  await assert.rejects(b.verify(tamper,source.pub,"42"));
  const p=data.packages[0];
  assert.equal(b.intervalMinutes(),5);
  prefs.set("bridge.interval","15"); assert.equal(b.intervalMinutes(),15);
  prefs.set("bridge.interval","0"); assert.equal(b.intervalMinutes(),5);
  Zotero.version="11.0";
  const nut=b.official;
  assert.equal(b.plan([nut],[]).todo.length,0);
  assert.equal(b.plan([{...nut,version:"3.0"}],[]).todo.length,1);
  Zotero.version="10.0.6";
  assert.equal(b.plan([nut],[]).todo.length,1);
  prefs.set("bridge.includeNutstore",false);
  assert.equal(b.plan([nut],[]).todo.length,0);
  prefs.delete("bridge.includeNutstore");
  b.updateSelection(p.id,false);
  assert(b.exclusions().has(p.id));
  assert.equal(b.plan([p],[]).todo.length,0);
  assert.throws(()=>b.updateSelection(b.SELF,false));
  b.updateSelection(p.id,true);
  assert.equal(b.plan([p],[]).todo.length,1);
  for(const a of [{...p,isActive:true},{...p,version:"99.0",isActive:true},{...p,version:"0",isActive:false}])
    assert.equal(b.plan([p],[a]).todo.length,0);
  await assert.rejects(b.installBytes(p,Buffer.from("tampered")));
  badMetadata=true;
  await assert.rejects(b.installBytes(p,cloud.get(p.key)));badMetadata=false;
  installed=[];Zotero.Profile.dir="Win";prefs.delete(good);prefs.delete(bad);
  await assert.rejects(b.setup(false,{}));assert.equal(installed.length,0);
  code=await b.fingerprint(source.pub);
  failDownload=true;await b.setup(false,{});
  assert((await b.readState()).retry);assert.equal(installed.length,0);
  failDownload=false;await b.receive(await b.readState(),false);
  assert(!(await b.readState()).retry);assert.equal(installed.length,n);
  assert.equal(prefs.get(good),true);assert(!prefs.has(bad));assert.equal(prefs.get(b.MODE),"on-demand");
  const target=await b.readState();assert(!target.secret);
  await assert.rejects(b.receive({...target,rev:2},true));
  Zotero.Profile.dir="Mac";prefs.set(good,false);
  await addon("new@plugin.test","new","1.0",Buffer.from("mock new package"));
  await b.publish(source);assert.equal(cloud.size,n+1);
  Zotero.Profile.dir="Win";installed.pop();prefs.set(good,true);
  await b.receive(target,false);assert.equal(installed.length,n+1);
  assert.equal(prefs.get(good),false);assert.equal((await b.readState()).rev,2);
  const verified=await b.inspectPlan(await b.readState(),installed);
  assert.equal(verified.rev,2);assert.equal(verified.rows.length,n+1);
  prefs.set("bridge.syncPreferences",false);
  prefs.set(good,true);
  await b.receive(await b.readState(),true);
  assert.equal(prefs.get(good),true);
  prefs.set("bridge.syncPreferences",true);
  await b.receive(await b.readState(),false);
  assert.equal(prefs.get(good),false);
  const before=installed.pop();
  b.updateSelection(before.id,false);
  await b.receive(await b.readState(),true);
  assert.equal(installed.length,n);
  b.updateSelection(before.id,true);
  await b.receive(await b.readState(),false);
  assert.equal(installed.length,n+1);
  Zotero.getMainWindows=()=>[];
  await b.startup();
  await checkPanel("解除配对");
  await b.run("pause");assert.equal((await b.readState()).paused,true);
  await b.run("pause");assert.equal((await b.readState()).paused,false);
  approval=false;
  await b.run("forget");assert.equal((await b.readState()).role,"get");
  approval=true;
  await b.run("forget");assert.equal((await b.readState()).role,"off");
  await checkPanel("设为发布端");
  assert.equal(prefs.get(b.MODE),"on-sync");
  b.shutdown();
  assert.equal(net,false);
  console.log("PASS: pairing, signature, hash, ID, account, replay, retry, device modes, incremental sync, Nutstore compatibility, selection, preferences, signed preview and panel");
}
main().catch(e=>{console.error(e);process.exitCode=1});

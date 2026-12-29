/* node test.cjs | node test.cjs --local (reads extension packages only) */
const assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const {webcrypto:crypto, randomUUID}=require("node:crypto");
const root=__dirname;
let installed=[], approval=true, code="", net=false, failDownload=false, badMetadata=false;
let webdavCheckError=null, savedWebDAVPass="", mockOS="WINNT";
const files=new Map(), cloud=new Map(), collections=[], prefs=new Map(), metadata=new Map();
const libraryItems=[], groupItems=[];
let nextItemId=100;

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
  stat:async p=>{
    if(!files.has(p)) throw Object.assign(new Error("ENOENT"),{name:"NotFoundError"});
    return {type:"regular",size:files.get(p).length,lastModified:1};
  },
  read:async p=>files.get(p),write:async(p,v)=>files.set(p,v),
  exists:async p=>files.has(p),readUTF8:async p=>files.get(p),writeUTF8:async(p,v)=>files.set(p,v)
};
const Services={
  appinfo:{OS:"WINNT"},
  io:{newURI:s=>({QueryInterface:()=>({file:{path:s.slice(5)}})})}, uuid:{generateUUID:()=>"{"+randomUUID()+"}"},
  vc:{compare:(a,b)=>a.localeCompare(b,"en",{numeric:true})},
  prefs:{prefHasUserValue:k=>prefs.has(k)},prompt:{confirm:()=>approval,prompt:(w,t,m,v)=>{v.value=code;return true},alert(){}}
};
function makeMockAttachment({key,title,rawPath,contentType="application/pdf",linkMode=2,syncState=0,fileData=null,colIds=[]}) {
  const id=++nextItemId;
  const diskPath=fileData ? ("disk/"+key+".pdf") : null;
  if (fileData) files.set(diskPath, fileData);
  const item={
    id, key, parentItemID:1, deleted:false,
    attachmentPath:rawPath, attachmentContentType:contentType, attachmentSyncState:syncState,
    _linkMode:linkMode, _title:title, _cols:colIds, _diskPath:diskPath,
    isAttachment:()=>true,
    isNote:()=>false,
    isStoredFileAttachment:()=>item._linkMode===0 || item._linkMode===1,
    isLinkedFileAttachment:()=>item._linkMode===2,
    getCollections:()=>item._cols,
    getField:f=>f==="title"?item._title:"",
    getFilePathAsync:async()=>item._diskPath && files.has(item._diskPath) ? item._diskPath : false,
    eraseTx:async()=>{ item.deleted=true; }
  };
  return item;
}
const Zotero={
  version:"10.0.6",
  debug(){},
  getMainWindow:()=>null,Users:{getCurrentUserID:()=>42},
  Libraries:{userLibraryID:1, getAll:()=>[{libraryID:1,libraryType:"user"},{libraryID:2,libraryType:"group"}]},
  Prefs:{
    get:(k,global)=>prefs.get(global?k:k),
    set:(k,v,global)=>prefs.set(global?k:k,v)
  },
  Profile:{dir:"Mac"},
  Sync:{
    Runner:{
      syncInProgress:false,
      downloadFile:async i=>{if(!failDownload) files.set(i.key,cloud.get(i.key))},
      sync:async()=>{}
    },
    Storage:{
      Local:{
        getFilesToUpload:async()=>libraryItems.filter(x=>!x.deleted && x.isStoredFileAttachment() && x.attachmentSyncState!==2),
        getFilesToDownload:async()=>[]
      },
      Mode:{
        WebDAV:function(){
          this.setPassword=async p=>{ savedWebDAVPass=p; };
          this.checkServer=async()=>{
            if(webdavCheckError) throw webdavCheckError;
            return true;
          };
        }
      }
    }
  },
  Collections:{getByLibrary:()=>collections},
  Collection:class {
    items=[];
    saveTx(){this.id=1;collections.push(this)}
    getChildItems(){return this.items.filter(x=>!x.deleted)}
  },
  Items:{
    getAll:async(libID)=>libID===1 ? libraryItems.filter(x=>!x.deleted) : groupItems.filter(x=>!x.deleted),
    getAsync:async(id)=>libraryItems.find(x=>x.id===id && !x.deleted)
  },
  Item:class {isNote(){return true} isAttachment(){return false} getNoteTitle(){return this.t}
    setNote(t){this.t=t} getNote(){return this.t} setCollections(){} loadDataType(){}
    saveTx(){if(!collections[0].items.includes(this))collections[0].items.push(this)}},
  File:{pathToFile:p=>p},
  Attachments:{
    importFromFile:async({file,title})=>{
      const key=String(cloud.size+1).padStart(8,"A");
      const item={
        key, deleted:false,
        isAttachment:()=>true, isStoredFileAttachment:()=>true, isLinkedFileAttachment:()=>false, isNote:()=>false,
        getField:()=>title, getFilePathAsync:async()=>files.has(key)?key:false,
        eraseTx:async()=>{ item.deleted=true; }
      };
      cloud.set(key,files.get(file));collections[0].items.push(item);return item;
    },
    convertLinkedFileToStoredFile:async(item,opts={})=>{
      assert.equal(opts.move,false,"Must preserve original disk file (move: false)");
      const orig=await item.getFilePathAsync();
      assert(orig && files.has(orig));
      const newKey="S"+String(item.id).padStart(7,"0");
      const copyPath="storage/"+newKey+".pdf";
      files.set(copyPath, Buffer.from(files.get(orig)));
      const stored=makeMockAttachment({
        key:newKey, title:item._title, rawPath:"storage:"+path.basename(item.attachmentPath),
        contentType:item.attachmentContentType, linkMode:0, syncState:0
      });
      stored._diskPath=copyPath;
      item.deleted=true;
      libraryItems.push(stored);
      // Original file on disk must still exist!
      assert(files.has(orig),"Original linked file must NOT be deleted");
      return stored;
    }
  }
};
const b=vm.runInNewContext(
  fs.readFileSync(path.join(root,"src/bootstrap.js"),"utf8")+
  "\n"+fs.readFileSync(path.join(root,"src/settings.js"),"utf8")+
  "\n"+fs.readFileSync(path.join(root,"src/qrcode.js"),"utf8")+
  "\n"+fs.readFileSync(path.join(root,"src/library.js"),"utf8")+
  "\n"+fs.readFileSync(path.join(root,"src/hostshare.js"),"utf8")+
  "\n"+fs.readFileSync(path.join(root,"src/panel.js"),"utf8")+
  "\n;({identity,fingerprint,verify,seal,setup,publish,receive,readState,sha,scan,plan,run,nutstore,installBytes,official,MODE,SELF,startup,shutdown,diagnose,openBridge,intervalMinutes,updateSelection,inspectPlan,exclusions,classifyAttachment,auditLibrary,convertLinkedToStored,verifyWebDAVConnection,fixAttangerWorkMode,pruneOldPackages,formatSize,encodeHostConnectToken,decodeHostConnectToken,applyHostConnectToken,buildLaunchAgentPlist,generateQRMatrix,buildQRCodeSVGString,normalizeMatchStem,exportSanitizedHealthReport})",
  {ChromeUtils:{importESModule:()=>({AddonManager:AM})},Zotero,Services,PathUtils:{join:path.join,parent:path.dirname,filename:path.basename,tempDir:"tmp"},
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
    constructor(tag){ this.localName=tag; this.children=[]; this.events={}; this.style={}; }
    appendChild(n){ this.children.push(n); }
    remove(){ this.removed=true; }
    setAttribute(k,v){ this[k]=v; }
    removeAttribute(k){ delete this[k]; }
    hasAttribute(k){ return k in this; }
    attachShadow(){ return this.shadow=new Element("shadow"); }
    addEventListener(k,fn){ this.events[k]=fn; }
    replaceChildren(){ this.children=[]; }
    querySelector(sel){
      if(sel==="#zb-live-prog") return this.all().find(x=>x.id==="zb-live-prog");
      return null;
    }
    querySelectorAll(sel){
      if(sel==="button:not(.x)") return this.all().filter(x=>x.localName==="button" && x.className!=="x");
      if(sel==="button") return this.all().filter(x=>x.localName==="button");
      return [];
    }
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
  // Switch to new "文献与翻译" tab
  const libBtn=list().find(x=>x["data-action"]==="library");
  assert(libBtn,"Missing library tab button");
  await libBtn.events.click();
  assert(list().some(x=>String(x.textContent||"").includes("AI4Paper 双语")));
  // Switch to new "全端指引" tab
  const devBtn=list().find(x=>x["data-action"]==="devices");
  assert(devBtn,"Missing devices tab button");
  await devBtn.events.click();
  assert(list().some(x=>String(x.textContent||"").includes("iPad / iPhone")));
  await list().find(x=>x.className==="x").events.click();
  assert(host.removed);
}
async function testLibraryAndAI4Paper() {
  // 1. Classify AI4Paper dual, mono, original PDF, and non-PDF
  assert.equal(b.classifyAttachment("AI4Paper 双语全文 - Zhang 2024","attachments:a.pdf","application/pdf").kind,"ai4paper-dual");
  assert.equal(b.classifyAttachment("AI4Paper 中文全文 - Zhang 2024","attachments:b.pdf","application/pdf").kind,"ai4paper-mono");
  assert.equal(b.classifyAttachment("Paper - AI4Paper 英文全文","attachments:c.pdf","application/pdf").kind,"ai4paper-mono");
  assert.equal(b.classifyAttachment("Some Title","storage:ai4paper-0f8d5fc5b8b53496-paper.pdf","application/pdf").kind,"ai4paper-mono");
  assert.equal(b.classifyAttachment("Full Text PDF","attachments:paper.pdf","application/pdf").kind,"pdf");
  assert.equal(b.classifyAttachment("Snapshot","storage:page.html","text/html").isPDF,false);

  // 2. Populate realistic Mac library (Attanger linked mode + AI4Paper dual & mono + original + missing + stored + group)
  prefs.set("extensions.zotero.zoteroattanger.workMode","linked");
  prefs.set("sync.storage.protocol","webdav");
  prefs.set("sync.storage.enabled",true);
  prefs.set("sync.storage.scheme","https");
  prefs.set("sync.storage.url","dav.jianguoyun.com/dav/");
  libraryItems.length=0; groupItems.length=0;
  libraryItems.push(
    makeMockAttachment({key:"L1000001",title:"AI4Paper 双语全文 - PEM Electrolyzer",rawPath:"attachments:p1_dual.pdf",linkMode:2,fileData:Buffer.alloc(3*1048576)}),
    makeMockAttachment({key:"L1000002",title:"AI4Paper 中文全文 - PEM Electrolyzer",rawPath:"attachments:p1_zh.pdf",linkMode:2,fileData:Buffer.alloc(2*1048576)}),
    makeMockAttachment({key:"L1000003",title:"PEM Electrolyzer Original.pdf",rawPath:"attachments:p1.pdf",linkMode:2,fileData:Buffer.alloc(4*1048576)}),
    makeMockAttachment({key:"L1000004",title:"Missing Linked Paper.pdf",rawPath:"attachments:gone.pdf",linkMode:2,fileData:null}),
    makeMockAttachment({key:"S1000005",title:"Already Synced.pdf",rawPath:"storage:ok.pdf",linkMode:0,syncState:2,fileData:Buffer.alloc(1*1048576)})
  );
  groupItems.push(
    makeMockAttachment({key:"G1000001",title:"Group Paper.pdf",rawPath:"storage:g.pdf",linkMode:0,syncState:0,fileData:Buffer.alloc(1024)})
  );

  const a1=await b.auditLibrary();
  assert.equal(a1.stats.totalPDFs,5);
  assert.equal(a1.stats.storedPDFs,1);
  assert.equal(a1.stats.storedSynced,1);
  assert.equal(a1.stats.linkedPDFs,4);
  assert.equal(a1.stats.linkedReady,3);
  assert.equal(a1.stats.linkedMissing,1);
  assert.equal(a1.stats.ai4pTotal,2);
  assert.equal(a1.stats.ai4pDualTotal,1);
  assert.equal(a1.stats.ai4pMonoTotal,1);
  assert.equal(a1.stats.ai4pLinkedReady,2);
  assert.equal(a1.stats.groupPDFs,1);
  assert.equal(a1.stats.conflicts.length,1);
  assert.equal(a1.stats.conflicts[0].id,"attanger");
  assert.equal(a1.stats.syncablePct,20);
  assert.equal(a1.stats.ai4pSyncablePct,0);

  // 3. Fix Attanger conflict
  assert.match(b.fixAttangerWorkMode(),/存储附件/);
  assert.equal(prefs.get("extensions.zotero.zoteroattanger.workMode"),"stored");
  assert.equal((await b.auditLibrary()).stats.conflicts.length,0);

  // 4. Convert AI4Paper translations only (preserves originals on disk, leaves original PDF linked)
  const progEvents=[];
  const rAi4p=await b.convertLinkedToStored("ai4paper",p=>progEvents.push(p));
  assert.equal(rAi4p.converted,2);
  assert.equal(rAi4p.failed,0);
  assert(progEvents.length>=2);
  const a2=await b.auditLibrary();
  assert.equal(a2.stats.ai4pSyncablePct,100);
  assert.equal(a2.stats.linkedReady,1); // Only the original PDF remains linked

  // 5. Convert remaining linked PDFs
  const rAll=await b.convertLinkedToStored("all");
  assert.equal(rAll.converted,1);
  const a3=await b.auditLibrary();
  assert.equal(a3.stats.linkedReady,0);
  assert.equal(a3.stats.storedPDFs,4); // 1 original stored + 3 newly converted

  // 6. Test batch quota limiting
  libraryItems.push(
    makeMockAttachment({key:"L2000001",title:"Big 1.pdf",rawPath:"attachments:big1.pdf",linkMode:2,fileData:Buffer.alloc(150*1024*1024)}),
    makeMockAttachment({key:"L2000002",title:"Big 2.pdf",rawPath:"attachments:big2.pdf",linkMode:2,fileData:Buffer.alloc(150*1024*1024)})
  );
  prefs.set("bridge.batchLimitMB","200");
  const rBatch=await b.convertLinkedToStored("batch");
  assert.equal(rBatch.converted,1);
  assert.equal(rBatch.remaining,1);
  prefs.set("bridge.batchLimitMB","400");

  // 7. WebDAV deep diagnostics
  webdavCheckError=null;
  const okDav=await b.verifyWebDAVConnection();
  assert.equal(okDav.ok,true);
  assert.match(okDav.message,/验证通过/);
  webdavCheckError=Object.assign(new Error("HTTP 401"),{status:401});
  assert.match((await b.verifyWebDAVConnection()).message,/应用密码/);
  webdavCheckError=Object.assign(new Error("HTTP 429"),{status:429});
  assert.match((await b.verifyWebDAVConnection()).message,/限流/);
  webdavCheckError=Object.assign(new Error("HTTP 507"),{status:507});
  assert.match((await b.verifyWebDAVConnection()).message,/空间或月流量/);
  webdavCheckError=null;

  // 8. One-click host share token & Windows quick-connect + LaunchAgent plist
  const plist=b.buildLaunchAgentPlist("/Users/mac/Zotero-Bridge-WebDAV/webdav_host.py","/Users/mac/Zotero-Bridge-WebDAV","/Users/mac/Zotero/storage","/Users/mac/Zotero-Bridge-WebDAV/.webdav_pass");
  assert(plist.includes("--zotero-storage") && plist.includes("--password-file") && plist.includes("com.pengyulaider.zotero-bridge-webdav"));
  const httpsTok=b.encodeHostConnectToken({v:1,user:"zotero",pass:"p@ss123",httpsHost:"mac.ts.net",httpHost:"100.1.2.3:8765"});
  assert(httpsTok.startsWith("ZBHOST1."));
  assert.equal(b.decodeHostConnectToken(httpsTok).httpsHost,"mac.ts.net");
  assert.throws(()=>b.decodeHostConnectToken("BAD_TOKEN"));
  const connRes=await b.applyHostConnectToken(httpsTok);
  assert.match(connRes,/https:\/\/mac\.ts\.net/);
  assert.equal(prefs.get("sync.storage.scheme"),"https");
  assert.equal(prefs.get("sync.storage.url"),"mac.ts.net");
  assert.equal(savedWebDAVPass,"p@ss123");
  assert.equal(prefs.get(b.MODE),"on-demand");

  const httpTok=b.encodeHostConnectToken({v:1,user:"zotero",pass:"p@ss456",httpsHost:"",httpHost:"100.1.2.3:8765"});
  await b.applyHostConnectToken(httpTok);
  assert.equal(prefs.get("sync.storage.scheme"),"http");
  assert.equal(prefs.get("sync.storage.url"),"100.1.2.3:8765");
  assert.equal(savedWebDAVPass,"p@ss456");

  // 9. Offline SVG QR code & stem normalization & sanitized health report
  const mat=b.generateQRMatrix("https://macbook-pro.tail73bf11.ts.net");
  assert(mat && mat.length>=25,"QR matrix generation failed");
  const svg=b.buildQRCodeSVGString("https://macbook-pro.tail73bf11.ts.net",120);
  assert(svg.startsWith("<svg") && svg.includes("<path d=\"M"),"QR SVG output invalid");
  assert.equal(b.normalizeMatchStem("AI4Paper 双语全文 - Tang 等 - 2025 - Framework.pdf"),"tang等2025framework");
  const rep=await b.exportSanitizedHealthReport();
  assert(rep.includes("同步健康报告") && !rep.includes("p@ss456"));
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
    await addon("ai4paper-v2@cpc.dev","AI4Paper","11.0.66",Buffer.from("mock ai4paper"));
  }
  const n=installed.length;
  assert(n>=2);
  installed.push({id:b.SELF,scope:1},{id:"system@example.com",isSystem:true,scope:1});
  assert.equal((await b.scan()).length,n);
  const diagnostic=await b.diagnose();
  if(process.argv.includes("--local")) assert.match(diagnostic,/未发现安装包读取异常/);
  assert.equal(collections.length,0);
  const good="extensions.jasminum.autoSplitName",bad="extensions.jasminum.llmApiKey";
  const ai4pGood="extensions.zotero.ai4paper.pdfTranslateOutputMode",ai4pBad="extensions.zotero.ai4paper.embedApiKey";
  prefs.set("sync.storage.protocol","webdav");prefs.set("sync.storage.enabled",true);
  prefs.set(b.MODE,"on-demand");prefs.set(good,true);prefs.set(bad,"excluded");
  prefs.set(ai4pGood,"dual");prefs.set(ai4pBad,"secret-key");
  assert.match(await b.nutstore(),/已有/);assert.equal(net,false);
  await b.setup(true,{});
  const source=await b.readState();
  assert.equal(source.rev,1);assert.equal(prefs.get(b.MODE),"on-sync");assert.equal(cloud.size,n);
  await b.publish(source);assert.equal(cloud.size,n);assert.equal((await b.readState()).rev,1);
  const note=collections[0].items.find(i=>i.isNote()),text=note.t;
  const {data}=await b.verify(text,source.pub,"42");
  assert.equal(data.prefs[good],true);
  if (!process.argv.includes("--local")) assert.equal(data.prefs[ai4pGood],"dual");
  assert(!JSON.stringify(data).includes("excluded"));
  assert(!JSON.stringify(data).includes("secret-key"));
  assert(!text.includes(source.secret));assert.equal(data.packages.length,n);
  await assert.rejects(b.verify(text.replace("ZB1.","ZB1.X"),source.pub,"42"));
  await assert.rejects(b.verify(text,(await b.identity()).pub,"42"));
  await assert.rejects(b.verify(text,source.pub,"43"));
  await assert.rejects(b.verify(await b.seal({...data,prefs:{[bad]:"key"}},source),source.pub,"42"));
  const tamper=text.replace(/\.([a-zA-Z0-9+/=]+)<\/p>$/,(_,s)=>"."+(s[0]==="A"?"B":"A")+s.slice(1)+"</p>");
  await assert.rejects(b.verify(tamper,source.pub,"42"));

  // Test pruning of old .zbpack when an addon upgrades
  if (!process.argv.includes("--local")) {
    const oldJas=installed.find(x=>x.id==="jasminum@linxzh.com");
    oldJas.version="2.0";
    const newBuf=Buffer.from("mock jasmine v2");
    const newHash=await b.sha(newBuf);
    files.set(newHash,newBuf);
    oldJas.getResourceURI=()=>({spec:"jar:file:"+newHash+"!/"});
    metadata.set(newHash,oldJas);
    const upMsg=await b.publish(await b.readState());
    assert.match(upMsg,/已清理 1 个旧版插件包/);
    assert.equal(collections[0].getChildItems().filter(x=>x.isAttachment()).length,n);
  }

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
  installed=[];Zotero.Profile.dir="Win";prefs.delete(good);prefs.delete(bad);prefs.delete(ai4pGood);prefs.delete(ai4pBad);
  await assert.rejects(b.setup(false,{}));assert.equal(installed.length,0);
  code=await b.fingerprint(source.pub);
  failDownload=true;await b.setup(false,{});
  assert((await b.readState()).retry);assert.equal(installed.length,0);
  failDownload=false;await b.receive(await b.readState(),false);
  assert(!(await b.readState()).retry);assert.equal(installed.length,n);
  assert.equal(prefs.get(good),true);assert(!prefs.has(bad));assert(!prefs.has(ai4pBad));assert.equal(prefs.get(b.MODE),"on-demand");
  const target=await b.readState();assert(!target.secret);
  await assert.rejects(b.receive({...target,rev:99},true));
  Zotero.Profile.dir="Mac";prefs.set(good,false);
  await addon("new@plugin.test","new","1.0",Buffer.from("mock new package"));
  await b.publish(await b.readState());
  Zotero.Profile.dir="Win";installed.pop();prefs.set(good,true);
  await b.receive(target,false);assert.equal(installed.length,n+1);
  assert.equal(prefs.get(good),false);
  const verified=await b.inspectPlan(await b.readState(),installed);
  assert.equal(verified.rows.length,n+1);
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

  await testLibraryAndAI4Paper();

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
  console.log("PASS: v1.0.0 full suite (plugin sync, AI4Paper & APFS library sync, QR code, host share, quick-connect, backup, health report and UI)");
}
main().catch(e=>{console.error(e);process.exitCode=1});

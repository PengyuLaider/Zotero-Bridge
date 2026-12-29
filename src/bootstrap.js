/* Zotero Bridge. No access to passwords, API keys or general pref exports. */
// Firefox 115 in Zotero 7 ships AddonManager as a JSM, 8+ uses an ES module.
function addonManager() {
  try { return ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs").AddonManager; }
  catch (err) {
    if (!ChromeUtils.import) throw err;
    return ChromeUtils.import("resource://gre/modules/AddonManager.jsm").AddonManager;
  }
}
const AM = addonManager();
const hostVersion = () => String(Zotero.version || Services.appinfo?.version || "");
const majorVersion = () => parseInt(hostVersion(),10);
let bridgeVersion = "1.0.0";
const SELF = "zotero-bridge@local.invalid";
const NUT = "register02@cn.nutstore.net";
const official = {
  id: NUT, version: "2.1.2", name: "Nutstore",
  url: "https://github.com/nutstore/zotero-plugin-nutstore/releases/download/v2.1.2/nutstore.xpi",
  hash: "e53269a7f93f329cb77a3f262eb37d73d2605f10ca3e71da8e9ec1387fc64abc"
};
const TITLE = "文库桥 · Zotero Bridge";
const FOLDER = "[文库桥] 桌面插件同步";
const MODE = "sync.storage.downloadMode.personal";
const MAX = 100 * 1024 * 1024;
const KEY = {name:"ECDSA", namedCurve:"P-256"};
const ALG = {name:"ECDSA", hash:"SHA-256"};
const enc = new TextEncoder();
const dec = new TextDecoder();
const join = (...parts) => PathUtils.join(...parts);
const statePath = () => join(Zotero.Profile.dir, "zotero-bridge-v1.json");
const bool = v => typeof v === "boolean";
const rules = new Map();
function allow(id, prefix, names, check = bool) {
  for (let n of names.split(" ")) rules.set(prefix + n, {id,check});
}
const trans = "zoteropdftranslate@euclpts.com";
const tp = "extensions.zotero.ZoteroPDFTranslate.";
allow(trans,tp,"enableAuto enableDict enablePopup enableComment showSidebarEngine hideUnconfiguredServices showSidebarSettings");
allow(trans,tp,"sourceLanguage targetLanguage",v=>typeof v==="string" && /^[a-zA-Z-]{0,20}$/.test(v));
allow(trans,tp,"fontSize",v=>typeof v==="string" && /^(?:[89]|[1-4]\d|50)$/.test(v));
allow("jasminum@linxzh.com","extensions.jasminum.","autoSplitName splitEnName enableBookmark");
allow("ai4paper-v2@cpc.dev","extensions.zotero.ai4paper.","enableRankingColumn eyeProtectionEnabled transAutoTranslate metadataTranslateTitles");
allow("ai4paper-v2@cpc.dev","extensions.zotero.ai4paper.","pdfTranslateDirection",v=>typeof v==="string" && /^(?:en2zh|zh2en|auto|[a-z]{2}2[a-z]{2})$/.test(v));
allow("ai4paper-v2@cpc.dev","extensions.zotero.ai4paper.","pdfTranslateOutputMode",v=>typeof v==="string" && /^(?:dual|mono|bilingual|zh|en)$/.test(v));
allow("ai4paper-v2@cpc.dev","extensions.zotero.ai4paper.","pdfDialogMode",v=>typeof v==="string" && /^(?:import|link|save|ask)$/.test(v));
allow("zoterostyle@polygon.org","extensions.zotero.zoterostyle.","function.canvas.enable function.marginAnnotation.enable function.verticalTabManager.enable tabManager.selectCloseUI function.dateAddedColumn.enable function.dateModifiedColumn.enable");
allow("zoterotag@euclpts.com","extensions.actionsTags.","showPopup rulesSortColumnAscending");
allow("better-bibtex@iris-advies.com","extensions.zotero.translators.better-bibtex.","asciiBibTeX asciiBibLaTeX citekeyFold");
allow("zoteroattanger@polygon.org","extensions.zotero.zoteroattanger.","autoRemoveEmptyFolder moveWithoutDeleting deleteSourceAfterImport");
allow("zoteroattanger@polygon.org","extensions.zotero.zoteroattanger.","workMode",v=>v==="stored"||v==="linked");
allow("zoteroreference@polygon.org","extensions.zotero.zoteroreference.","enable showInReader");
allow("zoterogpt@muisedestiny.github.io","extensions.zotero.zoterogpt.","autoShow");
allow("zotero-linter@northword.cn","extensions.zotero.linter.","autoCheck titleCase");
const validID = id => typeof id === "string" && id !== SELF && /^(?:[\w.+-]+@[\w.-]+|\{[a-fA-F0-9-]{36}\})$/.test(id);
const safe = s => String(s).replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g," ").slice(0,100);
function check(ok,msg) { if (!ok) throw new Error(msg); }
function base(bytes) {
  let s = "";
  for (let i=0;i<bytes.length;i+=4096) s+=String.fromCharCode(...bytes.subarray(i,i+4096));
  return btoa(s);
}
function bytes(s) { return Uint8Array.from(atob(s), c=>c.charCodeAt(0)); }
async function sha(data) {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",data)), b=>b.toString(16).padStart(2,"0")).join("");
}
async function fingerprint(pub) {
  return (await sha(bytes(pub))).slice(0,16).toUpperCase().match(/.{4}/g).join("-");
}
async function identity() {
  const pair = await crypto.subtle.generateKey(KEY,true,["sign","verify"]);
  return {
    pub: base(new Uint8Array(await crypto.subtle.exportKey("raw",pair.publicKey))),
    secret: base(new Uint8Array(await crypto.subtle.exportKey("pkcs8",pair.privateKey)))
  };
}
async function seal(data,state) {
  const raw = enc.encode(JSON.stringify(data));
  const key = await crypto.subtle.importKey("pkcs8",bytes(state.secret),KEY,false,["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign(ALG,key,raw));
  return "<p>文库桥 · 插件清单（自动管理，请勿编辑）</p><p>ZB1."+state.pub+"."+base(raw)+"."+base(sig)+"</p>";
}
async function verify(text,pinned,account) {
  check(text.length<250000,"清单过长");
  const m = text.match(/>ZB1\.([a-zA-Z0-9+/=]+)\.([a-zA-Z0-9+/=]+)\.([a-zA-Z0-9+/=]+)</);
  check(m && (!pinned || m[1]===pinned),"发布设备不匹配，已停止。请在 Mac 核对配对码。");
  const pub=m[1], raw=bytes(m[2]);
  const key=await crypto.subtle.importKey("raw",bytes(pub),KEY,false,["verify"]);
  check(await crypto.subtle.verify(ALG,key,bytes(m[3]),raw),"清单签名无效");
  const data=JSON.parse(dec.decode(raw));
  check(data.schema===1 && data.account===account && Number.isSafeInteger(data.rev) && data.rev>0,"清单版本或账号不符");
  check(Array.isArray(data.packages) && data.packages.length<=150,"清单插件数量异常");
  const ids=new Set();
  for (const p of data.packages) {
    check(validID(p.id) && !ids.has(p.id) && typeof p.version==="string" && p.version.length<100 &&
      /^[a-f0-9]{64}$/.test(p.hash) && /^[A-Z0-9]{8}$/.test(p.key),"插件记录无效");
    ids.add(p.id);
  }
  for (const [k,v] of Object.entries(data.prefs)) {
    const rule=rules.get(k);
    check(rule && ids.has(rule.id) && rule.check(v),"清单包含不支持的设置");
  }
  return {pub,data};
}
function selectedPrefs(packages) {
  const ids=new Set(packages.map(x=>x.id)), result={};
  for (const [k,r] of rules) {
    if (!ids.has(r.id) || !Services.prefs.prefHasUserValue(k)) continue;
    const v = Zotero.Prefs.get(k,true);
    if (r.check(v)) result[k]=v;
  }
  return result;
}
async function scan() {
  const all=await AM.getAddonsByTypes(["extension"]);
  return all.filter(a=>validID(a.id) && !a.isSystem && !a.isBuiltin && a.scope===AM.SCOPE_PROFILE)
    .sort((a,b)=>a.id.localeCompare(b.id));
}
function plan(packages,installed) {
  const todo=[], skip=[];
  for (const p of packages) {
    const a=installed.find(x=>x.id===p.id);
    const reason=decision(p,a);
    if (reason==="待安装" || reason==="待更新") todo.push(p);
    else skip.push(p.name+"（"+reason+"）");
  }
  return {todo,skip};
}
async function readPackage(path) {
  const st=await IOUtils.stat(path);
  check(st.type==="regular" && st.size>0 && st.size<=MAX,"安装包缺失或超过 100 MiB");
  return IOUtils.read(path,{maxBytes:MAX+1});
}
async function temporary(data,ext,fn) {
  const dir=join(PathUtils.tempDir,"zb-"+Services.uuid.generateUUID().toString().slice(1,-1));
  await IOUtils.makeDirectory(dir,{ignoreExisting:false,permissions:0o700});
  const path=join(dir,"package."+ext);
  try {
    await IOUtils.write(path,data,{mode:"create"});
    return await fn(path);
  } finally {
    await IOUtils.remove(path,{ignoreAbsent:true}).catch(()=>{});
    await IOUtils.remove(dir,{ignoreAbsent:true}).catch(()=>{});
  }
}
async function installBytes(p,data) {
  check(data.length<=MAX && await sha(data)===p.hash,"安装包 SHA-256 不匹配");
  return temporary(data,"xpi",async path=>{
    const job=await AM.getInstallForFile(Zotero.File.pathToFile(path));
    const a=job?.addon;
    if (!a || job.error || job.state!==AM.STATE_DOWNLOADED || a.type!=="extension" ||
        a.id!==p.id || a.version!==p.version || a.appDisabled || a.isCompatible===false) {
      try { job?.cancel(); } catch {}
      throw new Error("插件不兼容、ID 或版本不符");
    }
    const old=await AM.getAddonByID(p.id);
    if (old && (!old.isActive || old.scope!==AM.SCOPE_PROFILE || Services.vc.compare(old.version,p.version)>=0)) {
      job.cancel(); return;
    }
    await job.install();
    check((await AM.getAddonByID(p.id))?.version===p.version,"安装未完成，请检查 Zotero 插件管理器");
  });
}

const library = () => Zotero.Libraries.userLibraryID;
function accountID() {
  const account=Zotero.Users.getCurrentUserID();
  check(account,"请先登录 Zotero 并完成一次同步。");
  return String(account);
}
function ready(state) {
  check(accountID()===state.account,"账号有变，请暂停并重新配对");
  check(Zotero.Prefs.get("sync.storage.enabled") && Zotero.Prefs.get("sync.storage.protocol")==="webdav",
    "请先在 Zotero 设置中启用个人文库 WebDAV 并验证坚果云。");
  check(!Zotero.Sync.Runner.syncInProgress,"Zotero 正在同步，稍后会重试");
}
async function folder(create) {
  const list=Zotero.Collections.getByLibrary(library()).filter(c=>c.name===FOLDER);
  check(list.length<=1,"发现重名分类，已暂停本次操作");
  let c=list[0];
  if (!c && create) {
    c=new Zotero.Collection();
    c.libraryID=library();
    c.name=FOLDER;
    await c.saveTx();
  }
  check(c,"还没有收到文库桥分类，请先在 Mac 上发布并等待两端 Zotero 同步。");
  return c;
}
async function snapshot(c) {
  const notes=c.getChildItems().filter(i=>i.isNote() && i.getNoteTitle().includes("文库桥"));
  check(notes.length<=1,"发现清单冲突，请先核对分类中的笔记");
  const note=notes[0];
  if (!note) return {};
  await note.loadDataType("note");
  return {note,text:note.getNote()};
}
function packagePath(a) {
  const uri=a.getResourceURI("").spec;
  check(uri.startsWith("jar:file:") && uri.endsWith("!/"),"仅支持 XPI 安装包");
  const file=Services.io.newURI(uri.slice(4,-2)).QueryInterface(Components.interfaces.nsIFileURL).file;
  return file.path;
}
// Only reuse hashes previously computed for unchanged source files in this session.
const hashCache=new Map();
async function publish(state) {
  ready(state);
  const c=await folder(true);
  const {note,text}=await snapshot(c);
  const old=note ? (await verify(text,state.pub,state.account)).data : null;
  check(!state.rev || old?.rev===state.rev,"主机清单缺失或版本冲突，请先检查同步。");
  const children=c.getChildItems().filter(x=>x.isAttachment() && x.isStoredFileAttachment());
  const addons=await scan();
  const packages=[], ignored=[];
  for (const a of addons) {
    if (!a.isActive) {ignored.push(safe(a.name)+"（停用）");continue;}
    const name=safe(a.name);
    const reason=exclusion(a);
    if (reason) {ignored.push(name+"（"+reason+"）");continue;}
    if (!a.getResourceURI("").spec.startsWith("jar:file:")) {ignored.push(name+"（非 XPI）");continue;}
    const path=packagePath(a);
    const stat=await IOUtils.stat(path);
    const marker=JSON.stringify([path,a.version,stat.size,stat.lastModified]);
    let data,hash=hashCache.get(marker);
    if (!hash) {
      data=await readPackage(path);
      hash=await sha(data);
      hashCache.set(marker,hash);
    }
    const title="ZB · "+name+" "+safe(a.version)+" · "+hash;
    let item=children.find(x=>x.getField("title")===title);
    if (!item) {
      if (!data) data=await readPackage(path);
      check(await sha(data)===hash,"插件在扫描时发生变化，请重试");
      item=await temporary(data,"zbpack",file=>Zotero.Attachments.importFromFile({
        file,title,libraryID:library(),collections:[c.id],contentType:"application/octet-stream"
      }));
    }
    packages.push({id:a.id,name,version:a.version,hash,key:item.key});
  }
  check(packages.length<=150,"本版最多同步 150 个插件");
  const prefs=syncPreferences()?selectedPrefs(packages):{};
  const summary=packages.length+" 个插件，"+Object.keys(prefs).length+" 个自定义偏好。"+
    (ignored.length?"\n跳过 "+ignored.join("、"):"");
  if (old && JSON.stringify([packages,prefs])===JSON.stringify([old.packages,old.prefs])) {
    if (!state.rev) await saveState({...state,rev:old.rev});
    const pruned=await pruneOldPackages(c,packages.map(p=>p.key));
    return "清单无变化。"+summary+(pruned?"\n已清理 "+pruned+" 个旧版插件包。":"");
  }
  const rev=(old?.rev||0)+1;
  const html=await seal({schema:1,account:state.account,rev,packages,prefs},state);
  await verify(html,state.pub,state.account);
  const target=note || new Zotero.Item("note");
  if (!note) {
    target.libraryID=library();
    target.setCollections([c.id]);
  }
  check(!note || note.getNote()===text,"同步期间清单发生变化");
  target.setNote(html);
  await target.saveTx();
  await saveState({...state,rev});
  const pruned=await pruneOldPackages(c,packages.map(p=>p.key));
  return "已写入个人文库，等待 Zotero 完成上传。"+summary+(pruned?"\n已清理 "+pruned+" 个旧版插件包。":"");
}
async function receive(state,manual) {
  ready(state);
  const c=await folder(false), {text}=await snapshot(c);
  check(text,"请等待 Mac 的清单同步到本机。");
  const {data}=await verify(text,state.pub,state.account);
  check(data.rev>=(state.rev||0),"云端清单早于上次应用的版本");
  const appliedRules=localRules();
  if (!manual && !state.retry && state.rev===data.rev && state.appliedRules===appliedRules)
    return "已检查第 "+data.rev+" 版清单，没有新版本。";
  const {todo,skip}=plan(data.packages,await scan());
  const items=c.getChildItems();
  const done=[], errors=[], failed=new Set();
  for (const p of todo) {
    try {
      const item=items.find(i=>i.key===p.key && i.isAttachment() && i.isStoredFileAttachment());
      check(item,"等待附件记录同步");
      let path=await item.getFilePathAsync();
      if (!path) {
        await Zotero.Sync.Runner.downloadFile(item);
        path=await item.getFilePathAsync();
      }
      check(path,"等待 Mac 上传安装包");
      await installBytes(p,await readPackage(path));
      done.push(p.name);
    } catch(e) {
      failed.add(p.id);
      errors.push(p.name+" · "+safe(e.message||e));
    }
  }
  let count=0;
  const active=new Set((await scan()).filter(x=>syncPreferences() && x.isActive && !failed.has(x.id) && !exclusion(x) &&
    data.packages.some(p=>p.id===x.id && p.version===x.version)).map(x=>x.id));
  for (const [k,v] of Object.entries(data.prefs)) {
    if (!active.has(rules.get(k).id)) continue;
    if (Zotero.Prefs.get(k,true)!==v) {
      Zotero.Prefs.set(k,v,true);
      count++;
    }
  }
  if (data.rev!==state.rev || state.appliedRules!==appliedRules || !!state.retry!==!!errors.length)
    await saveState({...state,rev:data.rev,retry:!!errors.length,appliedRules});
  return "安装或更新 "+done.length+" 个，写入 "+count+" 项设置。"+
    (done.length?"\n完成 "+done.join("、"):"")+
    (skip.length?"\n保留 "+skip.join("、"):"")+
    (errors.length?"\n稍后重试\n"+errors.join("\n"):"");
}
async function readState() {
  if (!(await IOUtils.exists(statePath()))) return {role:"off"};
  return JSON.parse(await IOUtils.readUTF8(statePath()));
}
async function saveState(s) {
  const path=statePath();
  await IOUtils.writeUTF8(path,JSON.stringify(s),{tmpPath:path+".tmp",permissions:0o600});
}

let timer, delayed, busy=false, stopped=true, last="尚未检查";
function alertUser(msg) { Services.prompt.alert(Zotero.getMainWindow(),TITLE,msg); }
function ask(msg) { return Services.prompt.confirm(Zotero.getMainWindow(),TITLE,msg); }
async function nutstore() {
  const current=await AM.getAddonByID(NUT);
  if (majorVersion()>=11 && !current?.isActive)
    return "Nutstore 2.1.2 的官方适配范围是 Zotero 7–10。当前为 Zotero "+hostVersion()+"，请在账户设置中使用原生 WebDAV。无需单独安装坚果云插件。";
  if (current) return "本机已有 Nutstore "+current.version+(current.isActive?"，无需重复安装。":"，已停用，请按需在插件管理器启用。");
  if (!ask("从坚果云官方 GitHub 下载并安装 Nutstore 2.1.2？\n\n已使用原生 WebDAV 时可以取消。坚果云插件可能接管附件同步，并要求本机坚果云客户端运行。安装后仍须自行登录。")) return;
  const response=await fetch(official.url,{credentials:"omit",referrerPolicy:"no-referrer"});
  check(response.ok,"未能下载坚果云安装包，请检查 GitHub 连接");
  await installBytes(official,new Uint8Array(await response.arrayBuffer()));
  return "已安装 Nutstore，请在本机完成坚果云登录并确认 WebDAV 正常。";
}
async function diagnose() {
  const key=await identity();
  const probe={schema:1,rev:1,account:"test",packages:[],prefs:{}};
  await verify(await seal(probe,key),key.pub,"test");
  const data=enc.encode("Zotero Bridge");
  await temporary(data,"zbtest",async path=>{
    check(await sha(await readPackage(path))===await sha(data),"临时文件读取失败");
  });
  const addons=await scan();
  let sum=0;
  const problems=[];
  for (const a of addons.filter(x=>x.isActive)) {
    try {
      const file=await readPackage(packagePath(a));
      sum+=file.length;
      if (a.id===NUT && a.version===official.version) {
        check(await sha(file)===official.hash,"与官方发布包的校验值不符");
      }
    } catch(e) { problems.push(safe(a.name)+" · "+safe(e.message||e)); }
  }
  return "本地签名和临时文件检查通过。识别 "+addons.length+" 个第三方插件，可读取的启用包共 "+
    (sum/1048576).toFixed(1)+" MiB。\n"+(problems.length?problems.join("\n"):"未发现安装包读取异常。")+
    "\n未联网，未写入文库。请另在 Zotero 同步设置中验证 WebDAV。";
}
async function status(s) {
  const addons=await scan();
  const role={off:"未启用",send:"发布端",get:"接收端"}[s.role];
  const head=role+(s.paused?"（已暂停）":"")+(s.pub?"  ·  配对码 "+await fingerprint(s.pub):"");
  const dav=Zotero.Prefs.get("sync.storage.protocol")==="webdav" && Zotero.Prefs.get("sync.storage.enabled");
  const mode=Zotero.Prefs.get(MODE)==="on-sync"?"同步时下载":"按需下载";
  return head+"\n个人附件 "+(dav?"WebDAV":"未启用 WebDAV")+" · "+mode+
    "\nZotero 自动同步"+(Zotero.Prefs.get("sync.autoSync")?"已开启":"已关闭，请手动同步文库")+
    "\n最近结果  "+last+"\n\n本机第三方插件（"+addons.length+"）\n"+
    addons.map(a=>(a.isActive?"":"[停用] ")+safe(a.name)+"  "+a.version).join("\n");
}
async function setup(send,prev) {
  const account=accountID();
  const dav=Zotero.Prefs.get("sync.storage.enabled") && Zotero.Prefs.get("sync.storage.protocol")==="webdav";
  if ((send || !dav) && !exclusion(official) && !(await AM.getAddonByID(NUT))) {
    const msg=await nutstore();
    if (msg) return msg+" 完成后请重新选择设备角色。";
  }
  ready({account});
  let s;
  if (send) {
    const addons=(await scan()).filter(a=>a.isActive && !exclusion(a) && a.getResourceURI("").spec.startsWith("jar:file:"));
    if (!ask("将本机设为唯一发布端，个人附件改为同步时下载。\n\n将在个人文库新建“"+FOLDER+"”，通过已配置的 WebDAV 上传当前和以后启用的 XPI。清单笔记含插件名、版本和白名单偏好。请确认这些安装包允许私人跨设备使用。\n\n"+addons.map(a=>safe(a.name)).join("、")+"\n\n继续？")) return;
    const same=prev.account===account && prev.secret;
    s={role:"send",account,...(same?{pub:prev.pub,secret:prev.secret,rev:prev.rev}:await identity())};
    const existing=await folder(true);
    const {text}=await snapshot(existing);
    if (text) await verify(text,s.pub,account);
    else check(!s.rev,"原清单丢失，请先恢复文库桥分类。");
  } else {
    const {text}=await snapshot(await folder(false));
    check(text,"未收到发布端清单，请先同步 Zotero");
    const {pub,data}=await verify(text,null,account);
    const code={value:""};
    if (!Services.prompt.prompt(Zotero.getMainWindow(),TITLE,
      "请输入 Mac 上「文库桥 → 状态与配对码」显示的 16 位配对码。\n请直接在 Mac 查看，不要从共享文库笔记复制。",code,null,{})) return;
    check(code.value.toUpperCase().replace(/[\s-]/g,"")===(await fingerprint(pub)).replace(/-/g,""),"配对码不正确");
    const {todo}=plan(data.packages,await scan());
    if (!ask("信任这台 Mac 并按需下载个人附件？\n\n将自动安装和更新该 Mac 现在及以后签名发布的插件，并应用白名单偏好。插件有权访问文库，请只配对自己控制的 Mac。\n\n本次待安装或更新\n"+
       (todo.map(x=>x.name+" "+x.version).join("\n")||"无")+
       (todo.some(x=>x.id===NUT)?"\n坚果云插件可能接管 WebDAV，安装后需在本机登录。":"")+
       "\n\n本机已停用或更新的版本会保留。")) return;
    s={role:"get",account,pub,rev:prev.pub===pub?prev.rev:0};
  }
  s.previousMode=prev.previousMode || Zotero.Prefs.get(MODE);
  await saveState(s);
  Zotero.Prefs.set(MODE,send?"on-sync":"on-demand");
  const summary=send?await publish(s):await receive(s,true);
  return summary+"\n\n配对码  "+await fingerprint(s.pub)+(send?"\n请等 Zotero 上传完成，再在 Windows 配对。":"");
}
async function run(action,inline=false,onProgress=null) {
  const manual=action!=="auto";
  if (busy || stopped) {if (manual) alertUser("正在处理，请稍后重试。");return;}
  busy=true;
  try {
    const s=await readState();
    let result;
    if (action==="status") return alertUser(await status(s));
    if (action==="test") result=await diagnose();
    else if (action==="nut") result=await nutstore();
    else if (action==="verify-dav") result=(await verifyWebDAVConnection()).message;
    else if (action==="sync-now") result=await triggerZoteroSync();
    else if (action==="fix-attanger") result=fixAttangerWorkMode();
    else if (action==="host-start") result=await startMacWebDAVHost();
    else if (action==="host-stop") result=await stopMacWebDAVHost();
    else if (action==="host-https") result=await enableTailscaleHTTPS();
    else if (action==="copy-win-token") result=await copyHostConnectToken();
    else if (action==="copy-mobile") result=await copyMobileConfigSummary();
    else if (action==="recover-missing") result=(await recoverMissingLinks(onProgress)).summary;
    else if (action==="backup-db") result=await backupZoteroSnapshot();
    else if (action==="export-report") result=await exportSanitizedHealthReport();
    else if (action==="connect-host") {
      const code={value:""};
      if (!Services.prompt.prompt(Zotero.getMainWindow(),TITLE,
        "请粘贴 Mac 主主机面板点击「复制 Windows 一键接入码」获得的连接码（以 ZBHOST1. 开头）：",code,null,{})) return;
      result=await applyHostConnectToken(code.value);
    }
    else if (action==="convert-ai4p" || action==="convert-batch" || action==="convert-all") {
      const mode=action==="convert-ai4p"?"ai4paper":action==="convert-batch"?"batch":"all";
      const label=mode==="ai4paper"?"仅转换 AI4Paper 双语/汉英翻译版 PDF":mode==="batch"?"按单批体积上限分批转换外链 PDF":"转换全部本地外链 PDF";
      if (!inline && !ask(`确认执行「${label}」？\n\n采用 Zotero 原生安全入库（move: false）：\n• 原始磁盘文件完整保留，绝不删除\n• 自动迁移所有 PDF 高亮批注、标签与全文索引\n• 入库后将通过 WebDAV 同步到 Windows / iPad / iPhone / Android`)) return;
      const res=await convertLinkedToStored(mode,onProgress);
      result=res.summary;
    }
    else if (action==="forget") {
      check(s.role==="get","仅接收端可以解除配对。发布端可暂停自动检查。");
      if (!ask("停止信任此发布端并恢复配对前的下载模式？已安装插件和已应用的插件偏好会保留。")) return;
      await saveState({role:"off"});
      if (s.previousMode && Zotero.Prefs.get(MODE)==="on-demand") Zotero.Prefs.set(MODE,s.previousMode);
      result="已解除本机配对。";
    }
    else if (action==="pause") {
      check(s.role!=="off","尚未启用文库桥");
      await saveState({...s,paused:!s.paused});
      result=s.paused?"已恢复，每 "+intervalMinutes()+" 分钟检查一次。":"文库桥已暂停，Zotero 原生同步保持不变。";
    } else if (action==="send" || action==="get") {
      check(s.role==="off" || s.role===action,"本机已有其他角色，请勿覆盖原配对。");
      result=await setup(action==="send",s);
    } else {
      if (!manual && (s.role==="off" || s.paused || Zotero.Sync.Runner.syncInProgress)) return;
      check(s.role!=="off","请先设置发布端或接收端。");
      check(!s.paused,"请先恢复文库桥。");
      let autoConverted="";
      if (s.role==="send" && autoConvertLinkedEnabled()) {
        const res=await convertLinkedToStored("batch");
        if (res.converted>0) autoConverted="\n自动入库 "+res.converted+" 份外链 PDF（"+formatSize(res.bytes)+"）。";
      }
      result=(s.role==="send"?await publish(s):await receive(s,manual))+autoConverted;
    }
    if (result) {
      last=new Date().toLocaleTimeString()+"  "+result;
      if (manual && !inline) alertUser(result);
    }
  } catch(e) {
    last="未完成 · "+String(e.message||e).slice(0,260);
    if (manual && !inline) alertUser(last);
    else Zotero.debug("Zotero Bridge: "+last);
  } finally { busy=false; }
}
let bridgeRoot="";
function attach(win) {
  const d=win.document;
  const tools=d.getElementById("menu_ToolsPopup");
  if (!tools || d.getElementById("zb-menu")) return;
  const menu=d.createXULElement("menu");
  menu.id="zb-menu";
  menu.setAttribute("label","文库桥");
  const popup=d.createXULElement("menupopup");
  menu.appendChild(popup);
  const panel=d.createXULElement("menuitem");
  panel.setAttribute("label","打开同步面板…");
  panel.addEventListener("command",()=>openBridge(win));
  popup.appendChild(panel);
  popup.appendChild(d.createXULElement("menuseparator"));
  for (const [action,label] of [
    ["status","状态与配对码"],["test","本机自检（不上传）"],["verify-dav","深度验证 WebDAV 连接"],
    ...(isMacOS()?[["host-start","一键启动 Mac 主主机 WebDAV"],["host-https","一键开启 Tailscale HTTPS"]]:[["connect-host","一键接入 Mac 主主机…"]]),
    ["backup-db","一键快照备份文库数据库"],["export-report","复制脱敏同步健康报告"],
    ["nut","检测并安装坚果云插件…"],
    ["send","设为发布端 · Mac 全量下载…"],["get","配对接收端 · Windows 按需下载…"],
    ["now","立即检查插件同步"],["sync-now","触发 Zotero 文库与附件同步"],
    ["pause","暂停或恢复自动检查"],["forget","解除接收端配对…"]
  ]) {
    const item=d.createXULElement("menuitem");
    item.setAttribute("label",label);
    item.addEventListener("command",()=>void run(action));
    popup.appendChild(item);
  }
  tools.appendChild(menu);
}
function onMainWindowLoad({window}) { if (!stopped) attach(window); }
function onMainWindowUnload({window}) {
  window.document.getElementById("zb-menu")?.remove();
  livePanels.get(window)?.();
}
async function startup({rootURI="",version}={}) {
  bridgeRoot=rootURI;
  if(version) bridgeVersion=version;
  stopped=false;
  await Zotero.initializationPromise;
  if (stopped) return;
  for (const w of Zotero.getMainWindows()) attach(w);
  delayed=setTimeout(()=>void run("auto"),30000);
  await registerSettings();
  scheduleNext();
}
function shutdown() {
  stopped=true;
  clearTimeout(delayed);
  clearTimeout(timer);
  for (const w of Zotero.getMainWindows()) onMainWindowUnload({window:w});
}
function install() {}
function uninstall() {}

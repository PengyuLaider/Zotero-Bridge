// These options live only in this profile. Do not include them in signed manifests.
function intervalMinutes() {
  const n=Number(Zotero.Prefs.get("bridge.interval"));
  return [5,15,30,60].includes(n)?n:5;
}
function syncPreferences(){return Zotero.Prefs.get("bridge.syncPreferences")!==false;}
function exclusions(){
  const value=JSON.parse(Zotero.Prefs.get("bridge.exclusions") || "[]");
  check(Array.isArray(value) && value.every(validID),"无法读取本机排除列表，已停止同步。");
  return new Set(value);
}
function exclusion(p,local=exclusions()){
  if(local.has(p.id)) return "本机已排除";
  if(p.id===NUT) {
    if(Zotero.Prefs.get("bridge.includeNutstore")===false) return "已关闭坚果云插件同步";
    if(majorVersion()>=11 && Services.vc.compare(p.version,official.version)<=0) return "Nutstore 2.1.2 仅适配 Zotero 7–10";
  }
  return "";
}
function updateSelection(id,include){
  check(validID(id),"插件标识无效");
  const skip=exclusions();
  if(include)skip.delete(id); else skip.add(id);
  Zotero.Prefs.set("bridge.exclusions",JSON.stringify([...skip].sort()));
}
function localRules(){
  return JSON.stringify([hostVersion(),syncPreferences(),Zotero.Prefs.get("bridge.includeNutstore")!==false,[...exclusions()].sort()]);
}
async function inspectPlan(s,installed) {
  check(accountID()===s.account,"Zotero 账号与配对账号不符");
  const {text}=await snapshot(await folder(false));
  check(text,"还未收到发布端清单");
  const {data}=await verify(text,s.pub,s.account);
  check(data.rev>=(s.rev||0),"清单版本过旧，暂停接收");
  const rows=data.packages.map(p=>{
    const current=installed.find(x=>x.id===p.id);
    const status=decision(p,current);
    return {id:p.id,name:p.name,version:p.version,local:current?.version,status,
      detail:current ? (current.version===p.version?p.version:current.version+" → "+p.version):p.version};
  });
  return {rows,rev:data.rev};
}
function decision(p,current) {
  const reason=exclusion(p);
  if(reason) return reason;
  if(!current)return "待安装";
  if(!current.isActive)return "本机停用";
  const cmp=Services.vc.compare(current.version,p.version);
  return cmp===0?"同版":cmp>0?"本机较新":"待更新";
}
function health(s) {
  const account=Zotero.Users.getCurrentUserID();
  const dav=Zotero.Prefs.get("sync.storage.enabled") && Zotero.Prefs.get("sync.storage.protocol")==="webdav";
  const auto=Zotero.Prefs.get("sync.autoSync");
  const issue=!account?"请登录 Zotero 并先同步一次文库。":
    s.account && s.account!==String(account)?"账号已更换，插件同步已中止。":
    !dav?"请先设置个人文库 WebDAV，并在 Zotero 中验证服务器。":
    !auto?"Zotero 自动同步已关闭，跨设备传输需要手动同步。":"";
  return {dav,auto,issue,account:!!account};
}
async function registerSettings() {
  if(!Zotero.PreferencePanes?.register) return;
  try{
    await Zotero.PreferencePanes.register({
      pluginID: SELF, id:"zotero-bridge-preferences-pane", label:"文库桥",
      image:"icon-48.png", src:"preferences.xhtml"
    });
  }catch(e){Zotero.debug("Bridge preference pane: "+safe(e.message));}
}
function showSettings(win,account){
  const prefs=Zotero.PreferencePanes;
  const id=account?(prefs?.builtInPanes?.some(p=>p.id==="zotero-prefpane-account")?
    "zotero-prefpane-account":"zotero-prefpane-sync"):"zotero-bridge-preferences-pane";
  livePanels.get(win)?.();
  Zotero.Utilities.Internal.openPreferences(id);
}
function scheduleNext(){
  clearTimeout(timer);
  if(stopped)return;
  timer=setTimeout(async()=>{
    try { await run("auto"); }
    finally { scheduleNext(); }
  },intervalMinutes()*60000);
}

// Only copied into the disposable profile created by host.py. Never shipped in the XPI.
function install(){}
function shutdown(){}
function uninstall(){}
function startup(){ setTimeout(probe, 4500); }
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function assert(ok,what){if(!ok)throw Error(what);}
async function until(fn,message){
  for(let i=0;i<125;i++){
    const result=fn();
    if(result)return result;
    await wait(80);
  }
  throw Error(message);
}
async function probe(){
  const report={host:Zotero.version,platform:Services.appinfo.OS};
  const profile=Zotero.Profile.dir;
  const path=name=>PathUtils.join(profile,name);
  const dir=PathUtils.parent(profile);
  if(!PathUtils.filename(dir).startsWith('bridge-') || Zotero.DataDirectory.dir!==PathUtils.join(dir,'data')
      || !(await IOUtils.exists(path('sample.xpi'))) || Zotero.Users.getCurrentUserID()) return;
  try {
    let AM;
    try { AM=ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs").AddonManager; }
    catch { AM=ChromeUtils.import("resource://gre/modules/AddonManager.jsm").AddonManager; }
    async function add(file){
      const job=await AM.getInstallForFile(Zotero.File.pathToFile(path(file)));
      assert(job?.addon?.isCompatible && !job.error && !job.addon.appDisabled,file+" incompatible, error "+job?.error);
      await job.install();
      const a=await AM.getAddonByID(job.addon.id);
      assert(a?.isActive,"Inactive "+file);
      return a;
    }
    const sample=await add("sample.xpi");
    const a=await add("check.xpi");
    report.build=a.version;
    await until(()=>Zotero.PreferencePanes.pluginPanes.some(p=>p.pluginID===a.id),"Preferences registration failed");
    report.preferences=true;
    const w=await until(()=>Zotero.getMainWindow(),"No main window");
    const d=w.document;
    const menu=await until(()=>d.querySelector("#zb-menu menuitem"),"No tools menu entry");
    const pane=()=>d.getElementById("zb-panel")?.shadowRoot?.querySelector(".box");
    const button=id=>pane()?.querySelector('[data-action="'+id+'"]');
    async function open(action){
      menu.dispatchEvent(new w.Event("command"));
      await until(()=>button(action),"Missing "+action+" in "+pane()?.textContent);
      assert(pane().getBoundingClientRect().width>120,"Panel has no layout");
    }
    async function click(id){
      button(id).click();
      await until(()=>pane()?.querySelector(".note") && !pane().hasAttribute("aria-busy"),"Pending action "+id);
      const msg=pane().querySelector(".note").textContent;
      assert(!msg.startsWith("未完成"),msg);
      return msg;
    }
    await open("send");
    const input=pane().querySelector("input[type=search]");
    input.value="sample";input.dispatchEvent(new w.Event("input"));
    assert(pane().querySelectorAll(".row").length===1,"Filter failed");
    report.menuAndSearch=true;
    button("select").click();
    await until(()=>pane().querySelector(".row .check"),"No selective sync controls");
    // Create a disposable linked AI4Paper PDF and Attanger linked-mode conflict to verify real Zotero 10 APIs
    const demoPdf=PathUtils.join(dir,"ai4paper-abcdef12-demo.pdf");
    await IOUtils.write(demoPdf,new TextEncoder().encode("%PDF-1.4\n% Zotero Bridge test\n%%EOF\n"));
    const parent=new Zotero.Item("journalArticle");
    parent.libraryID=Zotero.Libraries.userLibraryID;
    parent.setField("title","Bridge Test Paper");
    await parent.saveTx();
    const linked=await Zotero.Attachments.linkFromFile({
      file:demoPdf,
      parentItemID:parent.id,
      title:"AI4Paper 双语全文 - Bridge Test Paper"
    });
    assert(linked.isLinkedFileAttachment(),"Failed to create test linked PDF");
    Zotero.Prefs.set("extensions.zotero.zoteroattanger.workMode","linked",true);
    button("library").click();
    await until(()=>pane().textContent.includes("AI4Paper 双语版") && button("fix-attanger") && button("convert-ai4p"),
      "Library tab did not detect AI4Paper linked PDF or Attanger conflict");
    report.libraryTab=true;
    // Click one-click Attanger fix
    const fixMsg=await click("fix-attanger");
    assert(fixMsg.includes("存储附件"),"Attanger fix failed: "+fixMsg);
    assert(Zotero.Prefs.get("extensions.zotero.zoteroattanger.workMode",true)==="stored","Attanger pref not updated");
    report.attangerFix=true;
    // Verify real convertLinkedFileToStoredFile preserves original disk file (using in-panel confirm)
    button("convert-ai4p").click();
    await until(()=>button("confirm-run"),"Missing in-panel conversion confirm button");
    const convMsg=await click("confirm-run");
    assert(convMsg.includes("已安全入库 1 份"),"Real conversion failed: "+convMsg);
    assert(await IOUtils.exists(demoPdf),"Original linked PDF on disk was deleted!");
    await until(()=>pane().textContent.includes("1/1 份已入库") && pane().textContent.includes("(100%)"),
      "Library progress bar did not reach 100%");
    report.realAI4PaperConvert=true;
    button("devices").click();
    await until(()=>pane().textContent.includes("iPad / iPhone") && pane().textContent.includes("全端一键直连"),"No multi-device host share tab");
    if (Services.appinfo.OS === "Darwin") {
      await until(()=>button("host-start") && button("host-https"),"Missing Mac one-click host controls");
    } else {
      await until(()=>button("apply-host-token"),"Missing Windows one-click connect control");
    }
    report.devicesTab=true;
    button("local").click();
    await until(()=>!pane().querySelector(".row .check"),"Panel not reset");
    report.selfTest=await click("test");
    assert(report.selfTest.includes("检查通过"),"Diagnostics failed");
    button("close").click();
    // Preconfigure only our offline test profile. No external WebDAV or Zotero login.
    await Zotero.Users.setCurrentUserID(42);
    Zotero.Prefs.set("sync.storage.protocol","webdav");
    Zotero.Prefs.set("sync.storage.enabled",true);
    const alg={name:"ECDSA",namedCurve:"P-256"};
    const pair=await crypto.subtle.generateKey(alg,true,["sign","verify"]);
    const key=async(fmt,k)=>btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.exportKey(fmt,k))));
    const pub=await key("raw",pair.publicKey);
    const setState=state=>IOUtils.writeUTF8(path("zotero-bridge-v1.json"),JSON.stringify({pub,account:"42",...state}));
    await setState({role:"send",secret:await key("pkcs8",pair.privateKey)});
    await open("now");
    report.publish=await click("now");
    const folder=Zotero.Collections.getByLibrary(Zotero.Libraries.userLibraryID).find(c=>c.name.includes("[文库桥]"));
    assert(folder?.getChildItems().some(x=>x.isNote()),"Missing manifest");
    assert(folder.getChildItems().some(x=>x.isAttachment()),"Missing package");
    report.repeat=await click("now");
    assert(report.repeat.includes("清单无变化"),"Publish not idempotent");
    button("close").click();
    await sample.uninstall();
    await wait(500);
    assert(!(await AM.getAddonByID(sample.id)),"Sample still installed");
    await setState({role:"get",rev:0});
    await open("now");
    button("preview").click();
    await until(()=>pane().textContent.includes("待安装"),"Missing signed preview");
    report.preview=true;
    report.receive=await click("now");
    assert((await AM.getAddonByID("sample@example.org"))?.isActive,"Missing reinstalled sample");
    await click("pause");
    assert(button("pause").textContent.includes("恢复"),"Pause failed");
    await click("pause");
    await a.disable();
    await until(()=>!d.getElementById("zb-menu") && !d.getElementById("zb-panel"),"UI not removed on disable");
    await a.enable();
    await until(()=>d.querySelector("#zb-menu menuitem"),"Menu not restored on enable");
    report.passed=true;
  } catch(e){
    report.error=String(e);
    report.stack=String(e.stack).slice(0,500);
    report.logs=Services.console.getMessageArray().map(m=>m.message).filter(m=>/bootstrap\.js|zotero-bridge|manifest\.json/i.test(m) && /error/i.test(m)).map(s=>s.slice(0,320)).slice(-3);
  } finally {
    await IOUtils.writeUTF8(path("result.json"),JSON.stringify(report));
    Services.startup.quit(Components.interfaces.nsIAppStartup.eForceQuit);
  }
}

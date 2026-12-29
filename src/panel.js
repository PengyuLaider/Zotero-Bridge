// Packed after bootstrap.js, settings.js and library.js. No remote content or inline event handlers.
const livePanels=new Map();
const bridgeCSS=`
:host{all:initial;position:fixed;inset:0;display:grid;place-items:center;z-index:2147483646;background:#071e2866;color-scheme:light dark}
*{box-sizing:border-box}
.box{--bg:#fff;--ink:#132e31;--sub:#51696b;--line:#dde7e5;--tint:#eef6f4;--accent:#08665e;--warn:#9a4308;--warnbg:#fff5eb;
 width:min(740px,95vw);max-height:92vh;overflow:auto;border-radius:20px;background:var(--bg);color:var(--ink);
 font:14px/1.55 system-ui,"Microsoft YaHei",sans-serif;box-shadow:0 22px 90px #071d294d;padding:24px;outline:none}
header,.row,.bar,footer,.info,.logo,.actions,.pair,.prog-head,.chips{display:flex;align-items:center;gap:8px}
header,.bar,.row,footer,.pair,.prog-head{justify-content:space-between}
header{margin:0 0 16px}.logo{font-weight:700;font-size:19px}.logo img{width:36px;height:36px}
button,input{font:inherit;color:inherit;border:1px solid var(--line);border-radius:9px;background:var(--bg);padding:6px 12px;min-height:33px}
button{cursor:pointer;font-weight:550}button:hover{background:var(--tint)}
button:focus-visible,input:focus{outline:3px solid #36b4a6;outline-offset:2px}
button.primary{background:#08665e;color:white;border-color:#08665e}button.primary:hover{background:#0d8177}
button:disabled{opacity:.54;cursor:default}.x{font-size:23px;line-height:1;border:0;background:transparent;padding:2px 9px}
small,.sub{font-size:12px;color:var(--sub);font-weight:400}
.hero{display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap;
 padding:18px 20px;border-radius:14px;color:white;background:linear-gradient(120deg,#083b40,#0c5954)}
.hero strong{font-size:20px;letter-spacing:.3px}.hero .explain{color:#cdede6;font-size:13px;margin-top:4px;max-width:360px}
.hero button{color:#083b40;background:#fff;border:0}.hero button:hover{background:#d8fff4}
.hero .alt{background:#ffffff0d;border:1px solid #91c2bd;color:white}.hero .alt:hover{background:#ffffff26}
.led{display:inline-block;width:9px;height:9px;border-radius:50%;background:#77e1bd;margin-right:9px;vertical-align:3px}.led.wait{background:#ffbd67}
.info{padding:13px 0;border-bottom:1px solid var(--line);align-items:stretch}
.info div{flex:1;padding-left:14px;border-left:1px solid var(--line);font-weight:600}
.info div:first-child{border:0;padding-left:3px}
small{display:block;margin-bottom:2px}
.pair{padding:8px 0;font-size:13px}.pair code{font:600 15px ui-monospace,monospace;letter-spacing:1px;color:var(--accent)}
.note{margin:10px 0 0;background:var(--tint);border-radius:9px;padding:10px 13px;font-size:13px;white-space:pre-wrap;max-height:110px;overflow:auto;overflow-wrap:anywhere}
.warn{color:var(--warn)}
.alert{margin:10px 0;background:var(--warnbg);border:1px solid #f0c29a;border-radius:10px;padding:10px 12px;font-size:13px;color:var(--warn);display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}
.bar{margin:16px 0 8px;flex-wrap:wrap}.bar strong{font-size:15px}
input{width:170px;font-size:13px;min-width:0}
.list{max-height:220px;overflow:auto;scrollbar-width:thin}
.chooser{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.bar button,.row button,.chips button,.lib-actions button{font-size:12px;padding:4px 9px;min-height:28px}
.bar button[aria-pressed="true"],.chips button[aria-pressed="true"]{color:white;border-color:#08665e;background:#08665e}
.row .check{width:17px;height:17px;min-height:auto;margin:0 3px;padding:0;accent-color:#08665e;cursor:pointer}
.row .state{max-width:34%;overflow-wrap:anywhere;flex-shrink:0}
.row .ver{max-width:32%;overflow-wrap:anywhere;text-align:right;font:12px ui-monospace,monospace;color:var(--sub)}
.note{user-select:text}
.pair code{user-select:all}
.tip{font-size:12px;color:var(--sub);margin-bottom:8px}
.logo{flex-wrap:wrap;gap:8px}.logo .sub{font-size:12px;letter-spacing:.15px}
.row{padding:9px 3px;border-top:1px solid var(--line);font-size:13px}
.row b{flex:1;overflow-wrap:anywhere;font-weight:550}
.state{color:var(--accent);background:var(--tint);font-size:12px;border-radius:6px;padding:3px 8px}
.state.bad{color:var(--warn);background:var(--warnbg)}
.badge{font-size:11px;border-radius:5px;padding:2px 6px;background:var(--tint);color:var(--accent);flex-shrink:0}
.inactive{color:var(--sub)}
.prog-wrap{display:grid;gap:8px;margin:10px 0;padding:12px;background:var(--tint);border-radius:11px}
.prog-item{display:grid;gap:4px}
.prog-head{font-size:12px;font-weight:600}
.track{height:8px;border-radius:99px;background:var(--line);overflow:hidden}
.fill{height:100%;border-radius:99px;background:linear-gradient(90deg,#0a7c71,#29b6a6);transition:width .25s ease}
.fill.warnfill{background:linear-gradient(90deg,#d97706,#f59e0b)}
.lib-actions{display:flex;flex-wrap:wrap;gap:7px;margin:10px 0}
.chips{flex-wrap:wrap;margin:6px 0 8px}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:10px;margin:10px 0}
.card{border:1px solid var(--line);border-radius:12px;padding:12px;background:var(--bg)}
.card h4{margin:0 0 6px;font-size:14px;display:flex;justify-content:space-between;align-items:center}
.card p{margin:3px 0;font-size:12px;color:var(--sub)}
.card code{font:12px ui-monospace,monospace;color:var(--accent);word-break:break-all}
.qr-box{display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin-top:6px;padding:10px;border-radius:10px;background:var(--bg);border:1px solid var(--line)}
.qr-img{width:118px;height:118px;border-radius:8px;background:#fff;padding:4px;flex-shrink:0}
.qr-meta{flex:1;min-width:180px;font-size:12px;color:var(--sub)}
.qr-meta code{display:block;margin:4px 0;font:600 12px ui-monospace,monospace;color:var(--accent);word-break:break-all}
footer,.actions{flex-wrap:wrap}
footer{border-top:1px solid var(--line);padding-top:14px;margin-top:8px}
footer button{font-size:13px}.danger{color:var(--warn)}
@media(max-width:540px){.box{padding:16px}.hero{padding:15px}.logo{font-size:16px}.info div{padding-left:6px;font-size:12px}.pair{flex-wrap:wrap}input{width:130px}.list{max-height:180px}}
@media(prefers-color-scheme:dark){.box{--bg:#162528;--ink:#ecf6f5;--sub:#adc1c1;--line:#36494a;--tint:#233a3a;--accent:#8de1d3;--warn:#ffba74;--warnbg:#3b2716}}
`;

function openBridge(win) {
  if(livePanels.has(win)) return;
  const d=win.document, previous=d.activeElement;
  function el(tag,parent,cls,text) {
    const node=d.createElementNS("http://www.w3.org/1999/xhtml",tag);
    if(cls) node.className=cls;
    if(text!==undefined) node.textContent=text;
    if(parent) parent.appendChild(node);
    return node;
  }
  const host=el("div",d.documentElement);
  host.id="zb-panel";
  const root=host.attachShadow({mode:"open"});
  el("style",root,"",bridgeCSS);
  const panel=el("section",root,"box");
  panel.setAttribute("role","dialog");
  panel.setAttribute("aria-modal","true");
  panel.setAttribute("aria-label","文库桥同步面板");
  panel.tabIndex=-1;
  let closed=false, query="", pending=false, serial=0, cachedLast=last;
  let view="local", libFilter="linked", cachedAudit=null, cachedHost=null, liveProg=null, confirmAction=null, tokenInputVal="";

  function close(){
    closed=true;
    clearInterval(refresh);
    livePanels.delete(win);
    host.remove();
    previous?.focus?.();
  }
  function renderProgressBar(parent, label, pct, detail, warnColor=false) {
    const wrap=el("div",parent,"prog-item");
    const head=el("div",wrap,"prog-head");
    el("span",head,"",label);
    el("span",head,"sub",detail+" ("+pct+"%)");
    const track=el("div",wrap,"track");
    const fill=el("div",track,"fill"+(warnColor?" warnfill":""));
    fill.style.width=Math.max(0,Math.min(100,pct))+"%";
  }
  function button(parent,label,action,cls="") {
    const b=el("button",parent,cls,label);
    b.setAttribute("data-action",action);
    b.type="button";
    b.addEventListener("click",async()=>{
      if(action==="close") return close();
      if(pending || busy) return;
      if (action==="settings" || action==="account") return showSettings(win,action==="account");
      if (["local","preview","select","library","devices"].includes(action)) {
        view=action; query="";
        if (action==="library") cachedAudit=null;
        if (action==="devices") { cachedAudit=null; cachedHost=null; }
        return draw();
      }
      if (action==="refresh-audit") {
        cachedAudit=null; cachedHost=null; confirmAction=null;
        return draw();
      }
      if (action==="cancel-confirm") {
        confirmAction=null;
        return draw();
      }
      if (action==="apply-host-token") {
        pending=true;
        panel.setAttribute("aria-busy","true");
        for(const node of panel.querySelectorAll("button:not(.x)")) node.disabled=true;
        b.textContent="正在接入…";
        try {
          const msg=await applyHostConnectToken(tokenInputVal);
          last=new Date().toLocaleTimeString()+"  "+msg;
          tokenInputVal="";
          cachedAudit=null; cachedHost=null;
        } catch(e) {
          last="未完成 · "+safe(e.message||e);
        } finally {
          await draw();
          panel.removeAttribute("aria-busy");
          pending=false;
        }
        return;
      }
      if (["convert-ai4p","convert-batch","convert-all"].includes(action) && confirmAction!==action) {
        confirmAction=action;
        return draw();
      }
      const actualAction=action==="confirm-run"?confirmAction:action;
      confirmAction=null;
      pending=true;
      liveProg=null;
      panel.setAttribute("aria-busy","true");
      for(const node of panel.querySelectorAll("button:not(.x)")) node.disabled=true;
      b.textContent="正在处理…";
      try {
        await run(actualAction,true,prog=>{
          liveProg=prog;
          const bar=panel.querySelector("#zb-live-prog");
          if(bar && prog.total>0) {
            bar.style.display="block";
            const pct=Math.round((prog.current/prog.total)*100);
            bar.textContent=`正在安全入库 ${prog.current}/${prog.total} (${pct}%) · ${prog.title}`;
          }
        });
        if(["convert-ai4p","convert-batch","convert-all","fix-attanger","sync-now","host-start","host-stop","host-https","connect-host","recover-missing"].includes(actualAction)) {
          cachedAudit=null; cachedHost=null;
        }
      } finally {
        liveProg=null;
        await draw();
        panel.removeAttribute("aria-busy");
        pending=false;
      }
    });
    return b;
  }
  panel.addEventListener("keydown",ev=>{
    if(ev.key==="Escape") {ev.preventDefault();ev.stopPropagation();close();return;}
    if(ev.key!=="Tab") return;
    const list=panel.querySelectorAll("button:enabled,input");
    const first=list[0], end=list[list.length-1];
    if(ev.shiftKey && (root.activeElement===first || root.activeElement===panel)){ev.preventDefault();end?.focus();}
    else if(!ev.shiftKey && root.activeElement===end){ev.preventDefault();first?.focus();}
  });

  async function draw(){
    const count=++serial;
    try{
      const [s,addons]=await Promise.all([readState(),scan()]);
      const code=s.pub?await fingerprint(s.pub):"";
      if(closed || count!==serial) return;
      const active=s.role!=="off", send=s.role==="send";
      const {issue,dav,auto:sync}=health(s);
      const readyNow=active && !s.paused && !s.retry && !issue && !last.startsWith("未完成");
      const skip=exclusions();
      if (view==="preview" && s.role!=="get") view="local";
      let preview, error, audit=cachedAudit, hostInfo=cachedHost;
      if(view==="preview"){
        try {preview=await inspectPlan(s,addons);}
        catch(e){error=safe(e.message||e);}
      }
      if((view==="library" || view==="devices") && !audit){
        try { audit=cachedAudit=await auditLibrary(); }
        catch(e){ error=safe(e.message||e); }
      }
      if(view==="devices" && !hostInfo){
        try { hostInfo=cachedHost=await getHostShareStatus(); }
        catch(e){ hostInfo=null; }
      }
      if(closed || count!==serial) return;
      panel.replaceChildren();

      const header=el("header",panel), logo=el("div",header,"logo");
      const img=el("img",logo);img.src=bridgeRoot+"icon-96.png";img.alt="";
      el("span",logo,"","文库桥");el("span",logo,"sub","Zotero Bridge "+bridgeVersion+"  /  Zotero "+hostVersion());
      button(header,"×","close","x").setAttribute("aria-label","关闭面板");

      const hero=el("div",panel,"hero"), caption=el("div",hero);
      const line=el("div",caption);
      el("i",line,"led"+(readyNow?"":" wait"));
      el("strong",line,"",!active?"选择这台电脑的角色":(send?"发布端 · Mac 主主机":"接收端")+" · "+
        (s.paused?"已暂停":!dav?"请检查 WebDAV":!sync?"文库手动同步":issue?"请检查账号":s.retry?"等待重试":last.startsWith("未完成")?"检查未完成":"自动检查已开启"));
      el("div",caption,"explain",!active?"设 Mac 为主发布端：同步桌面插件、体检并安全入库原文与 AI4Paper 翻译版 PDF。":
        s.paused?"已暂停插件检查，文库仍按 Zotero 设置同步。":
        (send?"分发插件并护航全端 PDF 同步":"从已信任的发布端接收插件")+" · 每 "+intervalMinutes()+" 分钟检查一次");
      const controls=el("div",hero,"actions");
      if(!active) {button(controls,"设为发布端","send");button(controls,"配对接收端","get","alt");}
      else {if(!s.paused)button(controls,"立即检查","now");button(controls,s.paused?"恢复检查":"暂停","pause","alt");}

      const info=el("div",panel,"info");
      function metric(label,value){const part=el("div",info);el("small",part,"",label);el("span",part,"",value);}
      metric("附件服务",dav?"WebDAV 已配置":"待配置");
      metric("本机下载",Zotero.Prefs.get(MODE)==="on-sync"?"同步时下载":"按需下载");
      metric("插件清单",s.rev?"第 "+s.rev+" 版":"尚未建立");
      if (audit?.stats) {
        metric("全端可同步 PDF",audit.stats.storedPDFs+"/"+audit.stats.totalPDFs+" ("+audit.stats.syncablePct+"%)");
      }

      if(code){
        const pair=el("div",panel,"pair");el("span",pair,"sub",send?"发布端配对码":"已信任的发布端");
        const value=el("code",pair,"",code);
        value.title="点击可全选配对码";
      }
      cachedLast=last;
      const note=el("div",panel,"note"+(last.startsWith("未完成") || s.retry || issue?" warn":""),[
        issue,last==="尚未检查"?(active?"等待本次检查。可切换「文献与翻译」检查 PDF 与 AI4Paper 译文同步状态。":"建议先运行本机自检，或点击「文献与翻译」检查外链 PDF。"):last
      ].filter(Boolean).join("\n"));
      note.setAttribute("role","status");

      const liveBar=el("div",panel,"tip");
      liveBar.id="zb-live-prog";
      if(!liveProg) liveBar.style.display="none";

      const bar=el("div",panel,"bar"), choices=el("div",bar,"chooser");
      const heading=el("strong",choices);
      for (const [action,label] of [
        ["local","本机插件"],
        ["select","同步范围"],
        ["preview","接收预览"],
        ["library","文献与翻译"],
        ["devices","全端直连"]
      ]) {
        if(action==="preview" && s.role!=="get")continue;
        const tab=button(choices,label,action);
        tab.setAttribute("aria-pressed",String(view===action));
      }

      if (view==="library") {
        const search=el("input",bar);
        search.type="search";search.placeholder="搜索文献或 AI4Paper 译文";search.value=query;
        search.setAttribute("aria-label","搜索文献附件标题");
        if (error) {
          el("div",panel,"note warn","扫描文库失败 · "+error);
        } else if (audit) {
          const st=audit.stats;
          // Progress bars for overall PDF syncability and AI4Paper translation syncability
          const prog=el("div",panel,"prog-wrap");
          renderProgressBar(
            prog,
            "全端可同步 PDF（Stored File）",
            st.syncablePct,
            `${st.storedPDFs}/${st.totalPDFs} 份已入库 · 外链 ${st.linkedPDFs} 份 (${formatSize(st.linkedBytes)})`,
            st.linkedPDFs>0
          );
          renderProgressBar(
            prog,
            "AI4Paper 双语 / 汉英翻译版同步率",
            st.ai4pSyncablePct,
            `${st.ai4pStored}/${st.ai4pTotal} 份已入库（双语 ${st.ai4pDualTotal} · 汉英/译文 ${st.ai4pMonoTotal} · 外链 ${st.ai4pLinked} 份）`,
            st.ai4pLinked>0
          );

          // Attanger / ZotMoov conflict warning
          for (const c of st.conflicts) {
            const box=el("div",panel,"alert");
            el("span",box,"",c.message);
            if (c.id==="attanger") button(box,"一键改为存储模式","fix-attanger","primary");
          }
          if (st.groupPDFs>0) {
            el("div",panel,"tip","提醒：检测到群组文库中有 "+st.groupPDFs+" 份 PDF，Zotero WebDAV 仅支持「我的文库」，群组附件无法走 WebDAV。");
          }
          if (st.webdav.isJianguoyun && st.linkedBytes > 900*1048576) {
            el("div",panel,"tip","流量提醒：待入库外链共 "+formatSize(st.linkedBytes)+"，超过坚果云免费版 1 GB/月上传限额。建议使用「分批入库」或改用仓库内置的 Mac 主主机自建 WebDAV。");
          }

          if (confirmAction) {
            const labels={
              "convert-ai4p":"仅转换 AI4Paper 双语/汉英翻译版 PDF",
              "convert-batch":"按单批体积上限分批转换外链 PDF",
              "convert-all":"转换全部本地外链 PDF"
            };
            const cbox=el("div",panel,"alert");
            el("span",cbox,"",`确认执行「${labels[confirmAction]||confirmAction}」？采用 Zotero 原生安全入库（move: false），完整保留原磁盘文件并自动迁移批注与标签。`);
            const cact=el("div",cbox,"actions");
            button(cact,"确认安全入库","confirm-run","primary");
            button(cact,"取消","cancel-confirm");
          }

          const libAct=el("div",panel,"lib-actions");
          if (st.ai4pLinkedReady>0) {
            button(libAct,`仅转 AI4Paper 译文入库 (${st.ai4pLinkedReady} 份 · ${formatSize(st.ai4pLinkedBytes)})`,"convert-ai4p","primary");
          }
          if (st.linkedReady>0) {
            const lim=batchLimitBytes();
            const batchLabel=Number.isFinite(lim)?`分批入库 (≤${Math.round(lim/1048576)} MiB)`:"分批入库";
            button(libAct,batchLabel,"convert-batch");
            button(libAct,`全部外链入库 (${st.linkedReady} 份 · ${formatSize(st.linkedBytes)})`,"convert-all");
          }
          if (st.linkedMissing>0) {
            button(libAct,`智能找回断链 PDF (${st.linkedMissing} 份)`,"recover-missing");
          }
          button(libAct,"验证 WebDAV","verify-dav");
          button(libAct,"立即同步文库","sync-now");
          button(libAct,"一键快照备份","backup-db");
          button(libAct,"复制健康报告","export-report");
          button(libAct,"刷新体检","refresh-audit");

          const chips=el("div",panel,"chips");
          const list=el("div",panel,"list");
          function drawLibList(){
            list.replaceChildren();
            const q=query.trim().toLowerCase();
            const shown=audit.rows.filter(r=>{
              if (libFilter==="linked" && !r.isLinked) return false;
              if (libFilter==="ai4p" && !r.isTranslated) return false;
              if (libFilter==="issue" && r.stateCode!=="missing" && r.stateCode!=="pending") return false;
              return !q || (r.title+" "+r.kindLabel).toLowerCase().includes(q);
            });
            heading.textContent=shown.length+" 份";
            if (!shown.length) {
              el("div",list,"row sub",q?"没有匹配的文献附件":libFilter==="linked"?"太棒了！没有外链 PDF，全部附件均可全端同步。":"当前筛选下没有记录");
              return;
            }
            for (const r of shown.slice(0,250)) {
              const row=el("div",list,"row");
              el("span",row,"badge",r.kindLabel);
              el("b",row,"",r.title).title=r.key;
              el("span",row,"ver",r.exists?formatSize(r.size):"--");
              el("span",row,r.stateCode==="linked"||r.stateCode==="missing"?"state bad":"state",r.stateLabel);
            }
            if (shown.length>250) {
              el("div",list,"row sub",`已显示前 250 条，共 ${shown.length} 条。可输入关键词进一步筛选。`);
            }
          }
          for (const [fKey,fLabel] of [
            ["linked",`外链·未同步 (${st.linkedPDFs})`],
            ["ai4p",`AI4Paper 译文 (${st.ai4pTotal})`],
            ["issue",`待上传/缺失 (${st.storedPending+st.storedMissing+st.linkedMissing})`],
            ["all",`全部 PDF (${st.totalPDFs})`]
          ]) {
            const cb=el("button",chips,"",fLabel);
            cb.type="button";
            cb.setAttribute("aria-pressed",String(libFilter===fKey));
            cb.addEventListener("click",()=>{
              libFilter=fKey;
              for(const x of chips.querySelectorAll("button")) x.setAttribute("aria-pressed","false");
              cb.setAttribute("aria-pressed","true");
              drawLibList();
            });
          }
          drawLibList();
          search.addEventListener("input",()=>{query=search.value;drawLibList();});
        }
      } else if (view==="devices") {
        heading.textContent="全端一键直连";
        const wd=audit?.stats?.webdav || getWebDAVHostDisplay();
        const st=audit?.stats;
        const hi=hostInfo || {isMac:isMacOS(),running:false,hasPassword:false,username:HOST_USER,httpHost:"",httpsHost:"",tailscale:{installed:false,online:false,httpsReady:false,peers:0}};

        // One-click host control block (Mac) OR one-click connect block (Windows/other)
        const hub=el("div",panel,"prog-wrap");
        if (hi.isMac) {
          const ts=hi.tailscale || {};
          const headLine=el("div",hub,"prog-head");
          el("span",headLine,"","Mac 主主机零空间 WebDAV 服务");
          el("span",headLine,hi.running?"badge":"state bad",hi.running?"● 运行中（开机自启 · 仅占几 MB）":"○ 未启动");
          el("div",hub,"tip",
            `Tailscale：${ts.online?`在线 (${ts.ip||"已连"} · ${ts.peers} 台设备)`:ts.installed?"已安装未上线":"未检测到"}  ·  `+
            `iOS/iPadOS HTTPS：${ts.httpsReady?`已就绪 (${ts.dnsName})`:"待开启（点下方一键开启）"}`
          );
          const hAct=el("div",hub,"lib-actions");
          button(hAct,hi.running?"校准 / 重启 WebDAV":"一键启动主主机 WebDAV","host-start","primary");
          button(hAct,ts.httpsReady?"刷新 HTTPS 状态":"一键开启 Tailscale HTTPS","host-https");
          if (hi.running) {
            button(hAct,"复制 Windows 一键接入码","copy-win-token");
            button(hAct,"复制移动端配置 (iPad/手机)","copy-mobile");
            button(hAct,"停止服务","host-stop","danger");
          }
          button(hAct,"刷新状态","refresh-audit");
          if (hi.running) {
            const qrUrl = ts.httpsReady && hi.httpsHost ? ("https://" + hi.httpsHost) : ("http://" + hi.httpHost);
            const svgStr = typeof buildQRCodeSVGString === "function" ? buildQRCodeSVGString(qrUrl, 118) : "";
            if (svgStr) {
              const qbox = el("div", hub, "qr-box");
              const qimg = el("img", qbox, "qr-img");
              qimg.alt = "WebDAV 地址二维码";
              qimg.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svgStr);
              const qmeta = el("div", qbox, "qr-meta");
              el("strong", qmeta, "", "📱 离线扫码快捷获取 WebDAV 地址（零联网生成）");
              el("code", qmeta, "", qrUrl);
              el("span", qmeta, "", `用户名：${hi.username} · 密码请点上方「复制移动端配置」通过通用剪贴板安全传递（不写入二维码）。`);
            }
          }
        } else {
          const headLine=el("div",hub,"prog-head");
          el("span",headLine,"","一键接入 Mac 主主机（自动配置 WebDAV 并同步全部原文与译文）");
          el("span",headLine,"badge","Windows / 接收端");
          el("div",hub,"tip","在 Mac 文库桥的「全端直连」点击「复制 Windows 一键接入码」，粘贴到下方即可免手动填写地址和密码。");
          const joinRow=el("div",hub,"actions");
          const tokInput=el("input",joinRow);
          tokInput.type="text";
          tokInput.style.flex="1";
          tokInput.placeholder="粘贴 ZBHOST1. 开头的连接码";
          tokInput.value=tokenInputVal;
          tokInput.setAttribute("aria-label","Mac 主主机一键接入码");
          tokInput.addEventListener("input",()=>{tokenInputVal=tokInput.value;});
          button(joinRow,"一键接入并同步","apply-host-token","primary");
        }

        const cards=el("div",panel,"cards");
        function card(title,tag,lines){
          const c=el("div",cards,"card");
          const h=el("h4",c);el("span",h,"",title);el("span",h,"badge",tag);
          for(const [k,v,isCode] of lines){
            const p=el("p",c);
            el("strong",p,"",k+"：");
            el(isCode?"code":"span",p,"",v);
          }
        }
        const winAddr=hi.tailscale?.httpsReady && hi.httpsHost ? `HTTPS · ${hi.httpsHost}` : (hi.httpHost ? `HTTP · ${hi.httpHost}` : wd.display);
        const iosAddr=hi.tailscale?.httpsReady && hi.httpsHost ? `HTTPS · ${hi.httpsHost}` : (hi.httpsHost ? `开启 Serve 后填 HTTPS · ${hi.httpsHost}` : "需 HTTPS（Tailscale Serve 或坚果云）");
        card("Mac 主主机","发布端",[
          ["角色","全量保留 PDF 与 AI4Paper 双语/汉英译文，发布签名插件清单"],
          ["本机 WebDAV",wd.display,true],
          ["入库进度",st?`${st.storedPDFs}/${st.totalPDFs} 份 PDF 可同步 (${st.syncablePct}%)`:"切到「文献与翻译」查看"]
        ]);
        card("Windows 电脑","接收端",[
          ["一键接入","安装同一份 XPI，粘贴 Mac 接入码自动配 WebDAV + 输入 16 位配对码同步插件"],
          ["直连地址",winAddr,true],
          ["用户名",hi.username,true]
        ]);
        card("iPad / iPhone","官方 Zotero App",[
          ["安装方式","App Store 安装官方 Zotero（登录同一 Zotero 账号 + 开启 Tailscale）"],
          ["HTTPS 地址",iosAddr,true],
          ["快捷填入","在 Mac 点「复制移动端配置」，用苹果通用剪贴板直接粘贴到手机/iPad"]
        ]);
        card("Android 手机/平板","官方 Zotero App",[
          ["安装方式","安装官方 Zotero Android App，登录同一账号并开启 Tailscale"],
          ["直连地址",winAddr,true],
          ["同步内容","全部已入库原文 PDF、AI4Paper 双语/汉英翻译版与双向批注"]
        ]);
        const devAct=el("div",panel,"lib-actions");
        button(devAct,"深度验证 WebDAV","verify-dav");
        button(devAct,"立即同步文库","sync-now");
        button(devAct,"去处理外链 PDF","library");
      } else {
        const search=el("input",bar);
        search.type="search";search.placeholder="搜索插件";search.value=query;
        search.setAttribute("aria-label","搜索插件名称或 ID");
        const selecting=view==="select", comparing=view==="preview";
        if(selecting) el("div",panel,"tip","取消勾选的插件及其设置将跳过同步。更改仅限本机，下次检查生效，不会卸载插件。");
        if(comparing) el("div",panel,error?"note warn":"tip",error||"已验证第 "+preview?.rev+" 版清单 · 本机版本 → 发布端版本。安装时再核对兼容性。");
        const list=el("div",panel,"list");
        function filter(){
          list.replaceChildren();
          const source=comparing?(preview?.rows||[]):addons;
          const shown=source.filter(a=>(a.name+" "+a.id).toLowerCase().includes(query.trim().toLowerCase()));
          heading.textContent=shown.length+" 项";
          if(!shown.length && !error) el("div",list,"row sub",query?"没有匹配的插件":comparing?"发布端暂无插件":"未检测到第三方插件");
          for(const a of shown){
            const row=el("div",list,"row");
            if(selecting||comparing) {
              const checkBox=el("input",row,"check");
              checkBox.type="checkbox";
              checkBox.setAttribute("aria-label","同步 "+safe(a.name));
              checkBox.checked=!exclusion(a,skip);
              checkBox.disabled=!!exclusion(a,new Set());
              checkBox.addEventListener("change",async()=>{
                if(busy){checkBox.checked=!checkBox.checked;return;}
                const top=list.scrollTop;
                try{
                  updateSelection(a.id,checkBox.checked);
                  await draw();
                  const newList=panel.querySelector(".list");
                  if(newList)newList.scrollTop=top;
                }catch(e){checkBox.checked=!checkBox.checked;note.textContent=safe(e.message);}
              });
            }
            el("b",row,"",safe(a.name)).title=a.id;
            el("span",row,"ver",safe(a.detail || a.version));
            const reason=exclusion(a,skip);
            el("span",row,reason || (!comparing && !a.isActive)?"state inactive":"state",
              reason || a.status || (a.isActive?"已启用":"已停用"));
          }
        }
        filter();
        search.addEventListener("input",()=>{query=search.value;filter();});
      }

      const footer=el("footer",panel);
      const tools=el("div",footer,"actions");
      button(tools,"本机自检","test");
      button(tools,"验证 WebDAV","verify-dav");
      button(tools,"快照备份","backup-db");
      button(tools,"账户与同步","account");
      button(tools,"插件设置","settings");
      if(majorVersion()<=10||addons.some(a=>a.id===NUT))
        button(tools,addons.some(a=>a.id===NUT)?"检测坚果云":"安装坚果云","nut");
      if(s.role==="get") button(footer,"解除配对","forget","danger");
      else if(majorVersion()>=11) el("span",footer,"sub","坚果云请用原生 WebDAV");
      panel.focus();
    }catch(e){
      if(closed) return;
      panel.replaceChildren();
      el("div",panel,"note warn","读取状态失败 · "+safe(e.message||e));
      button(panel,"关闭","close");
    }
  }
  const refresh=setInterval(()=>{
    if(!closed && !pending && !busy && cachedLast!==last && root.activeElement?.localName!=="input") void draw();
  },2000);
  livePanels.set(win,close);
  return draw();
}

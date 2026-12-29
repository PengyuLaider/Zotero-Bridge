// Packed after bootstrap.js. No remote content or inline event handlers.
const livePanels=new Map();
const bridgeCSS=`
:host{all:initial;position:fixed;inset:0;display:grid;place-items:center;z-index:2147483646;background:#071e2866;color-scheme:light dark}
*{box-sizing:border-box}
.box{--bg:#fff;--ink:#132e31;--sub:#51696b;--line:#dde7e5;--tint:#eef6f4;--accent:#08665e;--warn:#9a4308;
 width:min(708px,95vw);max-height:92vh;overflow:auto;border-radius:20px;background:var(--bg);color:var(--ink);
 font:14px/1.55 system-ui,"Microsoft YaHei",sans-serif;box-shadow:0 22px 90px #071d294d;padding:25px;outline:none}
header,.row,.bar,footer,.info,.logo,.actions,.pair{display:flex;align-items:center;gap:10px}
header,.bar,.row,footer,.pair{justify-content:space-between}
header{margin:0 0 19px}.logo{font-weight:700;font-size:19px}.logo img{width:36px;height:36px}
button,input{font:inherit;color:inherit;border:1px solid var(--line);border-radius:9px;background:var(--bg);padding:7px 13px;min-height:35px}
button{cursor:pointer;font-weight:550}button:hover{background:var(--tint)}
button:focus-visible,input:focus{outline:3px solid #36b4a6;outline-offset:2px}
button.primary{background:#08665e;color:white;border-color:#08665e}button.primary:hover{background:#0d8177}
button:disabled{opacity:.54;cursor:default}.x{font-size:23px;line-height:1;border:0;background:transparent;padding:2px 9px}
small,.sub{font-size:12px;color:var(--sub);font-weight:400}
.hero{display:flex;justify-content:space-between;align-items:center;gap:15px;flex-wrap:wrap;
 padding:21px;border-radius:14px;color:white;background:linear-gradient(120deg,#083b40,#0c5954)}
.hero strong{font-size:22px;letter-spacing:.3px}.hero .explain{color:#cdede6;font-size:13px;margin-top:5px;max-width:330px}
.hero button{color:#083b40;background:#fff;border:0}.hero button:hover{background:#d8fff4}
.hero .alt{background:#ffffff0d;border:1px solid #91c2bd;color:white}.hero .alt:hover{background:#ffffff26}
.led{display:inline-block;width:9px;height:9px;border-radius:50%;background:#77e1bd;margin-right:10px;vertical-align:3px}.led.wait{background:#ffbd67}
.info{padding:16px 0;border-bottom:1px solid var(--line);align-items:stretch}
.info div{flex:1;padding-left:15px;border-left:1px solid var(--line);font-weight:600}
.info div:first-child{border:0;padding-left:3px}
small{display:block;margin-bottom:2px}
.pair{padding:10px 0;font-size:13px}.pair code{font:600 15px ui-monospace,monospace;letter-spacing:1px;color:var(--accent)}
.note{margin:10px 0 0;background:var(--tint);border-radius:9px;padding:10px 13px;font-size:13px;white-space:pre-wrap;max-height:92px;overflow:auto;overflow-wrap:anywhere}
.warn{color:var(--warn)}.bar{margin:18px 0 8px}.bar strong{font-size:16px}
input{width:175px;font-size:13px;min-width:0}
.list{max-height:218px;overflow:auto;scrollbar-width:thin}
.row{padding:10px 3px;border-top:1px solid var(--line);font-size:13px}
.row b{flex:1;overflow-wrap:anywhere;font-weight:550}
.row .ver{font:12px ui-monospace,monospace;color:var(--sub)}
.state{color:var(--accent);background:var(--tint);font-size:12px;border-radius:6px;padding:3px 8px}
.inactive{color:var(--sub)}footer,.actions{flex-wrap:wrap}
footer{border-top:1px solid var(--line);padding-top:15px;margin-top:8px}
footer button{font-size:13px}.danger{color:var(--warn)}
@media(max-width:540px){.box{padding:16px}.hero{padding:15px}.logo{font-size:16px}.info div{padding-left:6px;font-size:12px}.pair{flex-wrap:wrap}input{width:130px}.list{max-height:180px}}
@media(prefers-color-scheme:dark){.box{--bg:#162528;--ink:#ecf6f5;--sub:#adc1c1;--line:#36494a;--tint:#233a3a;--accent:#8de1d3;--warn:#ffba74}}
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
  function close(){
    closed=true;
    clearInterval(refresh);
    livePanels.delete(win);
    host.remove();
    previous?.focus?.();
  }
  function button(parent,label,action,cls="") {
    const b=el("button",parent,cls,label);
    b.setAttribute("data-action",action);
    b.type="button";
    b.addEventListener("click",async()=>{
      if(action==="close") return close();
      if(pending || busy) return;
      pending=true;
      panel.setAttribute("aria-busy","true");
      for(const node of panel.querySelectorAll("button:not(.x)")) node.disabled=true;
      b.textContent="正在处理…";
      try {await run(action,true);}
      finally {await draw();panel.removeAttribute("aria-busy");pending=false;}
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
      const dav=Zotero.Prefs.get("sync.storage.enabled") && Zotero.Prefs.get("sync.storage.protocol")==="webdav";
      const sync=Zotero.Prefs.get("sync.autoSync");
      const readyNow=active && !s.paused && !s.retry && dav && sync && !last.startsWith("未完成");
      panel.replaceChildren();
      const header=el("header",panel), logo=el("div",header,"logo");
      const img=el("img",logo);img.src=bridgeRoot+"icon-96.png";img.alt="";
      el("span",logo,"","文库桥");el("span",logo,"sub","Zotero Bridge");
      button(header,"×","close","x").setAttribute("aria-label","关闭面板");
      const hero=el("div",panel,"hero"), caption=el("div",hero);
      const line=el("div",caption);
      el("i",line,"led"+(readyNow?"":" wait"));
      el("strong",line,"",!active?"选择这台电脑的角色":(send?"发布端":"接收端")+" · "+
        (s.paused?"已暂停":!dav?"请检查 WebDAV":!sync?"文库手动同步":s.retry?"等待重试":last.startsWith("未完成")?"检查未完成":"自动检查已开启"));
      el("div",caption,"explain",!active?"只选一台发布端，其他电脑从它接收插件。":
        s.paused?"已暂停插件检查，文库仍按 Zotero 设置同步。":
        (send?"向已配对的电脑分发插件":"从已信任的电脑接收插件")+" · 每 5 分钟检查一次");
      const controls=el("div",hero,"actions");
      if(!active) {button(controls,"设为发布端","send");button(controls,"配对接收端","get","alt");}
      else {if(!s.paused)button(controls,"立即检查","now");button(controls,s.paused?"恢复检查":"暂停","pause","alt");}
      const info=el("div",panel,"info");
      function metric(label,value){const part=el("div",info);el("small",part,"",label);el("span",part,"",value);}
      metric("附件服务",dav?"WebDAV 已配置":"待配置");
      metric("本机下载",Zotero.Prefs.get(MODE)==="on-sync"?"同步时下载":"按需下载");
      metric("插件清单",s.rev?"第 "+s.rev+" 版":"尚未建立");
      if(code){
        const pair=el("div",panel,"pair");el("span",pair,"sub",send?"发布端配对码":"已信任的发布端");
        el("code",pair,"",code);
      }
      cachedLast=last;
      const note=el("div",panel,"note"+(last.startsWith("未完成") || s.retry?" warn":""),last==="尚未检查"?
        (active?"等待本次检查。可以手动检查插件同步。":"建议先运行本机自检，再在 Zotero 设置中验证 WebDAV。"):last);
      note.setAttribute("role","status");
      const bar=el("div",panel,"bar"), heading=el("strong",bar);
      const search=el("input",bar);
      search.type="search";search.placeholder="搜索插件";search.value=query;
      search.setAttribute("aria-label","搜索插件名称或 ID");
      const list=el("div",panel,"list");
      function filter(){
        list.replaceChildren();
        const shown=addons.filter(a=>(a.name+" "+a.id).toLowerCase().includes(query.trim().toLowerCase()));
        heading.textContent="本机插件  ·  "+shown.length;
        if(!shown.length) el("div",list,"row sub",query?"没有匹配的插件":"未检测到第三方插件");
        for(const a of shown){
          const row=el("div",list,"row");
          el("b",row,"",safe(a.name)).title=a.id;
          el("span",row,"ver",safe(a.version));
          el("span",row,a.isActive?"state":"state inactive",a.isActive?"已启用":"已停用");
        }
      }
      filter();
      search.addEventListener("input",()=>{query=search.value;filter();});
      const footer=el("footer",panel);
      const tools=el("div",footer,"actions");
      button(tools,"本机自检","test");
      button(tools,addons.some(a=>a.id===NUT)?"检测坚果云":"安装坚果云","nut");
      if(s.role==="get") button(footer,"解除配对","forget","danger");
      else el("span",footer,"sub","文库桥 "+bridgeVersion+" · Zotero "+hostVersion());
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

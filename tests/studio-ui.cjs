const fs=require("node:fs"),assert=require("node:assert/strict"),{chromium}=require("../vendor/playwright-core");
(async()=>{
const browser=await chromium.launch({executablePath:process.env.PSB_BROWSER||(process.platform==="win32"?"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe":"/usr/bin/chromium"),headless:true,args:["--disable-background-networking"]});
try{
const page=await browser.newPage({viewport:{width:380,height:700}});
const errors=[];page.on("pageerror",e=>errors.push(e.stack));
await page.route("**/*",r=>["tokens.css","themes.css","shader-native.png","shader-atlas.png"].includes(new URL(r.request().url()).pathname.slice(1))?r.fulfill({path:"panel"+new URL(r.request().url()).pathname}):r.request().url()==="https://example.invalid/"?r.fulfill({contentType:"text/html",body:fs.readFileSync("panel/index.html","utf8").replace(/<script src=.*?<\/script>/g,"")}):r.abort());
await page.goto("https://example.invalid/");
await page.evaluate(()=>{
const files=new Map();
const mods={path:{join:(...v)=>v.join("/"),basename:v=>v.split("/").at(-1),extname:v=>v.slice(v.lastIndexOf("."))},buffer:{Buffer:Uint8Array},process:{env:{APPDATA:"app"}},fs:{
existsSync:f=>files.has(f),mkdirSync(){},writeFileSync:(f,s)=>files.set(f,s),renameSync:(f,t)=>{files.set(t,files.get(f));files.delete(f)},readFileSync:f=>files.get(f),readdirSync:()=>[]}};
window.cep_node={require:k=>mods[k]};window.__adobe_cep__={getSystemPath:()=>"ext",getHostEnvironment:()=>"{}",evalScript:(s,cb)=>cb(s.includes('"matchOptions"')?"OK|12|13|target|14,background":"OK|27.6|12|100|100|test")};window.mockFiles=files;
});
for(const f of ["elements.js","main.js","pixels.js","studio.js"])await page.addScriptTag({content:fs.readFileSync("panel/"+f,"utf8")});
assert.deepEqual(errors,[]);
await page.evaluate(async()=>{
    selectTab("connection");revealField("exchangePath");
    await new Promise(r=>setTimeout(r,200));
    const root="D:\\PS Bridge Exchange";
    folder=new Entry(root);preferences.setItem(folderKey,root);
    disk.statSync=()=>({isDirectory:()=>true});
    disk.realpathSync=f=>f;
    path.relative=(a,b)=>b.slice(a.length);path.isAbsolute=f=>/^\w:/.test(f);
    const names=["1.png","2.png","3.png","4.png","input.json","bridge.log"];
    disk.promises={stat:async()=>({mtimeMs:4}),readdir:async()=>names.map(name=>({name,isFile:()=>true}))};
    const original=cep_node.require;
    cep_node.require=k=>k==="url"?{pathToFileURL:f=>({href:"data:image/svg+xml,"+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="192" height="120"><rect width="192" height="120" fill="#dfedff"/><circle cx="92" cy="60" r="28" fill="#809fec"/></svg>')})}:original(k);
    await refreshExchange("results",true);
    if($("exchangeCount").textContent!=="4 张成图")throw Error("wrong image count");
    $("exchangeCard").scrollIntoView();
});
await page.waitForTimeout(500);
for(const width of [320,380,600]){
    await page.setViewportSize({width,height:780});
    const card=page.locator("#exchangeCard");
    assert.ok(await card.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
    assert.equal(await page.locator("#exchangeList").count(),0);
    assert.equal(await page.locator("#exchangeThumbs img").count(),4);
    if(process.env.PS_BRIDGE_TEST_PREVIEW&&width===380)await card.screenshot({path:process.env.PS_BRIDGE_TEST_PREVIEW,animations:"disabled"});
}
await page.setViewportSize({width:380,height:700});
await page.evaluate(()=>{selectTab("generate");$("exchangeThumbs").replaceChildren()});
for(const id of ["findPreset","matchTool","layouts","workflow","chat","manyDocs","zones"]){
 await page.evaluate(id=>document.getElementById(id).click(),id);
 await page.waitForTimeout(120);
 assert.deepEqual(errors,[]);
 assert.equal(await page.locator("#studioDialog").evaluate(d=>d.open),true,id);
 if(id==="findPreset"){await page.locator("#studioBody input").first().fill("bjzwql");assert.match(await page.locator("#studioBody").innerText(),/背景净化/)}
 if(id==="layouts"){
    await page.evaluate(()=>{$("prompt").value="test prompt"});
    await page.getByRole("button",{name:"保存当前布局"}).first().click();
    assert.equal(await page.locator("#studioNote").textContent(),"");
    await page.getByRole("button",{name:"切换",exact:true}).first().click({timeout:1500});
    assert.equal(await page.locator("#prompt").inputValue(),"test prompt");
    continue;
 }
 if(id==="matchTool"){assert.equal(await page.locator("#studioBody select").nth(1).locator("option").count(),11);await page.getByRole("button",{name:"预览",exact:true}).click();await page.getByText("确认生成副本").click()}
 else await page.locator("#studioClose").click();
}
await page.evaluate(async()=>{
    const original=host,originalLoad=loadLocalImage,req=node.require,originalDir=disk.mkdtempSync;
    const plans=[];
    const wait=()=>new Promise(r=>setTimeout(r,45));
    const sample=document.createElement("canvas");sample.width=320;sample.height=430;
    const g=sample.getContext("2d");
    g.fillStyle="#ddd";g.fillRect(0,0,320,430);
    for(let i=0;i<70;i++){g.fillStyle="hsl("+i*32+",80%,40%)";g.fillRect(80+(i*131%170),20+(i*41%380),13,20)}
    const image=new Image();image.src=sample.toDataURL();await image.decode();
    node.require=k=>k==="os"?{tmpdir:()=>"tmp"}:req(k);
    disk.mkdtempSync=()=>"scratch";disk.lstatSync=()=>({isDirectory:()=>true});disk.rmdirSync=()=>{};
    loadLocalImage=async()=>image;
    host=async(method,args)=>{
        if(method==="previewMatch"){plans.push(args);return "overlay"}
        if(["studioSample","finishMatch"].includes(method))return "";
        return original(method,args);
    };
    try{
        for(const method of ["subject","anchors"]){
            $("matchTool").click();await wait();
            const mode=$("studioBody").querySelectorAll("select")[1];
            mode.value=method;mode.dispatchEvent(new Event("change"));
            const click=async label=>{const b=[...$("studioBody").querySelectorAll("button")].find(b=>b.textContent===label);
                if(!b||b.hidden)throw Error(label+" unavailable "+$("studioNote").textContent);b.click();await wait()};
            await click("预览");
            if(method==="anchors"){
                const c=$("studioBody").querySelector("canvas");
                if(!c)throw Error("anchor canvas "+$("studioNote").textContent);
                const r=c.getBoundingClientRect();
                for(const [x,y] of [[.4,.2],[.5,.7],[.45,.2],[.55,.7]]){
                    c.dispatchEvent(new MouseEvent("click",{clientX:r.left+r.width*x,clientY:r.top+r.height*y}));
                }
                await click("预览");
            }
            await click("确认生成副本");
        }
        if(plans.length!==2||plans.some(p=>p[3]!=="subject")||Math.abs(plans[1][5].dx-.05)>.01)throw Error("subject plan mismatch");
    }finally{node.require=req;loadLocalImage=originalLoad;host=original;disk.mkdtempSync=originalDir}
});
console.log("PASS subject alignment and two-point preview/confirm in the CEP UI");
await page.evaluate(async()=>{
const j=new Entry("mock");folder=new Entry("root");preferences.setItem(folderKey,"root");disk.statSync=()=>({isDirectory:()=>true});
const s=window.PSStudio;running={};
 const check=(ok,msg)=>{if(!ok)throw Error(msg)};
 const wait=()=>new Promise(r=>setTimeout(r,55));
 const click=async label=>{
    const b=[...$("studioBody").querySelectorAll("button")].find(b=>b.textContent===label);
    if(!b)throw Error("No "+label);
    b.click();await wait();
 };
 const before=checkBridge,originalWrite=disk.writeFileSync;
 const sent=[];window.confirm=()=>true;
 checkBridge=async()=>({studio:1,independentChat:true});
 const req=window.cep_node.require;
 window.cep_node.require=k=>k==="crypto"?{randomBytes:()=>({toString:()=>String(sent.length+1)})}:req(k);
 disk.writeFileSync=(p,v)=>{
   originalWrite(p,v);
   if(p.endsWith("/ready")){
     const d=p.slice(0,-5);sent.push(JSON.parse(mockFiles.get(d+"task.json")));
     originalWrite(d+"status.json",JSON.stringify({stage:"done",optimizedPrompt:"修改稿"+sent.length}));
   }
 };
 const prompt=$("prompt");
 let accidental=0;
 const intercept=e=>{e.stopImmediatePropagation();accidental++};
 $("run").addEventListener("click",intercept,true);
 prompt.dispatchEvent(new CompositionEvent("compositionstart",{bubbles:true}));
 prompt.dispatchEvent(new KeyboardEvent("keydown",{bubbles:true,key:"Enter",ctrlKey:true}));
 prompt.dispatchEvent(new CompositionEvent("compositionend",{bubbles:true,data:"中文"}));
 $("run").removeEventListener("click",intercept,true);
 check(!accidental,"IME submit");
 resolutionCapabilities.languageModels={deepseek:["test-model-A","test-model-B"]};
 $("optimizeProvider").value="deepseek";
 $("chat").click();await wait();
 const edit=()=>document.querySelector("#studioBody .chat-input");
 const model=document.querySelector('[aria-label="语言模型"]');model.value="test-model-B";
 edit().value="只去掉路人";await click("发送");
 check(sent[0]?.languageModel==="test-model-B","model "+$("studioNote").textContent);
 edit().value="保留树木";await click("发送");
 check(sent.length===2&&sent[1].prompt.includes("修改稿1")&&sent[1].prompt.includes("保留树木"),"follow up");
 await click("新建对话");edit().value="绘制星空";await click("发送");
 check(sent.length===3&&sent[2].prompt==="用户：绘制星空"&&new Set(sent.map(t=>t.id)).size===3,"chat isolation");
 await click("回填提示词");check(prompt.value==="修改稿3","prompt refill");
 $("workflow").click();await wait();await click("载入主提示词");
 const stage=$("studioBody").querySelector(".batch-step textarea");check(stage.value===prompt.value,"batch input");
 stage.value="分步精修";await click("回填提示词");check(prompt.value==="分步精修","batch refill");
 $("studioClose").click();$("manyDocs").click();await wait();$("studioBody").querySelector("textarea").value="多文档回填";
 await click("回填提示词");check(prompt.value==="多文档回填","docs refill");$("studioClose").click();
 check(!$("exchangeList"),"duplicate file listing");
 // Submit through the real history and task handlers, with only the host and service simulated.
 checkBridge=async()=>({studio:1,apiProviders:true,promptOptimization:true,protocol:2});
 const submission=generateTask(true,"","mix-1");
 const confirmed=submission.then(()=>false,err=>{throw err});
 if(await Promise.race([confirmed,wait().then(()=>true)])){
    check($("inputPreview").open,"optimization preview");
    $("inputPreviewConfirm").click();
 }
 await submission;
 check(sent[3]?.kind==="optimize" && prompt.value==="修改稿4","studio optimization refill");
 $("compareText").click();
 check($("studioBody").textContent.includes("修改稿4"),"studio optimization history");
 $("studioClose").click();running={};
 window.cep_node.require=req;disk.writeFileSync=originalWrite;checkBridge=before;mockFiles.clear();
let err="";try{await s.prepare({job:j,images:[],referenceFiles:[],attachments:[],provider:"runninghub",bridge:{studio:1},optimizing:false,prompt:"test"})}catch(e){err=e.message}
if(err)throw Error(err);
let rejected=false;
try{await s.prepare({job:j,images:Array(15).fill({}),provider:"runninghub",bridge:{studio:1}})}catch(e){rejected=e.message.includes("14")}
if(!rejected||mockFiles.has("mock/ready"))throw Error("RunningHub preflight");
$("locked").value="清空背景";window.confirm=()=>false;
if(s.applyOptimization("清空背景","仅清杂"))throw Error("missing prompt protection");
$("compareText").click();if(!$("studioBody").textContent.includes("遗漏"))throw Error("missing diff");
$("studioClose").click();
$("depth").value="悬浮";$("copies").value="3";$("avoid").value="脸";
const cfg=await s.prepare({job:j,images:[],provider:"codex",bridge:{studio:1},optimizing:true,action:"characterComposite",characterWriting:true,prompt:""});
if(!cfg.composition.includes("悬浮")||!cfg.composition.includes("3")||!cfg.composition.includes("脸"))throw Error("role");
 $("roleName").value="角色一";$("halfComposite").checked=true;
 const ctx=s.snapshot({id:12},"test");
 s.applyOptimization("原词","清空背景",ctx);
 $("roleName").value="角色二";$("halfComposite").checked=false;
 $("compareText").click();[...$("studioBody").querySelectorAll("button")].find(b=>b.textContent==="撤销并恢复原词").click();
 await new Promise(r=>setTimeout(r,100));
 if($("roleName").value!=="角色一"||!$("halfComposite").checked||$("prompt").value!=="原词")throw Error("R11 undo");
 $("togglePromptVersion").click();await new Promise(r=>setTimeout(r,80));
 if($("prompt").value!=="清空背景")throw Error("switch optimized version");
 $("togglePromptVersion").click();await new Promise(r=>setTimeout(r,80));
 if($("prompt").value!=="原词")throw Error("switch original version");

 const c=document.createElement("canvas");c.width=7680;c.height=4320;
 const draw=c.getContext("2d");draw.fillStyle="#838383";draw.fillRect(0,0,c.width,c.height);
 const original=await createImageBitmap(c);draw.fillStyle="#acacac";draw.fillRect(0,0,1030,1030);
 const mask=new Uint8Array(768*432).fill(1);
 $("autoPlacementMask").checked=true;$("placementMaskMode").value="auto";
 const writes=new Map();
 disk.unlinkSync=f=>mockFiles.delete(f);
 const oldWrite=disk.writeFileSync;disk.writeFileSync=(f,v)=>{writes.set(f,v);mockFiles.set(f,v)};
 const oldHost=host;
 host=async(method,args)=>{if(method!=="placeElements")throw Error(method);return "1|12|99|synthetic||balanced|0"};
 $("elementDialog").showModal();
 try{
  const rec=await placeElementRegions({job:j,task:{kind:"layer",id:"synthetic",provider:"offline",documentId:12}},
    {result:c,w:7680,h:4320,aw:768,ah:432,mask,low:9,original,sx:0,sy:0,sw:7680,sh:4320},
    [{x1:0,y1:0,x2:103,y2:103,name:"test"}]);
  if(rec.layerId!==99)throw Error("receipt");
  const img=await createImageBitmap(new Blob([writes.get("mock/element-1-mask.png")]));
  const d=document.createElement("canvas");d.width=d.height=1030;const g=d.getContext("2d");g.drawImage(img,0,0);
  if(img.width!==1030||[511,512,1023,1024].some(x=>g.getImageData(x,x,1,1).data[0]!==255))throw Error("R14 seam");
  if(mockFiles.has("mock/element-1-mask.png"))throw Error("mask cleanup");
  img.close();
 }finally{original.close();c.width=0;$("elementDialog").close();host=oldHost;disk.writeFileSync=oldWrite}

const batch={};await s.enqueue(j,{kind:"text",studioCount:1},batch);
if(!batch.accepted||!JSON.parse(mockFiles.get("mock/task.json")).autoPlace)throw Error("queue");
let seq=0;window.cep_node.require=key=>({randomBytes:()=>({toString:()=>String(++seq)})});
for(const studioCount of [2,4,7]){
    mockFiles.clear();
    await s.enqueue(j,{kind:"text",studioCount},{});
    const list=[...mockFiles].filter(x=>x[0].endsWith("task.json")).map(x=>JSON.parse(x[1]));
    if(list.length!==studioCount||list.some(x=>!x.autoPlace)||[...mockFiles.keys()].filter(k=>k.endsWith("/ready")).length!==studioCount)throw Error("batch");
}

});
assert.deepEqual(errors,[]);console.log("PASS IME guard, selected language model, independent chat, batch refill, 8K tiling, full CEP scripts with offline host, search, match, layouts, workflow, chat, documents, zones, single queued task");
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

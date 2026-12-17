const fs=require("node:fs"),assert=require("node:assert/strict"),{chromium}=require("../vendor/playwright-core");
(async()=>{
const browser=await chromium.launch({executablePath:"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",headless:true,args:["--disable-background-networking"]});
try{
const page=await browser.newPage({viewport:{width:380,height:700}});
const errors=[];page.on("pageerror",e=>errors.push(e.stack));
await page.route("**/*",r=>r.request().url()==="https://example.invalid/"?r.fulfill({contentType:"text/html",body:fs.readFileSync("panel/index.html","utf8").replace(/<script src=.*?<\/script>/g,"")}):r.abort());
await page.goto("https://example.invalid/");
await page.evaluate(()=>{
const files=new Map();
const mods={path:{join:(...v)=>v.join("/"),basename:v=>v.split("/").at(-1),extname:v=>v.slice(v.lastIndexOf("."))},buffer:{Buffer:Uint8Array},process:{env:{APPDATA:"app"}},fs:{
existsSync:f=>files.has(f),mkdirSync(){},writeFileSync:(f,s)=>files.set(f,s),renameSync:(f,t)=>{files.set(t,files.get(f));files.delete(f)},readFileSync:f=>files.get(f),readdirSync:()=>[]}};
window.cep_node={require:k=>mods[k]};window.__adobe_cep__={getSystemPath:()=>"ext",getHostEnvironment:()=>"{}",evalScript:(s,cb)=>cb(s.includes('"matchOptions"')?"OK|12|13|target|14,background":"OK|27.6|12|100|100|test")};window.mockFiles=files;
});
for(const f of ["elements.js","main.js","pixels.js","studio.js"])await page.addScriptTag({content:fs.readFileSync("panel/"+f,"utf8")});
assert.deepEqual(errors,[]);
for(const id of ["findPreset","matchTool","layouts","workflow","chat","manyDocs","zones"]){
 await page.evaluate(id=>document.getElementById(id).click(),id);
 await page.waitForTimeout(120);
 assert.deepEqual(errors,[]);
 assert.equal(await page.locator("#studioDialog").evaluate(d=>d.open),true,id);
 if(id==="findPreset"){await page.locator("#studioBody input").first().fill("bjzwql");assert.match(await page.locator("#studioBody").innerText(),/背景杂物清理/)}
 if(id==="layouts"){
    await page.evaluate(()=>{$("prompt").value="test prompt"});
    await page.getByRole("button",{name:"保存当前布局"}).first().click();
    assert.equal(await page.locator("#studioNote").textContent(),"");
    await page.getByRole("button",{name:"切换",exact:true}).first().click({timeout:1500});
    assert.equal(await page.locator("#prompt").inputValue(),"test prompt");
    continue;
 }
 if(id==="matchTool"){await page.getByRole("button",{name:"预览",exact:true}).click();await page.getByText("确认生成副本").click()}
 else await page.locator("#studioClose").click();
}
await page.evaluate(async()=>{
const j=new Entry("mock");folder=new Entry("root");preferences.setItem(folderKey,"root");disk.statSync=()=>({isDirectory:()=>true});
const s=window.PSStudio;running={};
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
const batch={};await s.enqueue(j,{kind:"text",studioCount:1},batch);
if(!batch.accepted||!JSON.parse(mockFiles.get("mock/task.json")).autoPlace)throw Error("queue");
let seq=0;window.cep_node.require=key=>({randomBytes:()=>({toString:()=>String(++seq)})});
for(const studioCount of [2,4]){
    mockFiles.clear();
    await s.enqueue(j,{kind:"text",studioCount},{});
    const list=[...mockFiles].filter(x=>x[0].endsWith("task.json")).map(x=>JSON.parse(x[1]));
    if(list.length!==studioCount||list.some(x=>x.autoPlace)||[...mockFiles.keys()].filter(k=>k.endsWith("/ready")).length!==studioCount)throw Error("batch");
}

});
assert.deepEqual(errors,[]);console.log("PASS full CEP scripts with offline host, search, match, layouts, workflow, chat, documents, zones, single queued task");
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

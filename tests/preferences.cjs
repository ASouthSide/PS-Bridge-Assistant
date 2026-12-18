// Full panel scripts in Edge, with a private synthetic CEP profile. No user data or network.
const assert=require("node:assert/strict"),fs=require("node:fs"),{chromium}=require("../vendor/playwright-core");
const files=["elements.js","main.js","pixels.js","studio.js"].map(name=>fs.readFileSync("panel/"+name,"utf8"));
const profile="app/PS-GPT-Bridge/",primary=profile+"panel-settings.json",mirror=profile+"panel-settings.backup.json";
const draftKey="ps-gpt-panel-draft-v2",tab="ps-gpt-tab",data="ps-gpt-studio-1",journal="ps-bridge-pending-v1";
const original="保留原图明暗\n仅清理背景 🌙",sample={
    [draftKey]:JSON.stringify({prompt:original,roleName:"保留角色",kind:"mix-3",halfComposite:true,referencePaths:[]}),
    [tab]:"connection",[data]:JSON.stringify({inputFit:"square",stampChart:true}),
    "ps-gpt-imageProvider":"gemini","ps-gpt-folder-v1":"root"
};
const stale={...sample,[draftKey]:JSON.stringify({prompt:"",roleName:"",halfComposite:false}),[tab]:"generate",[data]:"{}"};
(async()=>{
const browser=await chromium.launch({executablePath:"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",headless:true,args:["--disable-background-networking"]});
try{
 const page=await browser.newPage(),errors=[];
 page.on("pageerror",e=>errors.push(e.message));
 const html=fs.readFileSync("panel/index.html","utf8").replace(/<script src=.*?<\/script>/g,"");
 await page.route("**/*",r=>r.request().url()==="https://example.invalid/"?r.fulfill({contentType:"text/html",body:html}):r.abort());
 async function boot(disk,store,blocked=false){
    await page.goto("https://example.invalid/");
    await page.evaluate(({disk,store,blocked})=>{
        localStorage.clear();Object.entries(store).forEach(([k,v])=>localStorage.setItem(k,v));
        window.testDisk=disk; window.blocked=blocked;
        const mods={fs:{
            existsSync:p=>p in disk,readFileSync:p=>disk[p],mkdirSync(){},statSync:()=>({isDirectory:()=>true}),
            writeFileSync:(p,v)=>{if(window.blocked)throw Error("busy");disk[p]=v;},
            renameSync:(p,q)=>{disk[q]=disk[p];delete disk[p]},unlinkSync:p=>delete disk[p],readdirSync:()=>[]
        },path:{join:(...s)=>s.join("/"),extname:()=>".png",isAbsolute:p=>typeof p==="string"&&p.length>0,parse:()=>({root:"D:/"}),dirname:p=>p.substring(0,Math.max(0,p.lastIndexOf("/"))),basename:p=>p.split("/").pop()},
        process:{env:{APPDATA:"app"}},buffer:{Buffer:Uint8Array}};
        window.cep_node={require:k=>mods[k]};
        window.__adobe_cep__={getSystemPath:()=>"ext",getHostEnvironment:()=>"{}",evalScript:(s,cb)=>cb("OK|27.6|12|100|100|test")};
    },{disk,store,blocked});
    for(const content of files)await page.addScriptTag({content});
    assert.deepEqual(errors,[]);
 }
 const snapshot=()=>page.evaluate(()=>[testDisk,{...localStorage}]);
 const prompt=()=>page.locator("#prompt").inputValue();
 const exit=()=>page.evaluate(()=>window.dispatchEvent(new Event("pagehide")));
 await boot({[primary]:JSON.stringify(sample)},stale);
 assert.equal(await prompt(),original);assert.equal(await page.locator("#roleName").inputValue(),"保留角色");
 assert.equal(await page.isChecked("#halfComposite"),true);assert.equal(await page.isChecked("#stampChart"),true);
 assert.equal(await page.locator("#inputFit").inputValue(),"square");
 assert.equal(await page.getAttribute("#tab-connection","aria-selected"),"true");
 await page.evaluate(()=>{ $("prompt").value="";window.dispatchEvent(new Event("pagehide")); });
 let [disk,store]=await snapshot();
 assert.equal(JSON.parse(JSON.parse(disk[primary])[draftKey]).prompt,original);
 assert.equal(store[tab],"connection");
 await boot(disk,{});
 assert.equal(await prompt(),original);
 console.log("PASS stale CEP cache, empty cache, settings, tab, hidden empty form");
 const edit="新的中文提示词 🪄";
 [disk,store]=await page.evaluate(txt=>{
     $("prompt").value=txt;
     $("prompt").dispatchEvent(new Event("input",{bubbles:true}));
     return [testDisk,{...localStorage}];
 },edit);
 assert.ok(store[journal]);
 await boot(disk,store);
 assert.equal(await prompt(),edit);
 await page.evaluate(()=>{const field=$("prompt");field.dispatchEvent(new CompositionEvent("compositionstart",{bubbles:true}));field.value="";field.dispatchEvent(new InputEvent("input",{bubbles:true,isComposing:true}));window.dispatchEvent(new Event("pagehide"));});
 [disk,store]=await snapshot();assert.equal(JSON.parse(JSON.parse(disk[primary])[draftKey]).prompt,edit);
 await page.evaluate(()=>{const f=$("prompt");f.value="中文已提交";f.dispatchEvent(new CompositionEvent("compositionend",{bubbles:true,data:f.value}))});
 await exit();[disk,store]=await snapshot();assert.equal(JSON.parse(JSON.parse(disk[primary])[draftKey]).prompt,"中文已提交");
 disk[primary]="{";
 await boot(disk,stale);assert.equal(await prompt(),"中文已提交");
 await page.evaluate(()=>$("clearPrompt").click());
 [disk,store]=await snapshot();
 await boot(disk,sample);assert.equal(await prompt(),"");
 console.log("PASS interrupted write, Chinese IME, damaged primary, deliberate clear");
 await boot({[primary]:JSON.stringify(sample)},stale,true);
 await page.evaluate(txt=>{$("prompt").value=txt;$("prompt").dispatchEvent(new Event("input"));window.dispatchEvent(new Event("pagehide"))},edit);
 [disk,store]=await snapshot();assert.ok(store[journal]);
 await boot(disk,store);assert.equal(await prompt(),edit);
 await page.evaluate(({primary,draftKey})=>{
   const obj=JSON.parse(testDisk[primary]),d=JSON.parse(obj[draftKey]);
   obj[draftKey]=JSON.stringify({...d,prompt:"另一窗口的新输入"});testDisk[primary]=JSON.stringify(obj);
   $("roleName").value="另一个角色";$("roleName").dispatchEvent(new Event("change"));
 },{primary,draftKey});
 await exit();[disk,store]=await snapshot();
 const result=JSON.parse(JSON.parse(disk[primary])[draftKey]);
 assert.equal(result.prompt,"另一窗口的新输入");assert.equal(result.roleName,"另一个角色");
 await page.evaluate(()=>{$("roleName").value="第三个角色";$("roleName").dispatchEvent(new Event("change"))});
 await exit();[disk,store]=await snapshot();
 assert.equal(JSON.parse(JSON.parse(disk[primary])[draftKey]).prompt,"另一窗口的新输入");
 const pointer=profile+"exchange.txt",folderKey="ps-gpt-folder-v1";
 await boot({[primary]:JSON.stringify({...sample,[folderKey]:"D:/旧目录"}),[pointer]:"D:/Program Files/PS Bridge/Exchange"},stale);
 assert.equal(await page.evaluate(()=>preferences.getItem(folderKey)),"D:/Program Files/PS Bridge/Exchange");
 await page.evaluate(async p=>{testDisk[p]="D:/桌面修改";await reportPanelStatus()},pointer);
 assert.equal(await page.evaluate(()=>preferences.getItem(folderKey)),"D:/桌面修改");
 await page.evaluate(async()=>{window.cep={fs:{showOpenDialog:()=>({data:["D:/插件修改"]})}};await chooseExchange()});
 await exit();[disk,store]=await snapshot();assert.equal(disk[pointer],"D:/插件修改");assert.equal(await prompt(),original);
 await page.evaluate(async()=>{window.cep.fs.showOpenDialog=()=>({data:[]});await chooseExchange()});
 await page.evaluate(()=>{window.blocked=true;try{saveSharedDirectory("D:/只读")}catch(_){}window.blocked=false;});
 [disk,store]=await snapshot();assert.equal(disk[pointer],"D:/插件修改");
 await boot(disk,stale);assert.equal(await page.evaluate(()=>preferences.getItem(folderKey)),"D:/插件修改");
 assert.equal(await prompt(),original);
 console.log("PASS installer path overrides stale CEP path, desktop switch, panel switch, cancel, write failure, restart");
 await boot({[profile+"reset-panel-once"]:"1"},{...store,other:"safe"});
 assert.equal(await prompt(),"");assert.equal(await page.evaluate(()=>localStorage.other),"safe");
 await boot({},sample);assert.equal(await prompt(),original);
 await exit();[disk,store]=await snapshot();assert.ok(disk[primary]&&disk[mirror]);
 assert.deepEqual(errors,[]);
 console.log("PASS locked profile, concurrent edits, opt-out reset, legacy cache import");
}finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});

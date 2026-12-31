const fs=require("node:fs"),assert=require("node:assert/strict"),{chromium}=require("../vendor/playwright-core");
(async()=>{
const browser=await chromium.launch({executablePath:process.env.PSB_BROWSER||(process.platform==="win32"?"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe":"/usr/bin/chromium"),headless:true,args:["--disable-background-networking",...(process.env.SHADER?["--use-angle=swiftshader","--enable-unsafe-swiftshader"]:[])]});
try{
const page=await browser.newPage({viewport:{width:380,height:700}});
page.setDefaultTimeout(4500);
const errors=[];page.on("pageerror",e=>errors.push(e.stack));
await page.route("**/*",r=>["tokens.css","themes.css","shader-native.png","shader-atlas.png"].includes(new URL(r.request().url()).pathname.slice(1))?r.fulfill({path:"panel"+new URL(r.request().url()).pathname}):r.request().url()==="https://example.invalid/"?r.fulfill({contentType:"text/html",body:fs.readFileSync("panel/index.html","utf8").replace(/<script src=.*?<\/script>/g,"")}):r.abort());
await page.goto("https://example.invalid/");
await page.evaluate(()=>{
const files=new Map();
const mods={path:{join:(...v)=>v.join("/"),basename:v=>v.split("/").at(-1),extname:v=>v.slice(v.lastIndexOf("."))},buffer:{Buffer:Uint8Array},process:{env:{APPDATA:"app"}},fs:{
existsSync:f=>files.has(f),mkdirSync(){},writeFileSync:(f,s)=>files.set(f,s),renameSync:(f,t)=>{files.set(t,files.get(f));files.delete(f)},readFileSync:f=>files.get(f),readdirSync:()=>[]}};
window.cep_node={require:k=>mods[k]};window.__adobe_cep__={getSystemPath:()=>"ext",getHostEnvironment:()=>"{}",evalScript:(s,cb)=>cb(s.includes('"matchOptions"')?"OK|12|13|target|14,background":"OK|27.6|12|100|100|test")};window.mockFiles=files;
});
for(const f of ["elements.js","main.js","pixels.js","studio.js"])await page.addScriptTag({content:fs.readFileSync("panel/"+f,"utf8").replace("async function relight(){",m=>m+(process.env.LIGHTS?"const {scratch,sample}=window.testLights;":"")).replace("async function colorTrace(){",m=>m+(process.env.TRACE?"const {imgPick,scratch,sample,request}=window.mockTrace;":""))});
await page.waitForTimeout(500);
assert.deepEqual(errors,[]);
assert.equal(await page.locator("#glassSwitch").count(),0);
if(process.env.RUNPILL){
 for(const design of ["atlas","native"]){
    while(await page.getAttribute("html","data-design")!==design)await page.click("#themeSwitch");
    await page.waitForTimeout(400);
    const style=await page.locator("#run").evaluate(e=>{const b=getComputedStyle(e),i=getComputedStyle(e.querySelector("svg"));return {bg:b.backgroundColor,r:b.borderTopLeftRadius,h:e.offsetHeight,icon:i.backgroundColor,fill:i.fill,color:b.color,padding:i.padding}});
    assert.ok(parseFloat(style.r)>=style.h/2);
    assert.notEqual(style.bg,"rgba(0, 0, 0, 0)");
    assert.equal(style.icon,"rgba(0, 0, 0, 0)");
    assert.equal(style.fill,style.color);
    assert.equal(style.padding,"0px");
    if(process.env.PSB_SHOTS)await page.locator("#run").screenshot({path:process.env.PSB_SHOTS+"/run-pill-"+design+".png"});
 }
 assert.deepEqual(errors,[]);
 console.log("PASS matching filled pill and bare play triangle in both themes");
 return;
}
if(process.env.FIELDHELP){
 const help=page.locator(".field-help-title .section-help");
 for(const [i,key,expected] of [[0,"size","3:2 横图"],[1,"quality","高细节"]]){
   assert.equal(await page.locator("#"+key).getAttribute("placeholder"),null);
   await page.evaluate(key=>{revealField(key)},key);
   await help.nth(i).scrollIntoViewIfNeeded(); await page.waitForTimeout(550);
   await help.nth(i).hover(); await page.waitForTimeout(80);
   const tip=page.locator(".section-help-tip");
   assert.ok(await tip.isVisible());
   assert.ok((await tip.textContent()).includes(expected));
   const b=await tip.boundingBox();
   assert.ok(b.x>=0&&b.y>=0&&b.x+b.width<=380&&b.y+b.height<=700);
   await page.mouse.move(0,0);
   assert.equal(await tip.isVisible(),false);
 }
 await page.evaluate(()=>{revealField("prompt");$("prompt").value="原始提示词";PSStudio.applyOptimization("原始提示词","优化提示词");});
 const btn=page.locator("#togglePromptVersion");
 assert.equal(await btn.locator("span").textContent(),"切换至优化版");
 assert.equal(await btn.locator("svg").count(),2);
 assert.equal(await btn.evaluate(e=>getComputedStyle(e).borderTopWidth),"0px");
 await btn.scrollIntoViewIfNeeded();
 await btn.click();
 await page.waitForFunction(()=>$("prompt").value==="优化提示词");
 assert.equal(await btn.locator("span").textContent(),"切换至原文");
 await btn.click();
 await page.waitForFunction(()=>$("prompt").value==="原始提示词");
 assert.equal(await btn.locator("span").textContent(),"切换至优化版");
 assert.equal(await btn.locator("svg").count(),2);
 assert.equal(await btn.evaluate(e=>getComputedStyle(e).borderTopWidth),"0px");
 assert.deepEqual(errors,[]);
 if(process.env.PSB_SHOTS){
  for(const design of ["atlas","native"]){
   while(await page.getAttribute("html","data-design")!==design)await page.click("#themeSwitch");
   await page.waitForTimeout(350);
   assert.equal(await btn.evaluate(e=>getComputedStyle(e).borderTopWidth),"0px");
   await btn.screenshot({path:process.env.PSB_SHOTS+"/prompt-switch-no-border-"+design+".png"});
  }
 }
 console.log("PASS detailed field help and borderless reversible prompt switch");
 return;
}
if(process.env.HELP){
 const help=page.locator(".section-help").first();
 await help.scrollIntoViewIfNeeded();
 await help.hover();
 assert.equal(await page.locator(".section-help-tip").isVisible(),true);
 assert.equal(await page.locator(".section-help-tip").textContent(),await help.getAttribute("aria-label"));
 const p=await page.locator(".section-help-tip").boundingBox();
 assert.ok(p.x>=0&&p.y>=0&&p.x+p.width<=380&&p.y+p.height<=700);
 const fold=await help.evaluate(e=>e.closest(".card").classList.contains("folded"));
 await help.click();
 assert.equal(await help.evaluate(e=>e.closest(".card").classList.contains("folded")),fold);
 await page.mouse.move(0,0);
 assert.equal(await page.locator(".section-help-tip").isVisible(),false);
 assert.deepEqual(errors,[]);
 console.log("PASS help hover, bounds, click non-action and hide");
 return;
}
if(process.env.LIGHTS){await require("./lights.cjs")(page,assert);assert.deepEqual(errors,[]);return}
if(process.env.TRACE){await require("./trace-ui.cjs")(page,assert);assert.deepEqual(errors,[]);return}
if(process.env.V6){
 await page.evaluate(()=>revealField("prompt"));
 await page.waitForTimeout(600);
 const area=page.locator("#prompt");
 await area.scrollIntoViewIfNeeded();
 await area.focus();
 assert.match(await area.evaluate(e=>getComputedStyle(e).backgroundImage),/linear-gradient/);
 const b=await area.boundingBox();
 await page.mouse.move(b.x+b.width-23,b.y+b.height-20);await page.mouse.down();
 await page.mouse.move(b.x+b.width-23,b.y+b.height+39,{steps:6});await page.mouse.up();
 assert.ok((await area.boundingBox()).height>b.height+45);
 assert.equal(await page.evaluate(()=>placementOptions().smartObject),false);
 assert.equal(await page.evaluate(()=>{$("placeSmartObject").click();return placementOptions().smartObject}),true);
 await page.evaluate(()=>{
    const root="sample",id="PSB-1700000000000-abcdef",j=root+"/"+id;
    folder=new Entry(root);getFolder=async()=>folder;
    disk.lstatSync=f=>({isDirectory:()=>f===j});
    disk.unlinkSync=f=>window.mockFiles.delete(f);
    readJson=async()=>({inventory:[{id,bytes:8,locked:true,held:true,heldOther:true,pending:true,blocked:""}]});
    window.mockFiles.set(j+"/keep-cache","1");
    $("cacheTools").click();
 });
 const lock=page.locator("#studioBody article button").first();
 await lock.waitFor();
 assert.equal(await lock.innerText(),"取消锁定");
 await lock.click();assert.equal(await lock.innerText(),"锁定");
 await lock.click();await page.waitForTimeout(150);assert.equal(await lock.innerText(),"取消锁定");
 const remove=page.locator("#studioBody article button").nth(1);
 assert.equal(await remove.isVisible(),false);
 await lock.click();
 assert.equal(await remove.innerText(),"删除");
 page.once("dialog",d=>d.accept());
 await remove.click();
 await page.waitForFunction(()=>window.mockFiles.has("sample/PSB-1700000000000-abcdef/evict-image-cache"));
 assert.deepEqual(errors,[]);console.log("PASS resize, placement type, live cache lock and unlock");return;
}
if(process.env.LAYOUT){await require("./panel-layout.cjs")(page);assert.deepEqual(errors,[]);return}
const snap=async name=>{await page.waitForTimeout(550);if(process.env.PREVIEW)await page.screenshot({path:"dist/"+name+".png"})};
if(process.env.DOCK){
    const tabs=page.locator(".lt-seg [role=tab]");
    const original=await tabs.evaluateAll(all=>all.map(t=>t.id));
    for(const [design,scheme,width,height] of [
        ["atlas","light",380,700],["native","light",315,700],
        ["native","dark",380,700],["atlas","dark",282,480]
    ]){
        await page.emulateMedia({colorScheme:scheme,reducedMotion:"reduce"});
        await page.setViewportSize({width,height});
        while(await page.getAttribute("html","data-design")!==design)await page.click("#themeSwitch");
        for(const i of [1,3,2,0]){
            await tabs.nth(i).click();
            await page.waitForTimeout(80);
            const active=await tabs.nth(i).boundingBox(),pill=await page.locator(".lt-ind").boundingBox();
            assert.ok(Math.abs(active.x-pill.x)<1.1 && Math.abs(active.width-pill.width)<1.1);
        }
        assert.deepEqual(await tabs.evaluateAll(all=>all.map(t=>t.id)),original);
        const check=async on=>page.evaluate(on=>{
            const nav=document.querySelector(".lt-seg"),search=document.querySelector("#quickSearch");
            const style=getComputedStyle(nav),button=getComputedStyle(search);
            return (style.backdropFilter.includes("blur")===on) && style.backdropFilter===button.backdropFilter
                && parseFloat(style.borderRadius)>=nav.offsetHeight/2
                && nav.getBoundingClientRect().right<search.getBoundingClientRect().left
                && search.getBoundingClientRect().right<=innerWidth
                && nav.scrollWidth===nav.clientWidth;
        },on);
        assert.ok(await check(true),design+" "+scheme);
        await snap("dock-"+design+"-"+scheme);
        await page.click("#themeSwitch",{modifiers:["Shift"]});assert.ok(await check(false));await page.click("#themeSwitch",{modifiers:["Shift"]});
    }
    assert.deepEqual(errors,[]);
    console.log("PASS dock bounds, 4 tabs, order, glass on/off, both palettes, light/dark, compact");return;
}
if(process.env.SHADER){
    await page.addScriptTag({content:fs.readFileSync("panel/gradient.js","utf8")});
    await page.waitForSelector("#bridgeGradient[data-ready=yes] canvas",{timeout:10000});
    await snap("shader-ui");
    const still=()=>page.locator("#bridgeGradient").screenshot();
    const first=await still();
    await page.waitForTimeout(1050);
    assert.equal(first.equals(await still()),false,"static canvas");
    await page.click("#themeSwitch");
    await snap("shader-warm");
    await page.click("#themeSwitch",{modifiers:["Shift"]});
    await page.waitForSelector("#bridgeGradient canvas",{state:"detached"});
    await page.click("#themeSwitch",{modifiers:["Shift"]});
    await page.waitForSelector("#bridgeGradient canvas");
    await page.emulateMedia({reducedMotion:"reduce"});
    await page.waitForSelector("#bridgeGradient canvas",{state:"detached"});
    assert.match(await page.evaluate(()=>getComputedStyle(document.body).backgroundImage),/shader-native.png/);
    assert.deepEqual(errors,[]);
    console.log("PASS ShaderGradient live WebGL, themes, disable, enable, reduced motion fallback");return;
}
if(process.env.ORDER){
    await page.locator("#generate .card-grip:visible").first().click();
    const input=page.locator("#orderSearch");
    await input.fill("提示词");
    await snap("rubber");
    assert.equal(await page.locator("#orderDialog .rubber-search.expanded").count(),1);
    await input.fill("");
    await page.selectOption("#orderGroup","generate");
    const rows=page.locator("#orderList .bar>span");
    const before=await rows.allInnerTexts();
    async function drag(cancel){
        const a=await rows.first().boundingBox(), b=await rows.nth(2).boundingBox();
        await page.mouse.move(a.x+12,a.y+a.height/2);
        await page.mouse.down();
        await page.mouse.move(a.x+12,b.y+b.height*.91,{steps:12});
        await page.waitForTimeout(180);
        assert.equal(await page.locator("#orderList .force-up").count(),1);
        if(cancel)await page.keyboard.press("Escape");
        await page.mouse.up();
        await page.waitForTimeout(380);
    }
    await drag(true);
    assert.deepEqual(await rows.allInnerTexts(),before);
    await drag(false);
    const expected=before.slice();expected.splice(2,0,expected.shift());
    assert.deepEqual(await rows.allInnerTexts(),expected);
    await page.click("#orderDone");
    await page.locator("#generate .card-grip:visible").first().click();
    assert.deepEqual(await rows.allInnerTexts(),expected);
    assert.deepEqual(errors,[]);
    await page.click("#orderDone");
    const grips=page.locator("#generate .card-grip:visible");
    const start=await grips.first().getAttribute("aria-label");
    const p=await grips.first().boundingBox();
    const next=await page.locator("#generate .card:visible").nth(1).boundingBox();
    await page.mouse.move(p.x+6,p.y+8);
    await page.mouse.down();
    await page.mouse.move(p.x+6,next.y+.85*next.height,{steps:14});
    await page.waitForTimeout(140);await page.mouse.up();await page.waitForTimeout(430);
    assert.equal(await grips.nth(1).getAttribute("aria-label"),start);
    assert.equal(await page.locator("#orderDialog[open]").count(),0);
    assert.deepEqual(errors,[]);
    console.log("PASS search, reorder, cancel, reopen, direct card drag");return;
}
if(process.env.MOTION){
    console.log(await page.evaluate(require("./motion.cjs")));
    assert.deepEqual(errors,[]);return;
}
assert.equal(await page.innerText("#themeSwitch"),"晴蓝");
await snap("atlas");
await page.click("#themeSwitch",{modifiers:["Shift"]});
assert.equal(await page.getAttribute("html","data-glass"),"false");
assert.equal(await page.evaluate(()=>preferences.getItem("ps-gpt-panel-frost")),"0");
await page.click("#themeSwitch",{modifiers:["Shift"]});
await page.click("#themeSwitch");
assert.equal(await page.innerText("#themeSwitch"),"暖雾");
assert.equal(await page.getAttribute("html","data-glass"),"true");
await snap("native");
assert.equal(await page.getAttribute("html","data-design"),"native");
await page.click("#themeSwitch");
assert.equal(await page.innerText("#themeSwitch"),"Mac 浅色");
await snap("mac-light");
await page.click("#themeSwitch");
assert.equal(await page.innerText("#themeSwitch"),"Mac 深色");
await snap("mac-dark");
while(await page.getAttribute("html","data-design")!=="native")await page.click("#themeSwitch");
assert.equal(await page.locator("#scene,#pageName,.sky-figure,#figureLabel,#figureValue,.sheet-head h1").count(),0);
await page.click("#tab-references");
await snap("sources");
await page.evaluate(()=>{
    for(let i=1;i<=15;i++){
        for(const [id,bit] of Object.entries(sourceBits))if($(id).checked!==!!(bit&i))$(id).click();
        const f=sourceMaterials($("kind").value);
        if(f.prompt*1+f.layer*2+f.selection*4+f.local*8!==i) throw Error("input "+i);
    }
    setProgress("generating");
});
assert.equal(await page.locator("#progressTrack i").count(),8);
await snap("domino");
await page.evaluate(()=>setProgress("complete"));
await page.click("#quickSearch");
await page.waitForSelector("#studioBody .chip");
const chips=page.locator("#studioBody .chip");
await chips.nth(0).click();await chips.nth(1).click();
assert.equal(await page.locator(".chip.on").count(),2);
await snap("chips");
await page.evaluate(()=>{$("studioClose").click();showCacheFeedback()});
await page.waitForSelector(".td-can");
await page.setViewportSize({width:282,height:654});
await page.waitForTimeout(3100);
await page.click("#tab-generate");
await snap("narrow");
assert.equal(await page.locator(".td-can").count(),0);
await page.setViewportSize({width:380,height:700});
await page.evaluate(()=>revealField("halfComposite"));
await page.locator("#halfComposite").click();
await snap("toggle");
await page.evaluate(()=>revealField("matchTool"));
await page.waitForTimeout(520);
assert.equal(await page.locator("#generate .card:not(.folded):not(details),#generate details.card[open]").count(),1);
await page.click("#matchTool");
const slider=page.locator("#studioBody input[type=range]").first();
await slider.focus();await slider.press("ArrowRight");
assert.equal(await slider.inputValue(),await page.locator("#studioBody .ts-bub").first().innerText());
await snap("sliders");
await page.click("#studioClose");
await page.emulateMedia({colorScheme:"dark",reducedMotion:"reduce"});
await page.evaluate(()=>revealField("prompt"));
await snap("dark");
while(await page.getAttribute("html","data-design")!=="atlas")await page.click("#themeSwitch");
await snap("darkatlas");
await page.evaluate(()=>{
    if(document.querySelector(".sheet-head").offsetHeight>58)throw Error("large header");
    if(preferences.getItem("ps-gpt-panel-design")!=="atlas")throw Error("theme not persisted");
    if(document.querySelector("#panelContent").scrollWidth>document.querySelector("#panelContent").clientWidth)throw Error("overflow");
});
assert.deepEqual(errors,[]);
console.log("Themes, 15 sources, multi-select, progress and trash passed");
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

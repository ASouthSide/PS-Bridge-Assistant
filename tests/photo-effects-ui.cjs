const fs=require("node:fs"),assert=require("node:assert/strict"),{chromium}=require("../vendor/playwright-core");
(async()=>{
const browser=await chromium.launch({executablePath:process.env.PSBRIDGE_TEST_BROWSER||"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",headless:true,args:["--disable-background-networking",...(process.env.SHADER?["--use-angle=swiftshader","--enable-unsafe-swiftshader"]:[])]});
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

for(const f of ["elements.js","main.js","pixels.js","studio.js"])await page.addScriptTag({content:fs.readFileSync("panel/"+f,"utf8").replace(/async function (colorTrace|photoGlow)\(\)\{/g,m=>m+"const {imgPick,scratch,sample,request}=window.mockPhoto;")});
await page.waitForTimeout(500);
assert.deepEqual(errors,[]);
await page.evaluate(async()=>{
    const c=document.createElement("canvas");c.width=100;c.height=40;
    const ctx=c.getContext("2d");ctx.fillStyle="#171717";ctx.fillRect(0,0,100,40);ctx.fillStyle="#fff";ctx.fillRect(45,0,10,40);
    const im=new Image();im.src=c.toDataURL();await im.decode();
    const mc=document.createElement("canvas");mc.width=100;mc.height=40;
    const mctx=mc.getContext("2d");mctx.fillStyle="#000";mctx.fillRect(0,0,100,40);mctx.fillStyle="#fff";mctx.fillRect(45,5,10,30);
    const mi=new Image();mi.src=mc.toDataURL();await mi.decode();
    window.sent=0;window.testDoc=12;
    host=async(name,args)=>{
        if(name==="context")return "27.6|"+window.testDoc+"|100|40|sim";
        if(name==="traceTarget")return "13|photo"; if(name==="glowMaskSource")return "selection";
        if(name==="applyTrace"){window.applied=args;return "ok"}
        if(name==="applyGlow"){window.glowApplied=args;return "ok"}
        throw Error("Unexpected host call "+name)
    };
    window.confirm=()=>window.allow===true;
    loadLocalImage=async()=>im;
    window.mockPhoto={
        imgPick:async()=>({name:"sim.png",nativePath:"photo.png"}),scratch:fn=>fn({nativePath:"sim"}),sample:async(j,d,l,name)=>name==="mask.png"?mi:im,
        request:async(t,setup)=>{
            window.sent++;t.attachments=[];if(setup)await setup({nativePath:"sim"},t);window.photoRequest=t;
            return {result:{optimizedPrompt:JSON.stringify({channels:Array(3).fill([0,25,64,120,190,225,255])})}}
        }
    };
    $("optimizeProvider").replaceChildren(new Option("模拟","mock"));
    $("colorTrace").click();
});
const click=name=>page.locator("#studioBody").getByRole("button",{name,exact:true}).click();
try{
    assert.equal(await page.getByText("识别并预览场照",{exact:true}).count(),0);
    assert.equal(await page.getByRole("button",{name:"保存配方",exact:true}).count(),0);
    assert.equal(await page.getByRole("button",{name:"发送配方给 AI",exact:true}).count(),0);
    await click("选择参考照片");
    await page.waitForFunction(()=>$("studioNote").textContent.includes("本地追色预览"));
    assert.equal(await page.evaluate(()=>window.sent),0);
    await click("AI 分析色调");
    assert.equal(await page.evaluate(()=>window.sent),0);
    await page.evaluate(()=>window.allow=true);
    await click("AI 分析色调");await page.waitForFunction(()=>$("studioNote").textContent.includes("AI 追色预览"));
    assert.equal(await page.evaluate(()=>window.photoRequest.attachments.length),1);
    assert.equal(await page.evaluate(()=>window.photoRequest.traceColor),true);
    await click("确认应用");await page.waitForFunction(()=>window.applied);
    await page.evaluate(()=>$("photoGlow").click());
    await page.waitForFunction(()=>$("studioNote").textContent.includes("本地实时预览"));
    const read=async(x,y)=>page.locator(".trace-preview").evaluate((c,p)=>Array.from(c.getContext("2d").getImageData(p[0],p[1],1,1).data),[x,y]);
    const set=async(name,value)=>page.getByRole("slider",{name,exact:true}).evaluate((e,v)=>{e.value=v;e.dispatchEvent(new Event("input"))},value);
    const px=await read(41,20);
    await set("光晕半径",100);
    await page.waitForTimeout(100);
    assert((await read(41,20))[0]>px[0]);
    await set("光源方向",90);await set("方向性",100);
    await page.waitForTimeout(100);
    assert((await read(56,20))[0]>(await read(43,20))[0],"right direction changes glow");
    await page.getByLabel("辉光颜色",{exact:true}).evaluate(e=>{e.value="#00ff00";e.dispatchEvent(new Event("input"))});
    await page.waitForTimeout(100);
    const g=await read(56,20);assert(g[1]>g[0]);
    await page.getByLabel("光晕形状",{exact:true}).selectOption("wide");
    await page.getByRole("checkbox",{name:"仅在画笔涂过处发光"}).check();
    await page.waitForTimeout(100);assert.deepEqual(await read(56,20),[23,23,23,255]);
    await page.getByLabel("画笔模式",{exact:true}).selectOption("add");
    await set("画笔大小",100);
    const canvas=page.locator(".trace-preview");await canvas.scrollIntoViewIfNeeded();await page.waitForTimeout(450);
    const pos=await canvas.boundingBox();await page.mouse.move(pos.x+pos.width*.56,pos.y+pos.height*.5);
    await page.mouse.down();await page.mouse.move(pos.x+pos.width*.56,pos.y+pos.height*.65,{steps:4});await page.mouse.up();
    await page.waitForTimeout(120);
    assert((await read(56,20))[1]>23,"brush restores local light");
    await click("撤销一笔");await page.waitForTimeout(100);assert.equal((await read(56,20))[1],23);
    await page.getByRole("checkbox",{name:"仅在画笔涂过处发光"}).uncheck();
    await page.evaluate(()=>window.testDoc=16);
    await click("确认生成辉光图层");assert.equal(await page.evaluate(()=>window.glowApplied),undefined);
    await page.evaluate(()=>window.testDoc=12);
    await click("确认生成辉光图层");await page.waitForFunction(()=>window.glowApplied);
    assert.deepEqual(await page.evaluate(()=>window.glowApplied.slice(0,5)),[12,13,100,40,"sim"]);
    assert.equal(await page.evaluate(()=>window.sent),1);
    assert.deepEqual(errors,[]);
    console.log("PASS recipe-free reference trace, AI consent, subject rim live color/shape/direction/brush, wrong-document guard and placement");
}catch(e){console.error(await page.locator("#studioNote").textContent());throw e}
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

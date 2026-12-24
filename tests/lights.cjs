module.exports=async(page,assert)=>{
 await page.evaluate(async()=>{
    const c=document.createElement("canvas");c.width=480;c.height=320;
    const ctx=c.getContext("2d");ctx.fillStyle="#626262";ctx.fillRect(0,0,480,320);
    const photo=new Image();photo.src=c.toDataURL();await photo.decode();
    window.synthetic=photo;window.testLights={scratch:f=>f({nativePath:"mock"}),sample:async()=>{if(window.holdSample)await window.holdSample;return photo}};
    host=async(method,args)=>{
        if(method==="traceTarget")return window.targetLayer||"13|photo";
        if(method==="context")return "27.6|12|480|320|session";
        if(method==="studioGrid"){if(window.holdPlacement)await window.holdPlacement;window.output=args;return ""}
        throw Error(method)
    };
    $("relight").click()
 });
 const stage=page.locator(".light-stage"),chip=page.locator(".light-choices button");
 const click=name=>page.getByRole("button",{name,exact:true}).click();
 await stage.waitFor();await page.waitForTimeout(400);
 const pixels=()=>stage.locator("canvas").evaluate(c=>c.toDataURL());
 const a=await pixels(),b=await stage.boundingBox();
 await page.mouse.click(b.x+b.width*.75,b.y+b.height*.6,{button:"right"});
 assert.equal(await stage.locator("button").evaluate(e=>e.style.left),"30%");
 await page.mouse.move(b.x+b.width*.3,b.y+b.height*.32);await page.mouse.down();
 await page.mouse.move(b.x+b.width*.8,b.y+b.height*.7,{steps:12});await page.mouse.up();
 await page.waitForTimeout(100);assert.notEqual(a,await pixels());
 await click("原图");assert(await stage.evaluate(s=>s.classList.contains("before")));
 await page.locator(".light-rig input[type=color]").fill("#4477ff");
 assert(!await stage.evaluate(s=>s.classList.contains("before")));
 await page.getByLabel("灯光形状").selectOption("条形");
 await page.getByLabel("柔光附件").selectOption("蜂巢罩");
 for(let i=1;i<8;i++)await click("＋ 加灯");
 assert.equal(await chip.count(),8);assert(await page.getByText("＋ 加灯").isDisabled());
 await chip.first().click();assert.equal(await page.locator(".light-rig input[type=color]").inputValue(),"#4477ff");
 assert.equal(await page.getByLabel("灯光形状").inputValue(),"条形");
 assert.equal(await page.getByLabel("柔光附件").inputValue(),"蜂巢罩");
 assert(await page.locator("#studioBody").evaluate(b=>b.scrollWidth<=b.clientWidth+1));
 if(process.env.SNAP)await page.screenshot({path:"../lighting.png"});
 await click("移除");assert.equal(await chip.count(),7);
 await page.evaluate(()=>{window.holdSample=new Promise(resolve=>window.releaseSample=resolve)});
 await click("应用打光");
 await page.waitForFunction(()=>$("studioNote").textContent.includes("正在读取原图"));
 assert(await page.getByRole("button",{name:"＋ 加灯",exact:true}).isDisabled());
 await page.locator(".light-controls").getByText("取消").click();
 await page.evaluate(()=>{window.releaseSample();$("relight").click()});
 await stage.waitFor();
 assert.equal(await page.evaluate(()=>window.output),undefined);
 assert.equal(await chip.count(),1);
 await click("关闭灯");await click("应用打光");
 await page.waitForFunction(()=>$("studioNote").textContent.includes("请开启至少一盏"));
 await click("开启灯");
 // Cancel after the last tile, before PNG encoding or Photoshop placement.
 await page.evaluate(()=>{
    const observer=new MutationObserver(()=>{
        if($("studioNote").textContent==="正在渲染 100%"){
            observer.disconnect();document.querySelector(".light-controls button:not(.primary)").click();
        }
    });
    observer.observe($("studioNote"),{childList:true});
 });
 await click("应用打光");await page.waitForFunction(()=>!$("studioDialog").open);
 await page.evaluate(()=>$("relight").click());await stage.waitFor();
 assert.equal(await page.evaluate(()=>mockFiles.has("mock/result.png")),false);
 await page.evaluate(()=>{window.targetLayer="14|other"});
 await click("应用打光");
 await page.waitForFunction(()=>$("studioNote").textContent.includes("目标图层或画布已改变"));
 assert.equal(await page.evaluate(()=>window.output),undefined);
 assert(await page.getByRole("button",{name:"移除",exact:true}).isDisabled());
 for(let i=1;i<8;i++)await click("＋ 加灯");
 await page.locator(".light-sliders input").first().fill("0");
 await page.evaluate(()=>{
    window.targetLayer="13|photo";
    window.holdPlacement=new Promise(resolve=>window.releasePlacement=resolve);
 });
 await click("应用打光");
 await page.waitForFunction(()=>$("studioNote").textContent.includes("正在置入打光图层"));
 assert(await page.locator(".light-controls").getByText("取消").isDisabled());
 assert(await page.locator("#studioClose").isDisabled());
 await page.keyboard.press("Escape");assert(await stage.isVisible());
 await page.evaluate(()=>window.releasePlacement());await page.waitForFunction(()=>window.output);
 assert(!await page.locator("#studioClose").isDisabled());
 assert.deepEqual(await page.evaluate(()=>output),[12,13,"mock","3D 打光 · 7 灯"]);
 const result=await page.evaluate(async()=>{
    const bitmap=await createImageBitmap(new Blob([mockFiles.get("mock/result.png")],{type:"image/png"}));
    const c=document.createElement("canvas"),ctx=c.getContext("2d");
    ctx.drawImage(bitmap,-144,-102);
    const red=ctx.getImageData(0,0,1,1).data[0],size=[bitmap.width,bitmap.height];bitmap.close();
    return {size,red};
 });
 assert.deepEqual(result.size,[480,320]);assert(result.red>98);
 await page.evaluate(()=>{
    const req=cep_node.require;
    cep_node.require=k=>k==="url"?{pathToFileURL:()=>({href:window.synthetic.src})}:req(k);
    references=["a.png","b.png"];selectTab("references");$("sourceLocal").checked=true;updateSourceControls();renderReferences();
    const sliders=document.querySelectorAll("#referenceList input[type=range]");
    sliders.forEach((s,i)=>{s.value=i?85:0;s.dispatchEvent(new Event("input"))});
    renderReferences();
 });
 assert.deepEqual(await page.evaluate(()=>references.map(PSStudio.weightOf)),[0,85]);
 await page.evaluate(()=>revealField("addReferences"));
 await page.waitForTimeout(650);
 await page.locator("#referenceList .ts").first().scrollIntoViewIfNeeded();
 assert(await page.locator("#referenceList").evaluate(b=>b.scrollWidth<=b.clientWidth+1));
 if(process.env.SNAP)await page.screenshot({path:"../weight.png"});
 const request=await page.evaluate(async()=>{
    const req=cep_node.require;
    cep_node.require=k=>k==="buffer"?{Buffer:{alloc:n=>new Uint8Array(n)}}:k==="crypto"?{createHash:()=>({digest:()=>"hash"})}:req(k);
    Object.assign(disk,{statSync:()=>({size:12}),openSync:()=>1,readSync:()=>0,closeSync(){}});
    path.dirname=()=>"folder";loadLocalImage=async()=>window.synthetic;
    const files=references.filter(f=>PSStudio.weightOf(f)>0);
    const images=[{kind:"选区",file:"reference.png"},{kind:"图层",file:"attachment-1.png"},{kind:"本地参考图",file:"attachment-2.png"}];
    const opts=await PSStudio.prepare({job:{nativePath:"test"},images,referenceFiles:files,attachments:[],provider:"codex",bridge:{studio:1},optimizing:false,prompt:"test",kind:"selection"});
    return [files,opts.prompt,opts.metadata.manifest[2].weight];
 });
 assert.deepEqual(request[0],["b.png"]);assert.match(request[1],/图3.*85\/100/);assert.equal(request[2],85);
 console.log("PASS light drag, compare, 8 light cap, independent settings, cancel, stale layer, placement and reference weights");
};

if(require.main===module){
 const assert=require("node:assert/strict"),p=require("../panel/pixels");
 const w=400,h=260,base=new Uint8ClampedArray(w*h*4).fill(98);
 for(let k=3;k<base.length;k+=4)base[k]=k%255;
 const field=p.lightSurface(base,w,h);
 const lights=Array.from({length:8},(_,i)=>({on:true,color:"#fdf1b3",x:i/8,y:.42,z:55,power:75,radius:38,angle:i*15,shape:i%4,mod:i%4}));
 const render=ls=>{const buf=base.slice();p.lightRows(base,buf,w,h,field,ls);return buf};
 assert.deepEqual(render([]),base);
 const full=render(lights),tiles=base.slice();
 for(let y=0;y<h;y+=77){const end=Math.min(y+77,h),tile=tiles.subarray(y*w*4,end*w*4);p.lightRows(tile,tile,w,h,field,lights,y,end)}
 assert.deepEqual(tiles,full);
 for(let k=3;k<base.length;k+=4)assert.equal(full[k],base[k]);
 for(const name of ["shape","mod"]){
   const hashes=new Set([0,1,2,3].map(v=>require("node:crypto").createHash("sha256").update(render([{...lights[4],[name]:v}])).digest("hex")));
   assert.equal(hashes.size,4);
 }
 const center=p.lightParams(lights[4],w/h),edge=p.lightParams(lights[0],w/h);
 assert(center.power>edge.power&&center.rad>edge.rad);
 // Opposing normals must not turn into a visible step on a full-resolution photo.
 const smooth=new Uint8ClampedArray(32*32*4).fill(98),slope={w:2,h:2,surface:[1,0,0,-1,0,0,1,0,0,-1,0,0]};
 const lamp={...lights[4],x:.8,y:.5,radius:100,angle:0,shape:1,mod:0};
 p.lightRows(smooth,smooth,32,32,slope,[lamp]);
 const mid=4*(16*32+16);
 assert(smooth[mid]>120&&Math.abs(smooth[mid]-smooth[mid-4])<6);
 const downsized=p.lightSurface(base,40,26),upscaled=base.slice(),chunked=base.slice();
 p.lightRows(base,upscaled,w,h,downsized,lights);
 for(let y=0;y<h;y+=37){
    const end=Math.min(y+37,h),tile=chunked.subarray(y*w*4,end*w*4);
    p.lightRows(tile,tile,w,h,downsized,lights,y,end);
 }
 assert.deepEqual(chunked,upscaled);
 const now=performance.now();
 for(let i=0;i<24;i++)render(lights);
 console.log("PASS 8-light preview, modifiers, shapes, auto falloff, smooth normals, tiles and alpha. Mean ms",((performance.now()-now)/24).toFixed(1));
 if(process.argv[2])require("node:fs").writeFileSync(process.argv[2],require("../vendor/playwright-core/lib/utilsBundle").PNG.sync.write({width:w,height:h,data:Buffer.from(full)}),{flag:"wx"});
}

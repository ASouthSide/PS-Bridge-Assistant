module.exports=async(page,assert)=>{
 if(process.env.WARM)await page.click("#themeSwitch");
 await page.evaluate(()=>{selectTab("generate");revealField("transparentFx")});
 const strength=page.locator("#generationStrength");
 await strength.scrollIntoViewIfNeeded();await page.waitForTimeout(520);
 assert.equal(await strength.inputValue(),"50");
 await strength.hover();await page.mouse.wheel(0,-110);
 await page.waitForFunction(()=>$("generationStrength").value==="51");
 const b=await strength.boundingBox(),y=b.y+b.height/2;
 await page.mouse.move(b.x+b.width/2,y);await page.mouse.down();await page.mouse.move(b.x+b.width*.76,y,{steps:8});await page.mouse.up();
 assert(+await strength.inputValue()>70);
 await page.locator("label:has(#transparentFx)").click();
 assert(await page.locator("#fxHint").isVisible());
 assert(!await page.locator("#backgroundField").isVisible());
 await page.waitForTimeout(480);
 if(process.env.SNAP)await page.screenshot({path:require("node:path").join(process.env.TEMP,"psb-strength.png")});
 const state=await page.evaluate(()=>readPreference("ps-gpt-studio-1",{}));
 assert.equal(state.transparentFx,true);assert.equal(state.generationStrength,+await strength.inputValue());
 await page.evaluate(async()=>{
    const photos=await Promise.all(["#be6622","#3366bb"].map(async color=>{
        const c=document.createElement("canvas");c.width=1100;c.height=460;
        const ctx=c.getContext("2d");ctx.fillStyle=color;ctx.fillRect(0,0,1100,460);
        const im=new Image();im.src=c.toDataURL();await im.decode();return im;
    }));
    window.sent=0;window.testDoc=12;
    host=async(name,args)=>{
        if(name==="context")return "27.6|"+window.testDoc+"|1100|460|sim";
        if(name==="traceTarget")return "13|subject";
        if(name==="applyTrace"){window.applied=args;return "ok"}
        throw Error("Unexpected host call "+name)
    };
    window.confirm=()=>window.allow===true;
    loadLocalImage=async()=>photos[1];
    window.mockTrace={
        imgPick:async()=>({name:"sim.png",nativePath:"photo.png"}),scratch:fn=>fn({}),sample:async()=>photos[0],
        request:async(t,setup)=>{
            window.sent++;t.attachments=[];await setup({nativePath:"sim"},t);window.task=t;
            return {result:{optimizedPrompt:JSON.stringify({channels:Array(3).fill([0,26,64,153,203,225,255])})}}
        }
    };
    $("optimizeProvider").replaceChildren(new Option("模拟","mock"));
    $("colorTrace").click()
 });
 const click=name=>page.locator("#studioBody").getByRole("button",{name,exact:true}).click();
 try{
    await click("选择参考照片");
    await page.waitForFunction(()=>$("studioNote").textContent.includes("未上传"));
    assert.equal(await page.locator(".trace-preview").evaluate(c=>c.width),1024);
    assert(await page.locator("#studioBody").evaluate(e=>e.scrollWidth<=e.clientWidth+1));
    if(process.env.SNAP)await page.screenshot({path:require("node:path").join(process.env.TEMP,"psb-trace.png")});
    await click("AI 分析色调");assert.equal(await page.evaluate(()=>window.sent),0);
    await page.evaluate(()=>window.allow=true);
    await click("AI 分析色调");
    await page.waitForFunction(()=>$("studioNote").textContent.includes("AI 追色预览"));
    assert.deepEqual(await page.evaluate(()=>[window.sent,task.provider,task.attachments.length,...["reference.png","attachment-1.png"].map(f=>mockFiles.get("sim/"+f)[0])]),[1,"mock",1,137,137]);
    await page.evaluate(()=>window.testDoc=16);
    await click("确认应用");
    assert.equal(await page.evaluate(()=>window.applied),undefined);
    await page.evaluate(()=>window.testDoc=12);
    await click("确认应用");
    await page.waitForFunction(()=>window.applied);
    const args=await page.evaluate(()=>window.applied);
    assert.deepEqual(args.slice(0,5),[12,13,1100,460,"sim"]);assert(args[5].trace);
 }catch(e){console.error(await page.locator("#studioNote").textContent());throw e}
 console.log("PASS wheel, drag, settings, transparent toggle, local preview, consent, two PNGs, simulated AI, wrong document guard, curves");
};

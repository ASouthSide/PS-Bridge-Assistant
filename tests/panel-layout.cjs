// LAYOUT=1 node tests/themes.cjs. No disk or network access from the CEP mock.
module.exports=async page=>{
const assert=require("node:assert/strict");
await page.emulateMedia({reducedMotion:"reduce"});
await page.evaluate(()=>{
    const root="sample";
    folder=new Entry(root);preferences.setItem(folderKey,root);
    disk.statSync=()=>({isDirectory:()=>true});
    disk.lstatSync=()=>({isDirectory:()=>false});
    disk.realpathSync=f=>f;
    path.relative=(a,b)=>b.slice(a.length);path.isAbsolute=()=>false;
    disk.promises={stat:async()=>({mtimeMs:4}),readdir:async()=>[]};
    PSStudio.applyOptimization("原始提示词","优化后的长提示词"+"a".repeat(100));
    $("roleName").value="长角色".repeat(10);
    $("prompt").value="模拟输入".repeat(100);
});
const issues=new Map(),screens=new Set();
for(const [width,height] of [[300,400],[320,520],[380,660],[600,820]]){
 await page.setViewportSize({width,height});
 for(const theme of ["native","atlas"]){
 const out=await page.evaluate(async theme=>{
    const issues=[],screens=[],seen=new Set();
    const d=document,root=d.documentElement;
    while(root.dataset.design!==theme)$("themeSwitch").click();
    if(!$("panelVersion").offsetWidth || $("panelVersion").textContent!=="v"+panelVersion ||
       $("aboutVersion").textContent!==$("panelVersion").textContent)throw Error("missing panel version");
    const wait=ms=>new Promise(r=>setTimeout(r,ms));
    const visible=e=>e.getClientRects().length&&e.offsetWidth&&e.offsetHeight;
    const name=e=>e.id||e.className||e.tagName;
    function check(scope,id){
        screens.push(id);
        const log=msg=>{if(!seen.has(msg)){issues.push([id,msg]);seen.add(msg)}};
        const bounds=scope.getBoundingClientRect();
        if(bounds.left<-1||bounds.right>innerWidth+1||scope.tagName==="DIALOG"&&(bounds.top<-1||bounds.bottom>innerHeight+1))log("offscreen "+name(scope));
        for(const el of [scope,...scope.querySelectorAll("*")]){
            if(!(el instanceof HTMLElement)||!visible(el)||el.matches("svg,option,textarea,input,select,.lt-ind,.ts-bub,.lt-bars,.progress-track,.progress-fill"))continue;
            const style=getComputedStyle(el);
            if(el.matches("button,dialog")&&parseFloat(style.borderTopLeftRadius)<1)log("square "+name(el));
            if(el.clientWidth&&el.scrollWidth>el.clientWidth+2&&style.textOverflow!=="ellipsis")
                log("wide "+name(el)+" by "+(el.scrollWidth-el.clientWidth));
            if(el.matches("button,h2,.fold-head,summary")&&el.scrollHeight>el.clientHeight+2&&style.textOverflow!=="ellipsis")log("clipped "+name(el)+" by "+(el.scrollHeight-el.clientHeight));
            const peers=[...el.children].filter(c=>c instanceof HTMLElement&&visible(c)&&!c.matches("option,script,style,.tooltip,.progress-sweep")&&!["absolute","fixed"].includes(getComputedStyle(c).position));
            if(!/grid|flex/.test(style.display))continue;
            for(let i=0;i<peers.length;i++){
                const a=peers[i].getBoundingClientRect();
                for(const other of peers.slice(i+1)){
                    const b=other.getBoundingClientRect();
                    if(Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1)
                        log("overlap "+name(peers[i])+" "+name(other)+" in "+name(el));
                }
            }
        }
    }
    for(const id of ["generate","references","presets","connection"]){
        selectTab(id);await wait(22);
        const sec=$(id),main=$("panelContent");
        check(sec,id);
        const cards=[...sec.querySelectorAll(".card")];
        for(const card of cards){
            if(!visible(card))continue;
            animateCardFold(card,false,false);
            for(const det of card.querySelectorAll("details"))det.open=true;
        }
        await wait(22);check(sec,id+"-expanded");check(d.body,"chrome-"+id);
        if(id==="generate"){
            const summary=sec.querySelector(".batch-tools>summary"),button=$("optimizePrompt");
            for(const open of [false,true]){
                if(summary.parentNode.open!==open)summary.click();
                const a=getComputedStyle(summary),b=getComputedStyle(button);
                if(summary.parentNode.open!==open||!summary.offsetHeight||summary.offsetHeight!==button.offsetHeight||
                   summary.offsetWidth!==button.parentNode.offsetWidth||a.fontSize!==b.fontSize||
                   a.fontWeight!==b.fontWeight||a.borderRadius!==b.borderRadius||a.backgroundColor!==b.backgroundColor)
                    issues.push([id,"batch button mismatch, open="+open]);
            }
        }
        main.scrollTop=main.scrollHeight;
        if(main.scrollWidth>main.clientWidth+1)issues.push([id,"main scroll "+main.scrollWidth+"/"+main.clientWidth]);
        if(sec.getBoundingClientRect().bottom>main.getBoundingClientRect().bottom+2)issues.push([id,"bottom unreachable"]);
        main.scrollTop=0;
    }
    setProgress("queued");
    $("status").textContent="正在后台处理参考图和提示词，等待生成结果。".repeat(4);
    check(d.body,"progress");
    if($("panelContent").clientHeight<48)issues.push(["progress","content height "+$("panelContent").clientHeight]);
    $("status").textContent="";setProgress("idle");
    for(const dialog of d.querySelectorAll("dialog:not(#studioDialog)")){
        if(dialog.id==="orderDialog")openPageOrder("generate");
        if(!dialog.open)dialog.showModal();
        if(dialog.id==="placementPreview")for(const i of ["focusPlacement","repairProgress","colorPreviewToggle","repairConsentBox","repairViewBox"])$(i).hidden=false;
        check(dialog,dialog.id);
        dialog.close();
    }
    for(const id of ["findPreset","matchTool","layouts","workflow","chat","manyDocs","zones","board","library","cacheTools","diagnose","compareText"]){
        $(id).click();await wait(35);
        if($("studioDialog").open){check($("studioDialog"),id);$("studioClose").click()}
        else issues.push([id,"did not open"]);
    }
    return {issues,screens};
 },theme);
 for(const s of out.screens)screens.add(s);
 for(const [area,note] of out.issues)if(!issues.has(area+note))issues.set(area+note,[theme,width,area,note]);
 }
}
console.log([...screens].join(","));
for(const row of issues.values())console.log(row.join(" "));
console.log("ISSUES",issues.size);
await page.emulateMedia({reducedMotion:"no-preference"});
await page.setViewportSize({width:320,height:510});
const stale=await page.evaluate(async()=>{
    const delay=t=>new Promise(r=>setTimeout(r,t));
    const ids=["generate","references","presets","connection"];
    for(let i=0;i<32;i++){
        $("tab-"+ids[i%4]).click();
        $("panelContent").scrollTop=400;
        await delay(21);
    }
    await delay(520);
    return [...document.querySelectorAll("main>section")].filter(s=>!s.hidden||s.inert||s.matches(".deck-back,.deck-front")).map(s=>s.id);
});
assert.deepEqual(stale,["connection"]);
await page.evaluate(async()=>{
    selectTab("generate");
    const transitions=$("generate").getAnimations();
    if(!transitions.length)throw Error("Missing transition");
    for(const anim of transitions)anim.cancel();
    await new Promise(r=>setTimeout(r,100));
    if(document.querySelector("main .deck-back,main .deck-front")||!$("connection").hidden||$("generate").hidden)throw Error("Interrupted transition left another page visible");
});
console.log("PASS fast switching and interrupted transition");
assert.equal(issues.size,0);
};

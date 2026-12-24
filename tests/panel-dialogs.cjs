const fs=require("node:fs");
const assert=require("node:assert/strict");
const path=require("node:path");
const {chromium}=require("../vendor/playwright-core");
async function main() {
    const browser=await chromium.launch({executablePath:process.env.PSB_BROWSER||(process.platform==="win32"?"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe":"/usr/bin/chromium"),headless:true,args:["--disable-background-networking"]});
    try {
        const page=await browser.newPage({viewport:{width:380,height:700}});
        await page.route("**/*",r=>r.abort());
        const html=fs.readFileSync("panel/index.html","utf8").replace(/<script src="main\.js[^"]*"><\/script>/,"");
        await page.setContent(html);
        const src=fs.readFileSync("panel/main.js","utf8");
        const dismiss=src.slice(src.indexOf("function installDialogBackdropDismiss("),src.indexOf("\n}",src.indexOf("function installDialogBackdropDismiss("))+2);
        await page.evaluate(code=>new Function(code+";installDialogBackdropDismiss();")(),dismiss);
        await page.evaluate(()=>document.getElementById("orderDialog").showModal());
        const inner=await page.locator("#orderDialog").boundingBox();
        await page.mouse.click(inner.x+3,inner.y+3);
        assert.equal(await page.locator("#orderDialog").evaluate(dialog=>dialog.open),true);
        await page.mouse.click(2,2);
        assert.equal(await page.locator("#orderDialog").evaluate(dialog=>dialog.open),false);
        await page.evaluate(()=>{
            const parent=document.getElementById("placementPreview"),child=document.getElementById("elementDialog");
            parent.showModal();
            child.requestClose=undefined;
            child.oncancel=event=>event.preventDefault();
            child.showModal();
        });
        await page.mouse.click(2,2);
        assert.equal(await page.locator("#elementDialog").evaluate(dialog=>dialog.open),true);
        await page.evaluate(()=>{document.getElementById("elementDialog").oncancel=null;});
        await page.mouse.click(2,2);
        assert.equal(await page.locator("#elementDialog").evaluate(dialog=>dialog.open),false);
        assert.equal(await page.locator("#placementPreview").evaluate(dialog=>dialog.open),true);
        await page.evaluate(()=>document.getElementById("placementPreview").close());
        const promptActions=src.slice(src.indexOf("function clearAppliedPreset("),src.indexOf("const folderKey"))+
            src.slice(src.indexOf("function syncPromptActions("),src.indexOf("function renderRoleMode("))+
            src.slice(src.indexOf('bind("clearPrompt"'),src.indexOf("const categoryGroup"));
        await page.evaluate(promptActions=>{
            const $=id=>document.getElementById(id);
            const bind=(id,handler)=>$(id).addEventListener("click",handler);
            const typingChinese=()=>false;
            const draftFields=["prompt","roleName"],draft={},references=["reference.png"];
            const activePresetCategory="场景",draftKey="draft";
            let appliedPreset="背景去杂",activePresetCard="preset-1";
            const renderPresetCards=()=>{};
            const show=message=>{throw Error(message);};
            const preferences={getItem:()=>JSON.stringify(window.savedPromptDraft||{}),setItem:(_,value)=>{window.savedPromptDraft=JSON.parse(value);},
                flush:()=>{window.promptDraftFlushed=true;}};
            eval(promptActions+'; draftReady=true; for(const id of draftFields)$(id).addEventListener("input",saveDraft);');
        },promptActions);
        assert.equal(await page.locator("#clearPrompt").isEnabled(),false);
        await page.locator("#roleName").fill("原有角色");
        await page.locator("#prompt").fill("需要清空的提示词");
        await page.locator("#clearPrompt").click();
        assert.equal(await page.locator("#prompt").inputValue(),"");
        assert.equal(await page.locator("#clearPrompt").isEnabled(),false);
        assert.deepEqual(await page.evaluate(()=>window.savedPromptDraft),{
            prompt:"",roleName:"原有角色",category:"场景",presetCard:"",appliedPreset:"",referencePaths:["reference.png"]
        });
        assert.equal(await page.evaluate(()=>window.promptDraftFlushed),true);
        const code=src.slice(src.indexOf("async function previewTaskInputs"),src.indexOf("async function generateTask"));
        await page.evaluate(code=>{
            window.$=id=>document.getElementById(id);
            window.path={join:(...parts)=>parts.join("/"),extname:name=>name.slice(name.lastIndexOf("."))};
            const c=document.createElement("canvas");
            c.width=40;c.height=32;
            const g=c.getContext("2d");g.fillStyle="royalblue";g.fillRect(0,0,40,32);
            const bytes=Uint8Array.from(atob(c.toDataURL("image/png").split(",")[1]),c=>c.charCodeAt(0));
            window.disk={readFileSync:()=>bytes};
            const preview=new Function(code+"; return previewTaskInputs;")();
            window.openPreview=(prompt="第一行提示词\n第二行", includeImages=true)=>window.decision=preview(
                {nativePath:"demo"},includeImages?[
                    {file:"reference.png",label:"选区内容",kind:"选区"},
                    {file:"attachment-1.png",label:"当前图层",kind:"图层"},
                    {file:"attachment-2.png",label:"本地参考图.png",kind:"本地参考图"}
                ]:[],prompt,"Gemini");
            window.openPreview();
        },code);
        await page.locator("#inputPreviewGrid img").last().waitFor({state:"visible"});
        assert.deepEqual(await page.locator("#inputPreviewGrid img").evaluateAll(items=>items.map(i=>i.naturalWidth)),[40,40,40]);
        assert.equal(await page.locator("#inputPreviewPromptText").textContent(),"第一行提示词\n第二行");
        assert.deepEqual(await page.locator("#inputPreviewGrid h3").allTextContents(),["选区","图层","本地参考图"]);
        await page.locator("#inputPreviewCancel").click();
        assert.equal(await page.evaluate(()=>window.decision),false);
        assert.equal(await page.locator("#inputPreviewGrid img").count(),0);
        await page.evaluate(()=>{window.openPreview()});
        await page.locator("#inputPreviewConfirm").click();
        assert.equal(await page.evaluate(()=>window.decision),true);
        await page.evaluate(()=>{window.openPreview("仅提示词", false)});
        assert.equal(await page.locator("#inputPreviewPromptText").textContent(),"仅提示词");
        assert.equal(await page.locator("#inputPreviewGrid").isVisible(),false);
        await page.locator("#inputPreviewConfirm").click();
        assert.equal(await page.evaluate(()=>window.decision),true);
        await page.evaluate(()=>{window.openPreview("", true)});
        assert.equal(await page.locator("#inputPreviewPrompt").isVisible(),false);
        await page.locator("#inputPreviewCancel").click();
        assert.equal(await page.locator("footer #pageSort").count(),0);
        assert.equal(await page.locator("#sortPanel").count(),0);
        const resolutionCode=src.slice(src.indexOf("function renderOutputMode("),src.indexOf('$("imageProvider").addEventListener("change", renderResolution)'));
        const results=await page.evaluate(code=>{
            const check=new Function("capabilities", "const $=id=>document.getElementById(id);"+
                "const updateRunContext=()=>{};const modes=['legacy'];let resolutionSignature='';const resolutionCapabilities=capabilities;"+
                "const preferences={getItem:()=>null};function option(field,value,text){field.add(new Option(text,value));}"+
                code+";return (id)=>{document.getElementById('imageProvider').value=id;renderResolution();"+
                "return {label:document.getElementById('model').selectedOptions[0].text,tiers:[...document.getElementById('resolution').options].map(o=>o.value)};};");
            const options=[{value:"1K",label:"1K"},{value:"2K",label:"2K"},{value:"4K",label:"4K"}];
            const run=check({providers:{grs:{model:"nano-banana-3",options},jimeng:{options},openai:{options:options.slice(0,1)}},geminiApp:{sizes:["1K"]}});
            return Object.fromEntries(["grs","jimeng","openai","geminiApp","codex"].map(id=>[id,run(id)]));
        },resolutionCode);
        assert.deepEqual(results.grs.tiers,["","1K","2K","4K"]);
        assert.match(results.grs.label,/GRS/i);
        assert.match(results.openai.label,/OpenAI/i);
        assert.deepEqual(results.jimeng.tiers,["","1K","2K","4K"]);
        assert.deepEqual(results.geminiApp.tiers,["1K"]);
        assert.deepEqual(results.codex.tiers,[""]);
        const fileHelpers=src.slice(src.indexOf("async function loadLocalImage("),src.indexOf("const categoryKey"));
        const repairHelpers=src.slice(src.indexOf("async function buildRepairMask("),src.indexOf("let lastPlacementWarning"));
        const repairCheck=await page.evaluate(async ({fileHelpers,repairHelpers})=>{
            const fixture=new Map();
            const node={require:()=>({pathToFileURL:name=>({href:name})})};
            const path={join:(...parts)=>parts.join("/")};
            const disk={readFileSync:name=>fixture.get(name),writeFileSync:(name,value)=>fixture.set(name,value)};
            const validateReference=()=>({ext:"png",bytes:11*1024*1024});
            const referenceScreenshotThreshold=10*1024*1024;
            const png=async (w,h,patch=false)=>{
                const c=document.createElement("canvas"); c.width=w;c.height=h;
                const g=c.getContext("2d");g.fillStyle="#121518";g.fillRect(0,0,w,h);
                if(patch){g.fillStyle="#e0e2f0";g.fillRect(8,8,10,10);}
                return new Uint8Array(await (await new Promise(r=>c.toBlob(r,"image/png"))).arrayBuffer());
            };
            fixture.set("job/result.png",await png(40,40));
            fixture.set("patched.png",await png(40,40,true));
            fixture.set("large.png",await png(1800,1700));
            const code=new Function("path","disk","node","validateReference","referenceScreenshotThreshold",fileHelpers+repairHelpers+
                ";return {buildRepairMask,stageReferences,loadLocalImage};");
            const api=code(path,disk,node,validateReference,referenceScreenshotThreshold);
            await api.buildRepairMask({nativePath:"job"},"patched.png");
            const matte=await api.loadLocalImage("job/repair-mask.png");
            const raster=document.createElement("canvas");raster.width=40;raster.height=40;
            const g=raster.getContext("2d");g.drawImage(matte,0,0);
            await api.buildRepairMask({nativePath:"job"},"patched.png",{crop:{width:40,height:40},x:0,y:0,includes:(x,y)=>x<13&&y<13});
            const scoped=await api.loadLocalImage("job/repair-result.png"),check=document.createElement("canvas").getContext("2d");
            check.drawImage(scoped,0,0);
            if(check.getImageData(9,9,1,1).data[0]!==224)throw Error("authorized patch missing");
            for(let y=0;y<40;y++)for(let x=0;x<40;x++)if((x>=13||y>=13)&&check.getImageData(x,y,1,1).data[0]!==18)throw Error("unauthorized pixel changed");
            const {names,screenshots}=await api.stageReferences({nativePath:"job"},Array(12).fill("large.png"));
            const thumb=await api.loadLocalImage("job/"+names[11]);
            return {white:g.getImageData(9,9,1,1).data[0],black:g.getImageData(0,0,1,1).data[0],
                count:names.length,screenshots:screenshots.length,width:thumb.naturalWidth,
                bytes:fixture.get("job/"+names[11]).length};
        },{fileHelpers,repairHelpers});
        assert.equal(repairCheck.white,255);
        assert.equal(repairCheck.black,0);
        assert.equal(repairCheck.count,12);
        assert.equal(repairCheck.screenshots,12);
        assert.equal(repairCheck.width,1536);
        assert.ok(repairCheck.bytes<10*1024*1024);
        const placementCode=src.slice(src.indexOf("function bindPlacementAnalysis("),src.indexOf('bind("pendingPreview"',src.indexOf("function previewPlacement(")));
        await page.evaluate(placementCode=>{
            const browser = window;
            browser.repairCalls = 0;
            browser.splitCalls = 0;
            const $=id=>document.getElementById(id);
            const option=(field,value,label)=>field.add(new Option(label,value));
            const path={join:(...parts)=>parts.join("/")};
            const disk={existsSync:file=>Boolean(browser.withColor && file.endsWith("placement-color-preview.png")),readFileSync:()=>new Uint8Array([1])};
            const saveDraft=()=>{};
            const holdImageCache=()=>()=>{};
            const readPlacementAnalysis=async()=>({mask:true});
            const readObjectAnalysis=async()=>({mask:true,objectMode:true});
            const showElementEditor=async()=>{browser.splitCalls++;return null;};
            const runArtifactRepair=async(job,task,notify)=>{
                browser.repairCalls++;
                browser.repairStages=[];
                for (const [stage,message] of [["prepare","准备素材"],["queued","等待后台"],["service","GRS API 正在修复"],["mask","合成蒙版"]]) {
                    notify(stage,message);
                    browser.repairStages.push($("repairProgressStage").textContent);
                    await new Promise(resolve=>setTimeout(resolve,35));
                }
                throw Error("模拟服务失败");
            };
            const engine=eval("(function(){"+placementCode+"; bindPlacementAnalysis(); return previewPlacement;})()");
            browser.openTestPlacement=(action)=>{browser.previewChoice=engine([{job:{name:"psgpt-123-demo",nativePath:"job"},
                task:{provider:"grs",providerName:"GRS API"},result:{width:10,height:10},
                placement:browser.withColor?{colorPreview:true,colorStatus:"已校色 · 色彩平衡"}:null}],action);};
            browser.openTestPlacement();
        },placementCode);
        assert.equal(await page.evaluate(()=>window.repairCalls),0);
        assert.equal(await page.locator("#layerPlacementHome #psAnalysis").count(),1);
        assert.equal(await page.locator("#placementPreview #psAnalysis").count(),0);
        assert.equal(await page.locator("#matchColor,#alignLayer").count(),0);
        assert.equal(await page.locator("#repairConsentBox").isVisible(),false);
        await page.locator("#previewZoom").evaluate(e=>{e.value=250;e.dispatchEvent(new Event("input"))});
        assert.equal(await page.locator("#previewImage").evaluate(e=>e.style.width),"250%");
        await page.locator("#previewZoomReset").click();
        assert.equal(await page.locator("#previewZoom").inputValue(),"100");
        await page.evaluate(async()=>{document.getElementById("placementPreview").close();await window.previewChoice;});
        await page.locator("#aiAnalysis").check();
        assert.equal(await page.locator("#psAnalysis").isChecked(),false);
        await page.evaluate(()=>window.openTestPlacement());
        assert.match(await page.locator("#repairConsentDetails").textContent(),/GRS API/);
        await page.locator("#repairAccept").click();
        await page.waitForFunction(()=>document.getElementById("repairProgressStage").textContent==="修复未完成");
        assert.equal(await page.evaluate(()=>window.repairCalls),1);
        assert.deepEqual(await page.evaluate(()=>window.repairStages),["准备修复素材","等待后台接收","AI 正在修复","生成黑白蒙版"]);
        assert.match(await page.locator("#repairProgressMessage").textContent(),/原成图/);
        assert.equal(await page.locator("#confirmPlacement").isEnabled(),true);
        await page.evaluate(()=>document.getElementById("placementPreview").close());
        await page.waitForFunction(()=>document.querySelector("#layerPlacementHome #psAnalysis"));
        await page.locator("#psAnalysis").check();
        assert.equal(await page.locator("#aiAnalysis").isChecked(),false);
        await page.evaluate(()=>window.openTestPlacement("split"));
        await page.waitForFunction(()=>window.splitCalls===1);
        await page.evaluate(async()=>{document.getElementById("placementPreview").close();await window.previewChoice;});
        await page.evaluate(()=>{window.withColor=true;window.openTestPlacement();});
        assert.match(await page.locator("#placementColorStatus").textContent(),/已校色/);
        await page.locator("#colorPreviewToggle").click();
        assert.equal(await page.locator("#previewDimensions").textContent(),"置入后的 Photoshop 画面");
        await page.locator("#colorPreviewToggle").click();
        assert.match(await page.locator("#previewDimensions").textContent(),/10 × 10 px/);
        await page.evaluate(async()=>{document.getElementById("placementPreview").close();await window.previewChoice;});
        const sourceCode=src.slice(src.indexOf("const sourceBits"),src.indexOf("const presetKey"));
        await page.evaluate(sourceCode=>{
            const initialize=new Function(sourceCode+'; return {sourceMaterials,syncSourceControls};');
            window.sourceAPI=initialize();
        },sourceCode);
        for(let mask=1;mask<=15;mask++){
            const flags=await page.evaluate(mask=>{
                const ids=["sourcePrompt","sourceLayer","sourceSelection","sourceLocal"];
                ids.forEach((id,i)=>{
                    const field=document.getElementById(id);
                    field.checked=Boolean(mask&(1<<i));
                });
                document.getElementById("sourceLocal").dispatchEvent(new Event("change"));
                const value=document.getElementById("kind").value;
                return {value, ...window.sourceAPI.sourceMaterials(value)};
            },mask);
            assert.equal(flags.value,"mix-"+mask);
            assert.deepEqual([flags.prompt,flags.layer,flags.selection,flags.local],
                [0,1,2,3].map(bit=>Boolean(mask&(1<<bit))));
            console.log("PASS UI",mask, [flags.prompt,flags.layer,flags.selection,flags.local].map(Number).join(""));
        }
        console.log("PASS browser preview, all thumbnails decoded, cancel and confirm");
    } finally {await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});

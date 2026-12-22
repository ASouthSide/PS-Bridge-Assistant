const fs = require("node:fs");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const source = fs.readFileSync("panel/main.js", "utf8");
const slice = (from, to) => source.slice(source.indexOf(from), source.indexOf(to, source.indexOf(from)));
const naming = vm.runInNewContext(slice("const taskIdPattern =", "function hideHostResizeGripper(") +
    "({taskIdPattern,newTaskId,newestTaskFirst})", {node:{require}});
const current = naming.newTaskId();
assert.match(current, /^PSB-\d{13}-[a-f0-9]{16}$/);
const ids = [current, "ps bridge-1700000000001-ab", "psgpt-1700000000000-a"];
for(const id of ids) assert.ok(naming.taskIdPattern.test(id));
assert.ok(!naming.taskIdPattern.test("../"+current));
assert.deepEqual(ids.slice().reverse().map(id=>({name:id+".png"})).sort(naming.newestTaskFirst).map(f=>f.name),ids.map(id=>id+".png"));
const jsx = fs.readFileSync("panel/photoshop.jsx","utf8");
const layer = vm.runInNewContext(jsx.slice(jsx.indexOf("function generatedLayerName("),jsx.indexOf("function visibleBackground("))+";generatedLayerName");
assert.equal(layer(current,"背景去杂","grs",2048,1024),"PSB_背景去杂_2048×1024_GRS API_"+current.slice(4));
assert.equal(layer(ids[1],"","gemini",1024,768),"AI插件生成_自定义_1024×768_Gemini API_1700000000001-ab");
const materials = slice("function sourceMaterials(", "function syncSourceControls(");
const taskSource = slice("function newTaskId(", "function displayTaskName(") +
    slice("async function generateTask(", "const taskButtons =");
const previewSource = slice("async function previewTaskInputs(", "async function generateTask(");

async function exercisePreview(button, approved) {
    const elements = new Map();
    const objectURLs = [], revoked = [];
    const element = () => ({
        children: [], append(...nodes) { this.children.push(...nodes); },
        appendChild(node) { this.children.push(node); },
        replaceChildren() { this.children.length = 0; }, focus() {},
        showModal() { this.open = true; },
        addEventListener(name, callback) { this.closed = callback; },
        close(value) { this.returnValue = value; this.open = false; this.closed(); }
    });
    const get = id => {
        if (!elements.has(id)) elements.set(id, element());
        return elements.get(id);
    };
    const context = vm.createContext({
        $:get, document:{createElement:element}, path:require("node:path"), Blob,
        disk:{readFileSync:()=>new Uint8Array([1,2,3])},
        URL:{createObjectURL:()=>{objectURLs.push("blob:"+objectURLs.length);return objectURLs.at(-1);},
            revokeObjectURL:url=>revoked.push(url)}
    });
    const action = vm.runInContext(previewSource+
        'previewTaskInputs({nativePath:"job"},[{file:"reference.png",label:"选区",kind:"选区"},{file:"attachment-1.png",label:"当前图层",kind:"图层"},{file:"attachment-2.jpg",label:"参考图.jpg",kind:"本地参考图"}],"第一行提示词\\n第二行","Gemini")',context);
    assert.ok(get("inputPreview").open);
    assert.deepEqual(get("inputPreviewGrid").children.map(group=>group.children[0].textContent),["选区","图层","本地参考图"]);
    assert.equal(get("inputPreviewPromptText").textContent,"第一行提示词\n第二行");
    get(button).onclick();
    assert.equal(await action,approved);
    assert.deepEqual(revoked,objectURLs);
    assert.equal(get("inputPreviewGrid").children.length,0);
}

async function exercise(mask, optimizing = false, redraw = false, approved = true, completed = false, action = "", scenario = "") {
    const captureCalls = [];
    let reads=0, history;
    let task, preview, previewPrompt, previewLabel, placed, cleaned = false;
    const inputs = new Map();
    const root = { createFolder: async name => ({ name }) };
    const globals = {
        $: id => {
            if (!inputs.has(id)) inputs.set(id, { value: "", checked: false, options: [{textContent:"Gemini"}], selectedIndex:0 });
            return inputs.get(id);
        },
        legacySources:{text:1,promptImages:9,imagesOnly:8,layer:3,layerOnly:2,selection:13,edit:13},
        references:["local.png"], appliedPreset:"", matchingPresetName:()=>"", roleActions:{characterPrompt:"角色",characterComposite:"半合成"},
        checkBridge:async()=>({apiProviders:true,geminiImages:true,protocol:2,promptOptimization:true,placementPreview:true,roleActions:true,characterLayerWriting:true}),
        window:{PSStudio:{
            snapshot:(doc,sessionId)=>({documentId:doc?.id,sessionId}),
            prepare:async()=>({}), enqueue:async()=>false,
            applyOptimization:(before,after,context)=>{history={before,after,context};return true;}
        }},
        typingChinese:()=>false,
        getContext:async()=>{
            reads++;
            if(scenario==="unavailable")throw Error("PS unavailable");
            const id=scenario==="switch"&&reads>1?2:1;
            return {doc:scenario==="empty"?null:{id,width:100,height:100},sessionId:"session-1"};
        }, maxReferences:8, getFolder:async()=>root,
        setSourceControlsDisabled(){},renderReferences(){},show(){},setProgress(){},
        capture:async(job,doc,mode,file)=>{captureCalls.push([mode,file||"reference.png"]);return null;},
        stageReferences:async(job,files,offset)=>({names:files.map((_,i)=>"attachment-"+(i+offset+1)+".png"),screenshots:[]}),
        path:require("node:path"),
        previewTaskInputs:async(job,images,prompt,provider,label)=>{preview=images;previewPrompt=prompt;previewLabel=label;return approved;},
        write:async(job,name,data)=>{if(name==="task.json")task=JSON.parse(data);},
        readJson:async()=>({stage:completed?"done":"cancelled",width:100,height:100,optimizedPrompt:"根据图片写出的提示词"}),
        removeTask:async()=>{cleaned=true;},running:null,
        saveDraft(){}, selectTab(){}, revealField(){},
        placementOwner:()=>"test-owner",placementOptions:()=>({mask:"white"}),
        autoPlaceResult:async(job,task,result)=>{placed={job,task,result};},
        crypto:{randomUUID:()=>"a".repeat(32)},node:{require:()=>({randomBytes:()=>({toString:()=>"a".repeat(24)})})}
    };
    globals.$("prompt").value="用户提示词";
    if(action) {
        globals.$("roleName").value="测试作品 · 测试角色";
        globals.$("linkSkill").checked=true;
        globals.$("halfComposite").checked=action==="characterComposite";
        globals.$("promptSkill").value="不应发送的技能";
    }
    globals.$("imageProvider").value=globals.$("optimizeProvider").value="gemini";
    const ctx=vm.createContext(globals);
    await vm.runInContext(materials+taskSource+`generateTask(${optimizing},${JSON.stringify(action)},"${redraw?"redraw":"mix"}-${mask}")`,ctx);
    if (!approved) {
        assert.equal(task, undefined);
        assert.ok(cleaned);
        assert.ok(preview.length);
        return;
    }
    assert.ok(task);
    assert.match(task.id, /^PSB-\d{13}-[a-f0-9]+$/);
    if(optimizing && completed && action!=="identify"){
        assert.equal(history.after,"根据图片写出的提示词");
        const hasDoc=!["empty","unavailable"].includes(scenario);
        assert.equal(history.context.documentId,hasDoc?1:undefined);
        assert.equal(history.context.sessionId,scenario==="unavailable"?undefined:"session-1");
        assert.equal(reads,hasDoc?2:1);
        assert.equal(globals.$("prompt").value,scenario==="switch"?"用户提示词":history.after);
        if(!action && !(mask&6))assert.equal(task.documentId,null);
    }else assert.equal(reads,1);
    if(action==="identify"){
        assert.equal(globals.$("roleName").value,"根据图片写出的提示词");
        assert.equal(globals.$("prompt").value,"用户提示词");
        return;
    }
    if(action) {
        assert.equal(task.analysisSource,"layer");
        assert.equal(task.roleAction,action);
        assert.equal(task.roleName,"测试角色");
        assert.equal(task.prompt,"");
        assert.equal(task.skill,"");
        assert.equal(task.linkedSkill,false);
        assert.deepEqual(task.attachments,[]);
        assert.deepEqual(captureCalls,[["layer","reference.png"]]);
        assert.equal(preview.length,1);
        assert.equal(previewPrompt,"测试角色");
        assert.equal(previewLabel,"角色名");
        assert.equal(globals.$("prompt").value,"根据图片写出的提示词");
        assert.equal(globals.$("roleName").value,"测试作品 · 测试角色");
        return;
    }
    if(completed && !optimizing) {
        assert.equal(placed.task.id,task.id);
        assert.equal(placed.task.placementOptions.mask,"white");
        assert.equal(placed.task.autoPlace,true);
        assert.equal(cleaned,false);
    }
    assert.equal(preview.length, Number(!!(mask&2))+Number(!!(mask&4))+Number(!!(mask&8)));
    assert.equal(previewPrompt,mask&1?"用户提示词":"");
    assert.deepEqual(Array.from(preview,image=>image.kind),[
        ...(mask&4?["选区"]:[]),...(mask&2?["图层"]:[]),...(mask&8?["本地参考图"]:[])
    ]);
    assert.equal(task.prompt==="用户提示词", !!(mask&1));
    assert.deepEqual(captureCalls.map(x=>x[0]), mask&4 ? [redraw&&!optimizing?"edit":"selection",...(mask&2?["layer"]:[])] : mask&2 ? ["layer"]:[]);
    const secondLayer=Boolean((mask&6)===6);
    assert.deepEqual(task.attachments,[...(secondLayer?["attachment-1.png"]:[]),...(mask&8?[`attachment-${secondLayer?2:1}.png`]:[])]);
    assert.equal(task.kind==="optimize",optimizing);
}
(async()=>{
    for(let mask=1;mask<=15;mask++){await exercise(mask);await exercise(mask,true,false,true,true);}
    for(const mask of [4,5,6,7,12,13,14,15]) await exercise(mask,false,true);
    await exercise(15,false,false,false);
    await exercise(15,false,false,true,true);
    for(const action of ["characterPrompt","characterComposite"]){
        for(let mask=1;mask<=15;mask++) await exercise(mask,true,false,true,true,action);
    }
    await exercise(1,true,false,true,true,"identify");
    for(const scenario of ["empty","unavailable","switch"])await exercise(1,true,false,true,true,"",scenario);
    await exercise(7,true,false,true,true,"","switch");
    await assert.rejects(exercise(2,true,false,true,true,"","unavailable"),/PS unavailable/);
    console.log("PASS studio optimization history, prompt refill, role identification, document switching and unavailable host");
    await exercisePreview("inputPreviewConfirm", true);
    await exercisePreview("inputPreviewCancel", false);
    console.log("PASS 15 generation + 15 optimization + 8 redraw combinations, confirmation cancellation, and both character actions across all source settings");
})().catch(error=>{console.error(error);process.exitCode=1;});

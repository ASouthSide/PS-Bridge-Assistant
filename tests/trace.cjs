const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const P=require("../panel/pixels"),{PNG}=require("../vendor/playwright-core/lib/utilsBundle");
const recipe=Object.freeze({kind:"layer",prompt:"缠绕的光丝"});
assert.equal(P.generationRequest(recipe),recipe);
for(let n=0;n<=100;n++){
    const task={...recipe,generationStrength:n,transparentFx:true};
    const actual=P.generationRequest(task);
    assert.match(actual.prompt,/仅绘制/);assert.equal(actual.background,"pure black");
    assert.equal(actual.prompt.includes(n+"/100"),n!==50);
    assert.deepEqual(P.generationRequest(task),actual);assert.equal(task.prompt,recipe.prompt);
    const opt={...task,kind:"optimize"};assert.equal(P.generationRequest(opt),opt);
}
for(const n of [-1,101,20.5,"3"])assert.throws(()=>P.generationRequest({...recipe,generationStrength:n}));
const raw=Buffer.alloc(256*4);
for(let i=0;i<256;i++)raw.set([i,Math.floor(i/2),0,255],i*4);
const plate=PNG.sync.read(PNG.sync.write({width:256,height:1,data:raw}));
assert.equal(P.effectAlpha(plate.data),"black");
const output=PNG.sync.read(PNG.sync.write(plate));
for(let i=0;i<256;i++){
    const alpha=output.data[i*4+3];assert.equal(alpha,i<9?0:i);
    if(!alpha)continue;
    for(let k=0;k<3;k++)assert(Math.abs(output.data[4*i+k]*alpha/255-raw[4*i+k])<1);
}
const copy=Buffer.from(output.data);
assert.equal(P.effectAlpha(output.data),"native");assert.deepEqual(copy,output.data);
for(const a of [[0,0,0,255],[231,233,231,255],[0,0,0,0]])assert.throws(()=>P.effectAlpha(a));
const values=P.traceBaseline(raw,raw);assert.throws(()=>P.traceBaseline([0,0,0,0],raw));
assert.deepEqual(P.curves(raw,P.tracePlan(values,100).channels),new Uint8ClampedArray(raw));
const warm=P.traceBaseline(Buffer.from([80,80,80,255]),Buffer.from([126,80,45,255]));
assert(warm[0][3]>128&&warm[2][3]<128);
assert.deepEqual(P.curves(raw,P.tracePlan(warm,0).channels),new Uint8ClampedArray(raw));
const fence=String.fromCharCode(96).repeat(3);
assert.deepEqual(P.traceResponse(fence+"json\n"+JSON.stringify({channels:warm})+"\n"+fence),warm);
for(const v of ["", "null",'{"channels":[[1,2]]}',JSON.stringify({channels:[...warm.slice(0,2),Array(7).fill(-5)]})])assert.throws(()=>P.traceResponse(v));
const extreme=Array(3).fill([255,0,160,25,30,210,0]);
for(const row of P.tracePlan(extreme,100).channels)row.forEach(([x,y],i)=>assert(y>=0&&y<=255&&(!i||y>row[i-1][1])));
const {presets}=JSON.parse(fs.readFileSync("默认预设-53条.json","utf8"));
for(const k of ["prompt","name"])assert.equal(new Set(presets.map(p=>p[k])).size,53);
const js=fs.readFileSync("panel/main.js","utf8");
const lib=vm.runInNewContext(js.slice(js.indexOf("const defaultLibrary"),js.indexOf("let activePresetCategory"))+";({defaultLibrary,renamedPresets,isStockCopy})",{node:{require}});
assert.deepEqual(JSON.parse(JSON.stringify(lib.defaultLibrary)),presets.map(v=>[v.category,v.name,v.prompt]));
assert.equal(lib.renamedPresets.size,64);
for(const name of lib.renamedPresets.values())assert(presets.some(v=>v.name===name));
if(process.argv[2]){
 const old=JSON.parse(fs.readFileSync(process.argv[2],"utf8")).presets;
 for(const v of old){assert(lib.isStockCopy(v),v.name);assert(!lib.isStockCopy({...v,prompt:v.prompt+" edit"}))}
}
console.log("PASS 101 strengths, repeat isolation, PNG alpha roundtrip, curves, invalid responses, 64 aliases and 53 unique stock presets");

// Exercise the real queue handler against an in-memory provider, with no credentials.
(async()=>{
 const path=require("node:path"),root=fs.mkdtempSync(path.join(require("node:os").tmpdir(),"psb-fx-"));
 const source=fs.readFileSync("CodexWorker.js","utf8").split("async function main()")[0];
 const local=require("node:module").createRequire(path.resolve("CodexWorker.js"));
 const generated=[],analyzed=[];
 const mock={
    generate:async task=>{generated.push(task);return PNG.sync.write({data:raw,width:256,height:1})},
    optimize:async(_provider,prompt,files)=>{analyzed.push({prompt,files});return JSON.stringify({channels:warm})}
 };
 const inject=name=>{
    if(name==="./Bridge-API")return mock;
    if(name==="node:child_process")return {spawn(){throw Error("No clients in this test")}};
    if(name==="./Image-Cache")return {};
    if(name.startsWith("node:")||["./panel/pixels","./vendor/playwright-core/lib/utilsBundle"].includes(name))return local(name);
    throw Error("Unexpected dependency: "+name)
 };
 const worker=new Function("require","process",source+"\nreturn run;")(inject,{argv:["","",root],env:{CODEX_HOME:root}});
 async function submit(index,params){
    const id="PSB-1730000000000-abc"+index,dir=path.join(root,id);
    fs.mkdirSync(dir);
    const task={...params,id,provider:"openai"};
    fs.writeFileSync(path.join(dir,"task.json"),JSON.stringify(task));
    if(task.analysisSource)for(const f of ["reference.png",...task.attachments])fs.writeFileSync(path.join(dir,f),PNG.sync.write({data:raw,width:256,height:1}));
    await worker(dir,id);
    const status=JSON.parse(fs.readFileSync(path.join(dir,"status.json")));
    assert.equal(status.stage,"done",status.message);
    if(params.kind==="optimize")return status.optimizedPrompt;
    const base=path.join(root,"results",id);
    assert.deepEqual(PNG.sync.read(fs.readFileSync(base+".png")).data,copy);
    return JSON.parse(fs.readFileSync(base+".json"));
 }
 const archived=await submit(1,{kind:"text",prompt:"light",generationStrength:75,transparentFx:true});
 assert.equal(archived.prompt,"light");assert.equal(archived.transparentFx,true);assert.equal(archived.generationStrength,75);
 await submit(2,archived);
 assert.equal(generated.length,2);assert.equal(generated[0].prompt,generated[1].prompt);
 assert.equal(generated[0].prompt.split("75/100").length,2);
 const result=await submit(3,{kind:"optimize",analysisSource:"layer",traceColor:true,conversation:true,prompt:"RGB",attachments:["attachment-1.png"]});
 assert.deepEqual(P.traceResponse(result),warm);assert.equal(analyzed.length,1);
 assert.deepEqual(analyzed[0].files.map(f=>path.basename(f)),["reference.png","attachment-1.png"]);
 console.log("PASS offline queue, generated alpha, archive/replay, two-image AI dispatch");
})().catch(e=>{console.error(e);process.exitCode=1});

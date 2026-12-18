"use strict";
// Offline regressions. No provider, Photoshop, or real user settings.
const fs=require("node:fs"),path=require("node:path"),os=require("node:os"),vm=require("node:vm"),assert=require("node:assert/strict");
const studio=fs.readFileSync("panel/studio.js","utf8"),worker=fs.readFileSync("CodexWorker.js","utf8");
const load=(s,a,b,ctx)=>{const start=s.indexOf(a),end=s.indexOf(b,start);assert.ok(start>=0&&end>start,a);vm.runInNewContext(s.slice(start,end),ctx);return ctx};
require("../panel/elements.js");
const P=globalThis.PSBridgeElements;
const w=100,h=100,gray=new Uint8Array(w*h*4).fill(128);
for(let i=3;i<gray.length;i+=4)gray[i]=255;
function rect(pixels,x,y,width,height,color){
    for(let b=y;b<y+height;b++)for(let a=x;a<x+width;a++)pixels.set([...color,255],(b*w+a)*4);
}
for(const width of [0,20,40]){
    const after=gray.slice();rect(after,30,0,width,100,[224,40,40]);
    assert.equal(P.tonePlan(gray,after).kind,"balanced");
}
const cast=gray.slice();rect(cast,0,0,w,h,[160,124,120]);
assert.ok(P.tonePlan(gray,cast).balance);
assert.equal(P.tonePlan(gray,cast,new Uint8Array(w*h).fill(255)).kind,"skip");
const after=gray.slice();
for(const i of [0,1,2,3,4])rect(after,10+i*15,10+(i===1?15:0),i===0?15:10,i===0?15:10,[224,40,40]);
rect(after,40,50,20,20,[152,152,152]);rect(after,5,70,1,1,[152,152,152]);
const {mask}=P.difference(gray,after,w);
const {regions}=P.components(mask,w,h);
assert.equal(regions.length,6);assert.equal(mask[7005],0);assert.equal(regions[5].n,400);
const mode={};
const {elements}=load(studio,"function elements(","const activeSteps=",{PSBridgeElements:P,$:id=>id==="elementStatus"?{}:null,row:()=>({}),button(){},choice:()=>mode});
for(const merge of [true,false]){
    const c={before(){},setPointerCapture(){}},a={aw:w,ah:h,mask:mask.slice(),ids:P.components(mask,w,h).ids};
    let boxes=regions.map((r,i)=>({...r,name:"custom"+i}));
    elements(c,a,()=>boxes,v=>boxes=v,p=>p);
    if(merge){mode.selectedIndex=4;mode.value="合并两块";c.onpointerdown({x:11,y:11});c.onpointerdown({x:41,y:11})}
    else boxes.splice(0,1);
    const names=Array.from(boxes,b=>b.name);assert.equal(names.length,5);
    mode.selectedIndex=2;mode.value="涂抹排除";c.onpointerdown({x:95,y:95});c.onpointerup({x:95,y:95});
    assert.deepEqual(Array.from(boxes,b=>b.name),names);
}
console.log("PASS R01 R02 R07 stable tone, intentional colors, separated corners, supported faint light, persistent merges and removals");
const main=fs.readFileSync("panel/main.js","utf8");
const data={variables:{A:"{{color}}"},params:{A:["red"]},favorites:["A"],examples:{A:"private-path"}};
const extra=load(studio,"function renamePreset(","function snapshot(",{data,save(){}});
extra.renamePreset("A","B");extra.mergeExtras({variables:{B:"overwrite",C:"ok"},favorites:["C"]},new Set(["B","C"]));
assert.equal(data.variables.B,"{{color}}");assert.equal(data.variables.C,"ok");assert.ok(data.favorites.includes("B"));assert.doesNotMatch(JSON.stringify(extra.presetExtras()),/private-path/);
const cache=require("../Image-Cache");
const root=fs.mkdtempSync(path.join(os.tmpdir(),"ps-bridge-regression-"));
const jobId="ps bridge-1790000000000-a",childId="ps bridge-1790000000001-b";
class Entry{constructor(nativePath){this.nativePath=nativePath;this.name=path.basename(nativePath)}}
const file=(dir,name)=>path.join(dir.nativePath,name),job=new Entry(path.join(root,jobId)),dir=new Entry(root);
const put=(d,k,v)=>fs.writeFileSync(file(d,k),JSON.stringify(v));
async function run(){
    const io={require,node:{require},disk:fs,file,Entry,readJson:async(d,k)=>fs.existsSync(file(d,k))?JSON.parse(fs.readFileSync(file(d,k))):null,
        taskIdPattern:/^ps bridge-\d{13}-[a-f0-9]+$/,writeCacheJson:put,confirm:()=>false};
    load(studio,"const digest=","async function prepare(",io);
    load(studio,"const activeSteps=","function workflow(",io);
    const {inputFiles}=load(worker,"async function inputFiles(","function imagePrompt(",{fs:fs.promises,path,require,attachmentName:/^attachment-\d+\.png$/});
    fs.mkdirSync(job.nativePath);fs.mkdirSync(file(dir,"workflow-steps"));
    fs.writeFileSync(file(job,"reference.png"),"original");fs.writeFileSync(file(job,"attachment-1.png"),"second");
    const t={id:jobId,kind:"layer",attachments:["attachment-1.png"],workflowStep:"abc",documentId:1};
    t.manifest=["reference.png",...t.attachments].map(name=>io.asset(job,{file:name,kind:"test"},{naturalWidth:6000,naturalHeight:4000}));
    assert.equal((await inputFiles(job.nativePath,t)).length,2);
    await assert.rejects(inputFiles(job.nativePath,{...t,manifest:t.manifest.slice().reverse()}),/不一致/);
    fs.writeFileSync(file(job,"reference.png"),"replaced");
    await assert.rejects(inputFiles(job.nativePath,t),/不一致/);
    put(job,"task.json",t);put(job,"status.json",{stage:"done"});fs.writeFileSync(file(job,"result.png"),"synthetic");
    put(dir,"workflow-steps/abc.json",{id:jobId,hash:io.fileDigest(file(job,"result.png"))});
    let calls=0;io.request=async()=>{calls++;throw Error("unexpected submission")};
    const resume=()=>io.workflowStep(dir,"abc",{documentId:2,photoshopSession:"new"},()=>{});
    const result=await resume();assert.equal(result.task.documentId,2);
    fs.writeFileSync(file(job,"result.png"),"changed");await assert.rejects(resume(),/缓存成图/);
    put(job,"status.json",{stage:"error"});await assert.rejects(resume(),/未重发/);
    put(job,"remote.json",{id:"token"});await assert.rejects(resume(),/取回/);assert.equal(calls,0);
    put(job,"status.json",{stage:"done"});put(job,"placed.json",{placedAt:1});
    const child=new Entry(file(dir,childId));fs.mkdirSync(child.nativePath);put(child,"task.json",{id:childId,sourceTask:jobId});
    put(job,"evict-image-cache",1);const stats=await cache.maintain(root,new Set(),()=>{});
    assert.equal(stats.inventory.find(r=>r.id===jobId).held,true);assert.ok(fs.existsSync(job.nativePath));
    console.log("PASS R05 R09 R10 R12 R13 checkpoint, hash verification, template migration, no blind retry, dependency hold");
}
run().finally(()=>fs.rmSync(root,{recursive:true,force:true})).catch(e=>{console.error(e);process.exitCode=1});

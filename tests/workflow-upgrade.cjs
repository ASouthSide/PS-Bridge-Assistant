const fs=require("node:fs"),assert=require("node:assert/strict");
const studio=fs.readFileSync("panel/studio.js","utf8"),main=fs.readFileSync("panel/main.js","utf8"),html=fs.readFileSync("panel/index.html","utf8"),ps=fs.readFileSync("panel/photoshop.jsx","utf8");
assert.match(html,/id="count" type="number" min="1" step="1"/);
assert.doesNotMatch(html,/id="(?:pageSort|sortPanel|layoutOptions)"/);
assert.match(html,/id="previewZoom" type="range"/);
assert.match(html,/id="togglePromptVersion"/);
assert.match(main,/options\.smartObject=!!options\.smartObject/);
assert.match(main,/recipe\?\.placementOptions\?\.smartObject\?\?/);
assert.match(studio,/Number\.isSafeInteger\(count\)/);
assert.match(studio,/prompt:prompt\.value\.trim\(\)\?prompt\.value:batchPrompt/);
const enqueueCode=studio.slice(studio.indexOf("async function enqueue("),studio.indexOf("async function manyDocs("));
async function simulate(n,failAt){
  const jobs=[],writes=[],removed=[],running={cancelled:false};
  const createFolder=async id=>{const j={name:id,nativePath:id,getEntries:async()=>[]};jobs.push(j);return j};
  const root={createFolder},job=await createFolder("base");
  const enqueue=new Function("running","getFolder","newTaskId","disk","file","writeCacheJson","write","removeTask","show","setProgress","board",enqueueCode+";return enqueue;")(running,async()=>root,()=>String(jobs.length),{copyFileSync(){}},()=>"", (job,name,task)=>job.task=task, async(job,name)=>{if(name==="ready"&&failAt===writes.filter(w=>w.name==="ready").length)throw Error("模拟失败");writes.push({id:job.name,name});},async job=>removed.push(job.name),()=>{},()=>{},async()=>{});
  const batch={};let error;
  try{await enqueue(job,{kind:"text",studioCount:n,documentId:5,photoshopSession:"token"},batch)}catch(e){error=e}
  return {jobs,writes,removed,running,batch,error};
}
(async()=>{
const r=await simulate(7);
assert.equal(r.jobs.length,7);assert.equal(r.writes.filter(w=>w.name==="ready").length,7);
assert.ok(r.jobs.every(j=>j.task.autoPlace&&j.task.documentId===5&&j.task.photoshopSession==="token"));
assert.ok(r.batch.accepted);
const interrupted=await simulate(6,2);
assert.equal(interrupted.writes.filter(w=>w.name==="ready").length,2);
assert.equal(interrupted.writes.filter(w=>w.name==="cancel").length,2);
assert.equal(interrupted.removed.length,2); // failed sibling and unpublished original only
assert.ok(interrupted.running.published);
assert.match(interrupted.error.message,/避免重复计费/);
const placementCode=ps.slice(ps.indexOf("function placementType("),ps.indexOf("function colorPlacement("));
const doc={};
const layer={kind:"normal",name:"test",rasterize(){this.kind="normal"}};
const factory=convert=>new Function("LayerKind","RasterizeType","s","executeAction","ActionDescriptor","DialogModes",placementCode+";return placementType;")({SMARTOBJECT:"smart",NORMAL:"normal"},{ENTIRELAYER:1},v=>v,()=>{if(convert)doc.activeLayer.kind="smart"},function(){},{NO:0});
assert.equal(factory(true)(doc,layer,{smartObject:true}).kind,"smart");
assert.equal(factory(true)(doc,layer,{smartObject:false}).kind,"normal");
assert.throws(()=>factory(false)(doc,layer,{smartObject:true}),/未返回可编辑智能对象/);
console.log("PASS workflow: seven-output queue + partial publication custody, smart object conversion verification, UI and per-document prompts");
})().catch(e=>{console.error(e);process.exitCode=1});

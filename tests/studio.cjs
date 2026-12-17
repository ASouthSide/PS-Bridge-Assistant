const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const P=vm.runInNewContext(fs.readFileSync("panel/pixels.js","utf8")+"\nPSPixels");
assert.equal(P.initials("背景杂物清理"),"bjzwql");
assert.match(P.limit("runninghub",15,1,false),/14.*15/);
assert.equal(P.limit("runninghub",14,1,false),"");
assert.match(P.limit("gemini",1,15*1048576,false),/14 MB/);
const n=100*100*4,lock=new Uint8Array(n).fill(255),b=new Uint8Array(n),a=new Uint8Array(n);
for(let i=0;i<n;i+=4){b[i+3]=255;b[i]=b[i+1]=b[i+2]=Math.floor((Math.sin(i*i)*.5+.5)*255)}
a.set(b.subarray(0,n-8),8);
const m=P.mesh(a,b,100,100);assert.ok(m.count>4);
assert.deepEqual([...P.mesh(a,b,100,100,lock).out],[...a]);
assert.throws(()=>P.mesh(lock,lock,100,100),/纹理/);
assert.ok(P.edge({aw:100,ah:100,after:a,before:b}).length);
const src=fs.readFileSync("panel/photoshop.jsx","utf8"),part=src.slice(src.indexOf("    function placeWithReceipt("),src.indexOf("    function placeElements("));
let calls=0,another=false;
const doc={id:42,activeLayer:{name:"任务",id:52}},context={app:{activeDocument:doc},$:{global:{}},selectDocument:()=>doc,generatedLayerName:()=>"任务",visitLayers:(d,p,cb)=>{if(calls)cb(doc.activeLayer)},confirm:()=>another,placeFile:()=>(calls++,"校色未完成")};
vm.runInNewContext(part,context);const place=()=>context.placeWithReceipt("folder",42,0,0,"text","",10,10,null,"test","","",{});
assert.match(place(),/^42\|52\|.*校色未完成/);assert.match(place(),/未重复/);assert.equal(calls,1);another=true;place();assert.equal(calls,2);
console.log("PASS preflight, initials, local edge/mesh/face lock, simulated receipt interruption, warnings and explicit duplicate");

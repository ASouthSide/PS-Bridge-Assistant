"use strict";
const fs=require("fs"),assert=require("node:assert/strict"),{chromium}=require("../vendor/playwright-core");
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.PSBRIDGE_TEST_BROWSER||"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",headless:true,args:["--disable-background-networking"]});
 try{
  const page=await browser.newPage({viewport:{width:720,height:1000}});
  await page.route("**/*",r=>r.abort());
  await page.setContent(fs.readFileSync("panel/index.html","utf8").replace(/<script src=.*?<\/script>/g,""));
  await page.addStyleTag({content:"*{animation:none!important;transition:none!important}"});
  await page.addScriptTag({content:fs.readFileSync("panel/elements.js","utf8")});
  const main=fs.readFileSync("panel/main.js","utf8");
  const src=main.slice(main.indexOf("function showElementEditor("),main.indexOf("let lastPlacementWarning"));
  await page.evaluate(src=>{
   window.$=id=>document.getElementById(id);
   window.placeElementRegions=async(entry,analysis,regions)=>{
       window.receipt={ids:Array.from(analysis.ids),regions,objectMode:analysis.objectMode};
       return {count:regions.length};
   };
   const c=document.createElement("canvas");c.width=100;c.height=80;
   const g=c.getContext("2d");g.fillStyle="#ddd";g.fillRect(0,0,100,80);
   g.fillStyle="#f00";g.fillRect(10,10,25,20);g.fillStyle="#00f";g.fillRect(35,10,25,20);
   g.fillStyle="#0b0";g.fillRect(60,50,25,20);
   window.editor=Function(src+";return showElementEditor;")();
   window.pending=editor({}, {aw:100,ah:80,result:c,after:g.getImageData(0,0,100,80).data,fraction:1});
  },src);
  assert.equal(await page.locator("#elementList input").count(),3);
  const box=await page.locator("#elementCanvas").boundingBox();
  const scale=Math.min((box.width-2)/100,(box.height-2)/80);
  const pos=(x,y)=>[box.x+(box.width-100*scale)/2+x*scale,box.y+(box.height-80*scale)/2+y*scale];
  assert(box.width-100*scale>10,"fixture has empty margins on both sides");
  await page.locator("#elementMode").selectOption("grow");
  await page.mouse.click(box.x+4,box.y+box.height/2);
  assert.equal(await page.locator("#elementList input").count(),3,"clicking outside the image leaves the mask intact");
  await page.locator("#elementMode").selectOption("select");
  await page.mouse.click(...pos(34.8,20));
  assert.equal(await page.locator("#elementList .row").first().locator("button").first().textContent(),"已选","right half of a pixel still belongs to that pixel");
  await page.locator("#elementList input").first().fill("红色物体");
  await page.locator("#elementMode").selectOption("merge");
  await page.mouse.click(...pos(40,20));
  assert.equal(await page.locator("#elementList input").count(),2);
  await page.locator("#elementUndo").click();
  assert.equal(await page.locator("#elementList input").count(),3);
  await page.locator("#elementMode").selectOption("erase");
  await page.mouse.click(...pos(20,20));
  await page.locator("#elementUndo").click();
  await page.locator("#elementMode").selectOption("outline");
  const edge=[[90,65],[102,65],[102,85],[90,85],[90,65]].map(([x,y])=>pos(x,y));
  await page.mouse.move(...edge[0]);await page.mouse.down();for(const pt of edge.slice(1))await page.mouse.move(...pt);await page.mouse.up();
  const pts=[[10,55],[45,55],[10,75],[10,55]].map(([x,y])=>pos(x,y));
  await page.mouse.move(...pts[0]);await page.mouse.down();for(const pt of pts.slice(1))await page.mouse.move(...pt);await page.mouse.up();
  assert.equal(await page.locator("#elementList input").count(),5);
  await page.locator("#elementApply").click();
  await page.waitForFunction(()=>window.receipt);
  const r=await page.evaluate(()=>window.receipt);
  assert.equal(r.regions.length,5);assert.equal(r.objectMode,true);
  assert.notEqual(r.ids[79*100+99],0,"an outline along the image boundary includes the last pixel");
  assert.equal(r.regions[0].name,"红色物体");
  assert.equal(r.ids[20*100+20],r.regions[0].id);
  assert.equal(r.ids[0],0);assert.notEqual(r.ids[11*100+20],r.ids[11*100+40]);assert.notEqual(r.ids[58*100+12],0);assert.equal(r.ids[72*100+42],0);
  console.log("PASS editor candidates, letterbox hit testing, naming, merge, erase, undo, manual contour and per-object layer request");
  const placeCode=main.slice(main.indexOf("function canvasPng("),main.indexOf("async function readObjectAnalysis("));
  const placed=await page.evaluate(async placeCode=>{
      const c=document.createElement("canvas");c.width=c.height=20;
      const g=c.getContext("2d");g.fillStyle="#fff";g.fillRect(0,0,20,20);g.fillStyle="#b42345";g.fillRect(3,4,12,12);
      const ids=new Int32Array(400),mask=new Uint8Array(400);
      // Triangle situated away from canvas origin; rectangle corners excluded.
      for(let y=4;y<16;y++)for(let x=3;x<15;x++)if(x-3+y-4<12){ids[y*20+x]=1;mask[y*20+x]=1}
      const files=new Map(),path={join:(...parts)=>parts.join("/")},disk={writeFileSync:(f,v)=>files.set(f,v),unlinkSync:()=>{}};
      const placementOptions=()=>({mask:"",align:false,match:true}),sleep=async()=>{},layerInfo=()=>["task","",""];
      let parts;
      const host=async(method,args)=>{parts=args[4];return "1|12|99|synthetic||balanced|0"};
      const f=Function("$","disk","path","placementOptions","sleep","host","layerInfo",placeCode+";return placeElementRegions;")($,disk,path,placementOptions,sleep,host,layerInfo);
      const dialog=$("elementDialog");dialog.showModal();
      await f({job:{nativePath:"mock"},task:{kind:"layer",id:"synthetic",documentId:12}},
           {result:c,w:20,h:20,aw:20,ah:20,ids,mask,objectMode:true},[{id:1,x1:3,y1:4,x2:15,y2:16,name:"triangle"}]);
      dialog.close();
      const b=await createImageBitmap(new Blob([files.get("mock/element-1.png")]));
      const out=document.createElement("canvas");out.width=b.width;out.height=b.height;
      const dst=out.getContext("2d");dst.drawImage(b,0,0);
      return {parts,inside:[...dst.getImageData(1,1,1,1).data],outside:[...dst.getImageData(11,11,1,1).data]};
  },placeCode);
  assert.equal(placed.parts[0].x,3);assert.equal(placed.parts[0].y,4);
  assert.deepEqual(placed.inside,[180,35,69,255]);assert.equal(placed.outside[3],0);
  console.log("PASS transparent PNG, source color and exact object coordinate retained");
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

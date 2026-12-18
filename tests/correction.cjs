const assert=require("node:assert/strict");
const P=require("../panel/pixels");
const {PNG}=require("../vendor/playwright-core/lib/utilsBundle");
for(const mode of ["none","standard","square"])for(const chart of [false,true]){
    const frame=P.frame(300,170,mode,chart);
    const {width,height,bar,x,y,w,h}=frame;
    const img=new PNG({width,height});
    for(let j=0;j<height;j++)for(let i=0;i<width;i++){
        const n=(j*width+i)*4;
        const v=j>=height-bar?P.patches[Math.floor(i/width*9)]+7:(i>=x&&i<x+w&&j>=y&&j<y+h)?67:128;
        img.data.fill(v,n,n+3);img.data[n+3]=255;
    }
    const out=P.restoreFrame(PNG.sync.read(PNG.sync.write(img)),frame);
    assert.equal(out.width,w);assert.equal(out.height,h);
    assert.ok(out.data.every((v,i)=>v===(i%4===3?255:67)));
    if(chart){
        assert.deepEqual(out.channels[1][1],[31,24]);
        img.data.fill(255);assert.equal(P.restoreFrame(img,frame).channels,null);
    }
    assert.throws(()=>P.restoreFrame({...img,width:width*2},frame),/比例/);
    assert.ok(PNG.sync.write({...out,data:Buffer.from(out.data.buffer)}).length>0);
}
const a=new Uint8ClampedArray(6400),b=new Uint8ClampedArray(a.length);
for(let i=0;i<a.length;i+=4){
    a.fill(90,i,i+3);b.fill(110,i,i+3);a[i+3]=b[i+3]=255;
}
const corrected=P.curves(a,P.channelPlan(a,b).channels);
assert.equal(corrected[0],110);
assert.equal(P.hybrid(a,b,40,40,1,0)[0],110);
b[0]=230;
assert.equal(P.hybrid(a,b,40,40,1,0)[0],90);
let lut="LUT_3D_SIZE 2\n";
for(let i=0;i<8;i++)lut+=[1-(i&1),1-((i>>1)&1),1-(i>>2)].join(" ")+"\n";
assert.deepEqual([...P.cube(lut,Uint8ClampedArray.of(10,40,90,56),1)],[245,215,165,56]);
assert.throws(()=>P.cube("LUT_3D_SIZE 65",a,1),/不完整/);
console.log("PASS 6 frame/chart combinations, PNG crop, invalid aspect and swatches, RGB, high-frequency guard, 3D LUT");

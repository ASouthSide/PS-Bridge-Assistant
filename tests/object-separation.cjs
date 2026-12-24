"use strict";
const assert=require("node:assert/strict");
require("../panel/elements");
const P=globalThis.PSBridgeElements,w=80,h=60;
function image(bg){const a=new Uint8Array(w*h*4);for(let i=0;i<w*h;i++)a.set(bg,i*4);return a;}
function rect(a,x,y,ww,hh,c){for(let v=y;v<y+hh;v++)for(let u=x;u<x+ww;u++)a.set(c,(v*w+u)*4);}
for(const transparent of [true,false]){
    const a=image(transparent?[0,0,0,0]:[232,232,232,255]);
    // Two different objects touching and one disconnected object with an internal hole.
    rect(a,15,12,18,20,[220,45,25,255]);rect(a,33,12,18,20,[20,80,220,255]);
    // Fine diagonal detail stays attached even when color splits the parent object.
    rect(a,14,11,1,1,[129,120,32,255]);rect(a,13,10,1,1,[129,120,32,255]);
    rect(a,55,40,17,14,[20,160,25,255]);rect(a,59,44,5,4,transparent?[0,0,0,0]:[232,232,232,255]);
    const proposal=P.objectMask(a,w,h);
    assert.equal(proposal.kind,transparent?"alpha":"border");
    const {ids,regions}=P.objectComponents(proposal.mask,a,w,h);
    assert.equal(regions.length,3);
    assert.notEqual(ids[15*w+20],ids[15*w+35]);
    assert.equal(ids[10*w+13],ids[15*w+20],"keep diagonal details belonging to a split object");
    assert.equal(ids[0],0);
    // Enclosed holes must be transparent for both alpha and uniform backgrounds.
    assert.equal(ids[45*w+60],0);
    const seeded=P.regionAt(a,w,h,20,15,28,proposal.mask);
    assert.equal(seeded[15*w+20],1);assert.equal(seeded[15*w+35],0);
}
const poly=P.polygonMask([{x:10,y:10},{x:40,y:10},{x:10,y:40}],w,h);
assert.equal(poly[12*w+12],1);assert.equal(poly[35*w+35],0);assert.equal(poly[0],0);
const complex=image([0,0,0,255]);for(let i=0;i<w*h;i++)complex.set([i%256,(i*17)%256,(i*37)%256,255],i*4);
assert.equal(P.objectMask(complex,w,h).kind,"manual");
console.log("PASS per-object touching color separation, transparent/background masks, point segmentation, nonrectangular outline, complex-scene fallback");

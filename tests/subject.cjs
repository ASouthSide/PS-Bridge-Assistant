const assert=require("node:assert/strict");
const P=require("../panel/pixels.js");
const w=360,h=540;
function raster(dx,dy,scale,degree,staticBackground=false){
 const im=new Uint8ClampedArray(4*w*h);
 const r=degree*Math.PI/180,c=Math.cos(r),s=Math.sin(r);
 function texture(x,y){
     return 120+48*Math.sin(.14*x+.025*y)*Math.sin(.18*y)+42*Math.sin(Math.sin(x*.05)*6+y*.092)+30*Math.cos(x*.07-y*.125);
 }
 for(let i=0;i<w*h;i++){
    const X=i%w-w/2,Y=Math.floor(i/w)-h/2;
    const x=(c*X-s*Y)*scale+dx,y=(s*X+c*Y)*scale+dy;
    const fg=(x/56)**2+((y+114)/67)**2<1 || y>-70&&y<190&&Math.abs(x)<81+Math.cos(y*.04)*10;
    const val=fg?texture(x,y):staticBackground?texture(X+100,Y+34):13;
    im.set([val,val,val,255],4*i);
 }
 return im;
}
let count=0;
for(const fixed of [false,true])for(const [dx,dy,k,angle] of [[0,0,1,0],[16,-24,1,0],[-20,15,1.07,0],[6,14,.94,3],[-14,-9,1.04,-4]]){
 const t=P.subjectFit(raster(dx,dy,k,angle,fixed),raster(0,0,1,0,fixed),w,h);
 assert.ok(t,"no plan "+[dx,dy,k,angle,fixed]);
 const error=Math.hypot(t.dx*w-dx,t.dy*h-dy);
 console.log([fixed,dx,dy,k,angle].join(" "),error.toFixed(2),t.scale.toFixed(4),t.angle.toFixed(2));
 assert.ok(error<2&&Math.abs(t.scale-k)<.012&&Math.abs(t.angle-angle)<1,"unexpected transform");
 count++;
}
assert.equal(P.subjectFit(new Uint8ClampedArray(4*w*h),raster(0,0,1,0),w,h),null);
const manual=P.subjectAnchors([[80,120],[80,220]],[[92,112],[92,222]],w,h);
assert.ok(Math.abs(manual.scale-1.1)<1e-6&&manual.angle===0);
assert.ok(Math.abs((80-w/2)*manual.scale+manual.dx*w+w/2-92)<.001);
assert.throws(()=>P.subjectAnchors([[90,90],[90,90]],[[90,90],[90,90]],w,h));
console.log("PASS "+count+" subject transforms, low texture and two-point correction");

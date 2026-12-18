// Deterministic fixtures, no network and no input from the user's library.
const P=require("../panel/pixels"),assert=require("node:assert/strict");
let seed=57431;
function rnd(){seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296;}
let registration=0,colour=0,geometry=0,changed=0;
const N=120;
let maxShiftError=0,maxToneError=0;
for(let n=0;n<N;n++){
    const w=130+Math.floor(rnd()*105),h=120+Math.floor(rnd()*100);
    const src=new Uint8ClampedArray(w*h*4),ref=new Uint8ClampedArray(src.length);
    const dx=n%11-5,dy=Math.floor(n/11)-5;
    const shift=dx||dy?dx:1;
    const offset=[0,1,2].map(()=>Math.floor(rnd()*37)-18);
    for(let i=0;i<ref.length;i+=4){
        const light=40+Math.floor(rnd()*175);
        for(let c=0;c<3;c++){
            ref[i+c]=light+Math.floor(rnd()*20)-10;
            src[i+c]=ref[i+c]+offset[c];
        }
        src[i+3]=ref[i+3]=255;
    }
    const moved=new Uint8ClampedArray(src.length);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const i=4*(y*w+x);
        if(x+shift>=0 && x+shift<w && y+dy>=0 && y+dy<h)
            moved.set(src.subarray(i,i+4),i+4*(shift+w*dy));
    }
    let good=0;
    try{
        const m=P.mesh(moved,ref,w,h,null,10);
        let error=0;
        for(let i=0;i<ref.length;i+=4){
            for(let c=0;c<3;c++)error+=Math.abs(m.out[i+c]-src[i+c]);
            const x=(i/4)%w,y=Math.floor((i/4)/w);
            if(x+shift>=0&&x+shift<w&&y+dy>=0&&y+dy<h&&m.out[i+3]===255&&
               [0,1,2].every(c=>Math.abs(m.out[i+c]-src[i+c])<=2))good++;
        }
        maxShiftError=Math.max(maxShiftError,error/(3*w*h));
        // Exclude only the strip lost at the edges when the original was translated.
        if(good/((w-Math.abs(shift))*(h-Math.abs(dy)))>=.97)registration++;
    }catch{}
    const area=Math.round(w*h*(.05+.25*rnd()));
    for(let i=0;i<area;i++)src.set([253,0,12,255],i*4);
    const plan=P.channelPlan(src,ref),fixed=P.curves(src,plan.channels);
    let error=0;
    for(let i=4*area;i<src.length;i+=4)for(let c=0;c<3;c++)error+=Math.abs(fixed[i+c]-ref[i+c]);
    const mae=error/(3*(w*h-area));maxToneError=Math.max(maxToneError,mae);
    if(mae<=2)colour++;
    const hybrid=P.hybrid(src,ref,w,h,1,.18);
    if(hybrid.subarray(0,area*4).every((v,i)=>v===src[i]))changed++;
    const meta=P.frame(w,h,["none","standard","square"][n%3],n%2);
    const padded=new Uint8ClampedArray(meta.width*meta.height*4);
    for(let j=0;j<h;j++)padded.set(ref.subarray(j*w*4,(j+1)*w*4),((meta.y+j)*meta.width+meta.x)*4);
    const out=P.restoreFrame({width:meta.width,height:meta.height,data:padded},meta);
    if(out.width===w&&out.height===h&&out.data.every((v,i)=>v===ref[i]))geometry++;
}
console.log(JSON.stringify({N,registration,colour,geometry,changed,maxShiftError,maxToneError}));
for(const score of [registration,colour,geometry,changed])assert.ok(score/N>=.97,"Per-suite acceptance threshold missed");

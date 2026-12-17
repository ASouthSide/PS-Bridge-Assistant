// Pure local operations, also exercised by tests/studio.cjs.
const PSPixels=(()=>{
function limit(provider,count,bytes,opt){
    if(!opt&&provider==="runninghub"&&count>14)return "RunningHub 最多 14 张，当前 "+count+" 张。请返回减少参考图。";
    if(!opt&&provider==="gemini"&&bytes>14*1048576)return "Gemini 内联图片合计超过 14 MB，请减少或压缩参考图。";
    return "";
}
const zh=new Intl.Collator("zh-CN-u-co-pinyin");
function initials(s){
    return [...s].map(c=>{
        if(!/[\u4e00-\u9fff]/.test(c))return c;
        const n=[..."阿八擦搭蛾发噶哈击喀垃妈拿哦趴七然撒塌挖昔压匝"].findIndex(b=>zh.compare(c,b)<0);
        return "abcdefghjklmnopqrstwxyz"[n<0?22:Math.max(0,n-1)]
    }).join("").toLowerCase();
}
const intent=t=>/透明|抠图/.test(t)?"透明抠图":/换背景|替换背景|背景换成/.test(t)?"替换背景":/去杂|清杂|杂物/.test(t)?"背景清杂":/清空背景/.test(t)?"清空背景，需明确是否透明":"其他";
function edge({aw:w,ah:h,after:a,before:b,mask:m}){
    const tiles=new Map(),step=Math.max(24,Math.round(Math.max(w,h)/10));
    const diff=(i,j)=>Math.max(...[0,1,2].map(k=>Math.abs(a[i*4+k]-a[j*4+k])-Math.abs(b[i*4+k]-b[j*4+k])));
    for(let y=3;y<h-3;y++)for(let x=3;x<w-3;x++){
        const i=x+y*w;
        for(const d of [1,w]){
            if(m&&!!m[i-d]===!!m[i+d])continue;
            const l=diff(i,i-d),r=diff(i,i+d);
            if(Math.max(l,r)<40)continue;
            const type=Math.min(l,r)>32?"疑似光边":diff(i+d,i+2*d)>30||diff(i-d,i-2*d)>30?"疑似重影":"疑似断裂";
            const key=Math.floor(x/step)+","+Math.floor(y/step),old=tiles.get(key);
            if(!old)tiles.set(key,{x,y,type,n:1});else old.n++;
        }
    }
    return [...tiles.values()].filter(t=>t.n>=3).sort((a,b)=>b.n-a.n).slice(0,30);
}
function mesh(a,b,w,h,lock){
    const cell=Math.max(20,Math.ceil(Math.max(w,h)/16)),nx=Math.ceil(w/cell)+1,ny=Math.ceil(h/cell)+1,nodes=[];
    const lum=(buf,i)=>(buf[i*4]+2*buf[i*4+1]+buf[i*4+2])/4;
    let count=0;
    for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
        const x=i*cell,y=j*cell,v={dx:0,dy:0};nodes.push(v);
        if(x<14||y<14||x>=w-14||y>=h-14)continue;
        let best=Infinity,zero=Infinity;
        for(let dy=-5;dy<=5;dy++)for(let dx=-5;dx<=5;dx++){
            let error=0,n=0;
            for(let yy=y-8;yy<=y+8;yy+=2)for(let xx=x-8;xx<=x+8;xx+=2){
                const k=yy*w+xx,l=k+dy*w+dx;
                if(a[l*4+3]<128||b[k*4+3]<128)continue;
                error+=Math.abs(lum(a,l)-lum(b,k));n++;
            }
            if(n<60)continue;error/=n;
            if(!dx&&!dy)zero=error;
            if(error<best){best=error;v.dx=dx;v.dy=dy}
        }
        if(!Number.isFinite(zero)||best>=zero*.65||best>38||zero-best<6)v.dx=v.dy=0;else count++;
    }
    if(count<3)throw Error("有效纹理不足或错位不确定，已保留原位置。");
    const out=new Uint8ClampedArray(a.length);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const k=y*w+x,p=Math.floor(y/cell)*nx+Math.floor(x/cell),u=x%cell/cell,t=y%cell/cell;
        const f=axis=>((1-u)*((1-t)*nodes[p][axis]+t*nodes[p+nx][axis])+u*((1-t)*nodes[p+1][axis]+t*nodes[p+1+nx][axis]))*(1-(lock?.[k*4]||0)/255);
        const xx=Math.max(0,Math.min(w-1,x+f("dx"))),yy=Math.max(0,Math.min(h-1,y+f("dy")));
        const l=Math.floor(yy)*w+Math.floor(xx),r=Math.min(w-1,Math.floor(xx)+1)-Math.floor(xx),d=yy<h-1?w:0;
        for(let c=0;c<4;c++){
            const mix=n=>(1-xx%1)*a[n*4+c]+xx%1*a[(n+r)*4+c];
            out[k*4+c]=(1-yy%1)*mix(l)+yy%1*mix(l+d);
        }
    }
    return {out,count,nodes,nx,cell};
}
return {edge,limit,initials,intent,mesh};
})();
if(typeof module!=="undefined"&&module.exports)module.exports=PSPixels;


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
function mesh(a,b,w,h,lock,divisions=16){
    const cell=Math.max(20,Math.ceil(Math.max(w,h)/divisions)),nx=Math.ceil(w/cell)+1,ny=Math.ceil(h/cell)+1,nodes=[];
    const lum=(buf,i)=>(buf[i*4]+2*buf[i*4+1]+buf[i*4+2])/4;
    let count=0,eligible=0;
    const votes=new Map();
    for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
        const x=i*cell,y=j*cell,v={dx:0,dy:0};nodes.push(v);
        if(x<14||y<14||x>=w-14||y>=h-14)continue;
        eligible++;
        let best=Infinity,zero=Infinity,second=Infinity;
        for(let dy=-5;dy<=5;dy++)for(let dx=-5;dx<=5;dx++){
            let error=0,sum=0,n=0;
            for(let yy=y-8;yy<=y+8;yy+=2)for(let xx=x-8;xx<=x+8;xx+=2){
                const k=yy*w+xx,l=k+dy*w+dx;
                if(a[l*4+3]<128||b[k*4+3]<128)continue;
                const delta=lum(a,l)-lum(b,k);sum+=delta;error+=delta*delta;n++;
            }
            if(n<60)continue;
            // Remove brightness bias before comparing structure.
            error=Math.sqrt(Math.max(0,error/n-(sum/n)**2));
            if(!dx&&!dy)zero=error;
            if(error<best){second=best;best=error;v.dx=dx;v.dy=dy}else if(error<second)second=error;
        }
        if(!Number.isFinite(zero)||best>=zero*.65||best>38||zero-best<6||second-best<1.2)v.dx=v.dy=0;
        else{
            count++;v.reliable=true;
            const key=v.dx+","+v.dy;
            votes.set(key,(votes.get(key)||0)+1);
        }
    }
    if(count<3)throw Error("有效纹理不足或错位不确定，已保留原位置。");
    // A coherent translation also applies at the perimeter, where full patches do not fit.
    const [key,support]=[...votes].sort((a,b)=>b[1]-a[1])[0];
    if(support>=eligible*.72){
        const [dx,dy]=key.split(",").map(Number);
        for(const v of nodes)if(!v.reliable){v.dx=dx;v.dy=dy}
    }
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
// Geometry is expressed in input pixels. The return image may have been rescaled by the provider.
const patches=[24,50,76,102,128,154,180,206,232];
function frame(w,h,mode,chart){
    const ratio=w/h,ratios=[.5,9/16,2/3,.75,.8,1,1.25,4/3,1.5,16/9,2];
    const target=mode==="square"?1:mode==="standard"?ratios.reduce((a,b)=>Math.abs(Math.log(ratio/a))<Math.abs(Math.log(ratio/b))?a:b):ratio;
    const bar=chart?Math.max(12,Math.round(h*.06)):0;
    const width=Math.max(w,Math.round((h+bar)*target)),height=Math.max(h+bar,Math.round(w/target));
    if(width*height>40000000||Math.max(width,height)>16384)throw Error("扩边后尺寸过大，请改用原比例。");
    return {width,height,x:Math.floor((width-w)/2),y:Math.floor((height-bar-h)/2),w,h,bar};
}
function restoreFrame(img,meta){
    const {width,height,data}=img;
    const {width:W,height:H,x,y,w,h,bar}=meta;
    if(![W,H,x,y,w,h,bar].every(Number.isSafeInteger)||Math.min(w,h)<1||Math.min(x,y,bar)<0||x+w>W||y+h+bar>H||
       W*H>40000000||Math.abs((width/height)/(W/H)-1)>.03)throw Error("生成比例偏差超过 3% 或扩边记录无效，已保留未裁剪原图。");
    const left=Math.round(x*width/W),top=Math.round(y*height/H);
    const cw=Math.round((x+w)*width/W)-left,ch=Math.round((y+h)*height/H)-top;
    if(cw<1||ch<1)throw Error("成图尺寸不足，无法裁回。");
    const out=new Uint8Array(cw*ch*4);
    for(let i=0;i<ch;i++){
        const offset=((top+i)*width+left)*4;
        out.set(data.subarray(offset,offset+cw*4),i*cw*4);
    }
    let channels=null;
    if(bar){
        channels=[0,1,2].map(c=>{
            const pts=[[0,0]];
            for(let j=0;j<patches.length;j++){
                const values=[];
                for(let u=-2;u<=2;u++)for(let v=-2;v<=2;v++){
                    const xx=Math.floor((j+.5+u*.09)*width/patches.length),yy=Math.floor(height*(1-(.5+v*.08)*bar/H));
                    const i=(xx+yy*width)*4;
                    if(data[i+3]>235)values.push(data[i+c]);
                }
                values.sort((a,b)=>a-b);
                if(values.length<20||values[values.length-4]-values[3]>14)return null;
                const measured=values[Math.floor(values.length/2)];
                if(Math.abs(measured-patches[j])>40||measured<pts[pts.length-1][0]+6||measured>251)return null;
                pts.push([measured,patches[j]]);
            }
            return pts.concat([[255,255]]);
        });
        if(channels.some(p=>!p))channels=null;
    }
    return {width:cw,height:ch,data:out,channels};
}
// Fit a monotone RGB transfer using only pairs whose displacement from the median is small.
function channelPlan(src,ref,power=1){
    if(src.length!==ref.length)throw Error("取样尺寸不一致。");
    const bins=[0,1,2].map(()=>new Uint32Array(511));
    const step=4*Math.max(1,Math.floor(src.length/400000));let count=0;
    for(let i=0;i<src.length;i+=step)if(src[i+3]>230&&ref[i+3]>230){
        for(let c=0;c<3;c++)bins[c][255+ref[i+c]-src[i+c]]++;
        count++;
    }
    const median=bins.map(hist=>{let n=0;return hist.findIndex(v=>(n+=v)>=count*.5)-255});
    if(count<60||median.some(v=>Math.abs(v)>60))throw Error("可匹配像素不足或色差过大，请改用手动校色。");
    const sums=[0,1,2].map(()=>Array.from({length:8},()=>[0,0,0]));
    let stable=0;
    for(let i=0;i<src.length;i+=step){
        if(src[i+3]<231||ref[i+3]<231||median.some((v,c)=>Math.abs(ref[i+c]-src[i+c]-v)>19))continue;
        stable++;
        for(let c=0;c<3;c++){const row=sums[c][src[i+c]>>5];row[0]+=src[i+c];row[1]+=ref[i+c];row[2]++;}
    }
    if(stable<Math.max(48,.45*count))throw Error("稳定区域不足，已保留原色。请先对齐图层。");
    const channels=sums.map(rows=>{
        const pts=[[0,0]];
        for(const [a,b,n] of rows){
            if(n<Math.max(4,stable*.008))continue;
            const x=Math.round(a/n),prev=pts[pts.length-1];
            if(x<prev[0]+4||x>251)continue;
            pts.push([x,Math.min(254,Math.max(prev[1],Math.round(x+(b-a)*power/n)))]);
        }
        return pts.concat([[255,255]]);
    });
    return {kind:"channels",channels,coverage:Math.round(stable/count*100)};
}
function curves(src,channels){
    const table=channels.map(pts=>{
        let j=1;
        return Uint8ClampedArray.from({length:256},(_,n)=>{
            while(n>pts[j][0])j++;
            const [x,a]=pts[j-1],[y,b]=pts[j];
            return a+(b-a)*(n-x)/(y-x);
        });
    });
    const out=new Uint8ClampedArray(src);
    for(let i=0;i<src.length;i+=4)for(let c=0;c<3;c++)out[i+c]=table[c][src[i+c]];
    return out;
}
function hybrid(src,ref,w,h,strength,detail){
    // Separate low frequency drift from texture using overlapping box averages.
    const out=new Uint8ClampedArray(src),radius=Math.max(2,Math.round(Math.max(w,h)/145));
    function smooth(data,c){
        const tmp=new Float32Array(w*h),low=new Float32Array(w*h);
        for(let y=0;y<h;y++){
            let sum=0;
            for(let x=-radius;x<w;x++){
                if(x+radius<w)sum+=data[(y*w+x+radius)*4+c];
                if(x>radius)sum-=data[(y*w+x-radius-1)*4+c];
                if(x>=0)tmp[y*w+x]=sum/(Math.min(x+radius,w-1)-Math.max(x-radius,0)+1);
            }
        }
        for(let x=0;x<w;x++){
            let sum=0;
            for(let y=-radius;y<h;y++){
                if(y+radius<h)sum+=tmp[(y+radius)*w+x];
                if(y>radius)sum-=tmp[(y-radius-1)*w+x];
                if(y>=0)low[y*w+x]=sum/(Math.min(y+radius,h-1)-Math.max(y-radius,0)+1);
            }
        }
        return low;
    }
    const gate=new Float32Array(w*h).fill(1);
    for(let i=0;i<w*h;i++){
        const k=4*i;
        if(src[k+3]<230||ref[k+3]<230)gate[i]=0;
        for(let c=0;c<3;c++)gate[i]=Math.max(0,Math.min(gate[i],(58-Math.abs(src[k+c]-ref[k+c]))/30));
    }
    for(let c=0;c<3;c++){
        const a=smooth(src,c),b=smooth(ref,c);
        for(let i=0;i<w*h;i++){
            const k=4*i+c,delta=b[i]-a[i],hf=ref[k]-b[i]-(src[k]-a[i]);
            out[k]=src[k]+gate[i]*(strength*delta+detail*Math.min(22,Math.max(-22,hf)));
        }
    }
    return out;
}
function cube(text,src,power){
    const lut=[];let n=0;
    for(const raw of text.replace(/^\uFEFF/,"").split(/\r?\n/)){
        const s=raw.split("#")[0].trim();if(!s||/^TITLE\b/.test(s))continue;
        const [op,...p]=s.split(/\s+/);
        if(op==="LUT_3D_SIZE"){n=+p[0];if(!Number.isInteger(n)||n<2||n>65)throw Error("仅支持 2 至 65 阶三维 LUT。");continue}
        if(/^DOMAIN_(MIN|MAX)$/.test(op)&&p.length===3&&p.every(x=>+x===(op==="DOMAIN_MIN"?0:1)))continue;
        const v=[op,...p].map(Number);
        if(!n||v.length!==3||!v.every(Number.isFinite)||lut.length>=n*n*n*3)throw Error("需要标准 0–1 范围的 .cube 文件。");
        lut.push(...v);
    }
    if(!n||lut.length!==3*n*n*n)throw Error("LUT 数据不完整。");
    const out=new Uint8ClampedArray(src),scale=(n-1)/255;
    for(let i=0;i<src.length;i+=4){
        const x=src[i]*scale,y=src[i+1]*scale,z=src[i+2]*scale;
        const r=Math.min(n-2,Math.floor(x)),g=Math.min(n-2,Math.floor(y)),b=Math.min(n-2,Math.floor(z));
        const index=(b*n*n+g*n+r)*3;
        for(let c=0;c<3;c++){
            let v=0;
            for(let j=0;j<8;j++)v+=lut[index+3*((j&1)+((j>>1)&1)*n+(j>>2)*n*n)+c]*
                (j&1?x-r:1-x+r)*(j&2?y-g:1-y+g)*(j&4?z-b:1-z+b);
            out[i+c]=src[i+c]+(v*255-src[i+c])*power;
        }
    }
    return out;
}
return {edge,limit,initials,intent,mesh,frame,restoreFrame,patches,channelPlan,curves,hybrid,cube};
})();
if(typeof module!=="undefined"&&module.exports)module.exports=PSPixels;


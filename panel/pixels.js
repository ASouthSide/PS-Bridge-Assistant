// Pure local operations, also exercised by tests/studio.cjs.
const PSPixels=(()=>{
// Keep the original prompt in the recipe. Each provider receives the same direction once.
function generationRequest(task){
    const fx=task.transparentFx===true;
    const n=task.generationStrength??50;
    if(task.kind==="optimize"||task.internalRepair)return task;
    if(!Number.isInteger(n)||n<0||n>100)throw Error("生成强度应为 0 到 100 的整数。");
    if(!fx&&n===50)return task;
    const parts=[task.prompt];
    if(n!==50)parts.push("生成强度 "+n+"/100。"+(n<50?
        "轻微、克制地呈现指定变化，尽量保留原有结构与细节。":
        "突出指定变化，增强效果的可见度与细节，不扩大编辑区域。")+"数值仅用于调节效果，不在画面中写字。");
    if(fx)parts.push("输出独立特效素材。仅绘制所要求的光、烟雾、粒子等特效，背景纯黑 RGB(0,0,0)。参考图只用于构图、大小、遮挡和方向，原人物、服装、场景及其余区域全部留黑。保持参考图原比例及特效在画布中的位置，边缘自然衰减至黑色。禁止棋盘格、文字或边框。");
    return {...task,prompt:parts.join("\n"),background:fx?"pure black":task.background};
}
// Convert an emissive plate to straight alpha, keeping colour when composited on black.
function effectAlpha(data){
    const error="未获得可分离的特效，请在任务目录检查原图。";
    let clear=0,black=0,lit=0;
    for(let i=0;i<data.length;i+=4){
        const a=data[i+3],m=Math.max(data[i],data[i+1],data[i+2]);
        if(a<8)clear++;
        if(m<10)black++;
        if(a>8&&m>16)lit++;
    }
    const count=data.length/4;
    if(!lit)throw Error(error);
    if(clear>=count*.02)return "native";
    if(black<count*.03)throw Error(error);
    for(let i=0;i<data.length;i+=4){
        const peak=Math.max(data[i],data[i+1],data[i+2]);
        if(peak<9){data.fill(0,i,i+4);continue}
        data[i+3]=Math.round(data[i+3]*peak/255);
        for(let k=i;k<i+3;k++)data[k]=Math.round(data[k]*255/peak);
    }
    return "black";
}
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
// Match the generated layer to the reference in one coordinate system.
// x,y are offsets from the canvas centre, expressed as fractions of its size.
function subjectFit(source,target,w,h,region){
    const step=Math.max(1,Math.round(Math.max(w,h)/300));
    const W=Math.floor(w/step),H=Math.floor(h/step),M=Math.max(W,H);
    if(Math.min(W,H)<40)return null;
    function gray(image){
        const g=new Float32Array(W*H);
        for(let y=0;y<H;y++)for(let x=0;x<W;x++){
            let sum=0,n=0;
            for(let j=0;j<step;j++)for(let i=0;i<step;i++){
                const k=((y*step+j)*w+x*step+i)*4;
                if(image[k+3]<100)continue;
                sum+=image[k]+2*image[k+1]+image[k+2];n++;
            }
            g[y*W+x]=n>=step*step*.65?sum/(4*n):-1;
        }
        return g;
    }
    const a=gray(source),b=gray(target),pairs=[],cell=Math.max(9,Math.round(M/21));
    const rx=Math.min(Math.round(W*.29),76),ry=Math.min(Math.round(H*.24),76);
    const offsets=[];
    for(let y=-8;y<=8;y+=2)for(let x=-8;x<=8;x+=2)offsets.push(y*W+x);
    const n=offsets.length,patch=new Float32Array(n);
    // One well-textured point per cell. Flat areas and straight edges give ambiguous matches.
    for(let cy=10;cy<H-10;cy+=cell)for(let cx=10;cx<W-10;cx+=cell){
        let x,y,peak=0;
        for(let j=cy;j<Math.min(cy+cell,H-10);j+=3)for(let i=cx;i<Math.min(cx+cell,W-10);i+=3){
            if(region&&region[(j*step*w+i*step)*4]<128)continue;
            let xx=0,yy=0,xy=0;
            for(let v=-3;v<=3;v+=2)for(let u=-3;u<=3;u+=2){
                const k=(v+j)*W+i+u,dx=b[k+1]-b[k-1],dy=b[k+W]-b[k-W];
                xx+=dx*dx;yy+=dy*dy;xy+=dx*dy;
            }
            const score=(xx*yy-xy*xy)/(xx+yy+1);
            if(score>peak){peak=score;x=i;y=j}
        }
        if(peak<350)continue;
        const center=y*W+x;
        let mean=0,valid=true;
        for(let p=0;p<n;p++){const z=b[center+offsets[p]];if(z<0){valid=false;break}mean+=z}
        if(!valid)continue;
        let norm=0;
        for(let p=0;p<n;p++){const z=b[center+offsets[p]]-mean/n;patch[p]=z;norm+=z*z}
        if(norm<36*n)continue;
        const scoreAt=(i,j)=>{
            let sum=0,sq=0,dot=0;
            const k=i+j*W;
            for(let p=0;p<n;p++){
                const z=a[k+offsets[p]];if(z<0)return -1;
                sum+=z;sq+=z*z;dot+=z*patch[p];
            }
            const v=sq-sum*sum/n;
            return v>n*20?dot/Math.sqrt(norm*v):-1;
        };
        const same=scoreAt(x,y);
        let best=same,rank=same,second=-1,X=x,Y=y;
        if(same<.985){
            const j0=Math.max(8,y-ry),j1=Math.min(H-9,y+ry),i0=Math.max(8,x-rx),i1=Math.min(W-9,x+rx);
            for(let j=j0;j<=j1;j+=2)for(let i=i0;i<=i1;i+=2){
                const q=scoreAt(i,j),far=Math.abs(i-X)>5||Math.abs(j-Y)>5;
                const adjusted=q-.6*Math.sqrt((i-x)**2+(j-y)**2)/M;
                if(adjusted>rank){if(far)second=rank;rank=adjusted;best=q;X=i;Y=j}
                else if(far&&adjusted>second)second=adjusted;
            }
            const bx=X,by=Y;
            for(let j=Math.max(j0,by-2);j<=Math.min(j1,by+2);j++)for(let i=Math.max(i0,bx-2);i<=Math.min(i1,bx+2);i++){
                const q=scoreAt(i,j);if(q>best){best=q;X=i;Y=j}
            }
        }
        if(best<.76||best-.6*Math.hypot(X-x,Y-y)/M-second<.025)continue;
        function sub(l,r){const d=2*best-l-r;return d>0?Math.max(-.5,Math.min(.5,(r-l)/(2*d))):0}
        const u=X+(best<.99999&&X>8&&X<W-9?sub(scoreAt(X-1,Y),scoreAt(X+1,Y)):0);
        const v=Y+(best<.99999&&Y>8&&Y<H-9?sub(scoreAt(X,Y-1),scoreAt(X,Y+1)):0);
        const importance=region?1:Math.exp(-((x/W-.5)**2*16+(y/H-.46)**2*3));
        pairs.push({x:u+.5-w/(2*step),y:v+.5-h/(2*step),u:x+.5-w/(2*step),v:y+.5-h/(2*step),
            weight:(.08+importance)*best*best,changed:best-same>.105&&Math.hypot(x-u,y-v)>2,central:importance>.42});
    }
    // Fit a similarity transform by consensus. Also test changed central points
    // separately so a large, stationary background cannot outvote the subject.
    const err=(t,p)=>Math.hypot(t.a*p.x-t.b*p.y+t.x-p.u,t.b*p.x+t.a*p.y+t.y-p.v);
    function fit(points){
        let x=0,y=0,u=0,v=0,z=0;
        for(const p of points){x+=p.x*p.weight;y+=p.y*p.weight;u+=p.u*p.weight;v+=p.v*p.weight;z+=p.weight}
        x/=z;y/=z;u/=z;v/=z;
        let A=0,B=0,D=0;
        for(const p of points){
            const i=p.x-x,j=p.y-y;
            A+=p.weight*(i*(p.u-u)+j*(p.v-v));
            B+=p.weight*(i*(p.v-v)-j*(p.u-u));
            D+=p.weight*(i*i+j*j);
        }
        if(!(D/z>(M*.044)**2))return null;
        const a=A/D,b=B/D;
        if(a<.72||a>1.38||Math.abs(b)>.19)return null;
        return {a,b,x:u-a*x+b*y,y:v-b*x-a*y};
    }
    function solve(points,moving){
        const min=region?4:moving?7:6;
        if(points.length<min)return null;
        let best=0,model;
        for(let i=0;i<points.length;i++)for(let j=i+1;j<points.length;j++){
            const t=fit([points[i],points[j]]);if(!t)continue;
            let score=0;
            for(const p of points){
                const dx=t.a*p.x-t.b*p.y+t.x-p.u,dy=t.b*p.x+t.a*p.y+t.y-p.v;
                score+=p.weight*Math.max(0,1-(dx*dx+dy*dy)/9);
            }
            if(score>best){model=t;best=score}
        }
        if(!model)return null;
        let kept;
        for(const tolerance of [3,2,1.6]){
            kept=points.filter(p=>err(model,p)<tolerance);
            if(kept.length<min)return null;
            model=fit(kept);if(!model)return null;
        }
        const central=kept.filter(p=>p.central).length;
        if(central<(region?3:moving?6:3)||kept.length<points.length*.18)return null;
        const scale=Math.hypot(model.a,model.b),angle=Math.atan2(model.b,model.a)*180/Math.PI;
        const dx=model.x*step/w,dy=model.y*step/h;
        if(Math.abs(dx)>.29||Math.abs(dy)>.25||Math.abs(angle)>10)return null;
        return {dx,dy,scale,angle,count:kept.length,central,error:kept.reduce((n,p)=>n+err(model,p),0)/kept.length};
    }
    const all=solve(pairs,false);
    const motion=solve(pairs.filter(p=>p.changed&&p.central),true);
    if(motion&&(!all||Math.hypot(all.dx*W,all.dy*H)<2&&Math.abs(all.scale-1)<.014&&Math.abs(all.angle)<.8))return motion;
    return all;
}
function subjectAnchors(from,to,w,h){
    if(from.length!==2||to.length!==2)throw Error("请按相同顺序在两张图上各标两个点。");
    const [[x0,y0],[x1,y1]]=from,[[u0,v0],[u1,v1]]=to;
    const x=x1-x0,y=y1-y0,u=u1-u0,v=v1-v0,D=x*x+y*y;
    if(Math.min(D,u*u+v*v)<(.04*Math.max(w,h))**2)throw Error("两点距离太近，请选择相隔更远的特征。");
    const a=(x*u+y*v)/D,b=(x*v-y*u)/D;
    const dx=(u0-w/2-a*(x0-w/2)+b*(y0-h/2))/w,dy=(v0-h/2-b*(x0-w/2)-a*(y0-h/2))/h;
    return {dx,dy,scale:Math.hypot(a,b),angle:Math.atan2(b,a)*180/Math.PI};
}
function subjectPlan(source,target,region=null){
    const tw=target.naturalWidth||target.width,th=target.naturalHeight||target.height;
    const k=Math.min(1,900/Math.max(tw,th));
    const w=Math.round(tw*k),h=Math.round(th*k);
    if(!w||!h)return null;
    const c=document.createElement("canvas");c.width=w;c.height=h;
    const ctx=c.getContext("2d",{willReadFrequently:true});
    const sample=im=>{
        const iw=im.naturalWidth||im.width,ih=im.naturalHeight||im.height,scale=Math.min(w/iw,h/ih);
        const dw=iw*scale,dh=ih*scale;
        ctx.clearRect(0,0,w,h);
        ctx.drawImage(im,(w-dw)/2,(h-dh)/2,dw,dh);
        return ctx.getImageData(0,0,w,h).data;
    };
    return subjectFit(sample(source),sample(target),w,h,region&&sample(region));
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
// Percentile matching compares different scenes without pairing spatial coordinates.
const anchors=[0,32,64,128,192,224,255];
function traceBaseline(source,reference){
    function samples(pixels){
        const bins=[0,1,2].map(()=>new Uint32Array(256));
        let n=0;
        for(let i=0;i<pixels.length;i+=4)if(pixels[i+3]>=128){
            n++;
            for(let c=0;c<3;c++)bins[c][pixels[i+c]]++;
        }
        if(!n)throw Error("取样为空，请选择包含照片的图层。");
        return bins.map(bin=>{
            let k=0,total=bin[0];
            return [.05,.25,.5,.75,.95].map(q=>{
                while(k<255&&total<n*q)total+=bin[++k];
                return k;
            });
        });
    }
    const a=samples(source),b=samples(reference);
    return a.map((v,c)=>anchors.map(x=>{
        let delta=0,total=0;
        for(let k=0;k<v.length;k++){
            const weight=1/(1024+(x-v[k])**2);
            total+=weight;delta+=weight*(b[c][k]-v[k]);
        }
        const cap=x===0||x===255?14:48;
        return Math.round(Math.max(0,Math.min(255,x+Math.max(-cap,Math.min(cap,delta/total)))));
    }));
}
// Exact separable Euclidean distance to the nearest foreground/background pixel.
// Unlike a chamfer gradient, this avoids staircase bands on directional hair light.
function subjectGlowDistance(mask,w,h){
    if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w*h>25000000||!mask||mask.length!==w*h)throw Error("人物辉光处理限 2500 万像素。");
    const n=w*h,field=new Float32Array(n),work=new Float32Array(n),far=1e20;
    let inside=0;for(let i=0;i<n;i++)if(mask[i]>=128)inside++;
    if(inside===0||inside===n)throw Error("没有可用的人物轮廓（选区为空或覆盖整个画布）。");
    // The temporary horizontal field stores squared distances. The vertical
    // lower envelope of parabolas solves each column in linear time.
    const v=new Int32Array(h),z=new Float64Array(h+1);
    function transform(seedsInside){
        for(let y=0;y<h;y++){
            const row=y*w;let last=-1;
            for(let x=0;x<w;x++){
                if((mask[row+x]>=128)===seedsInside)last=x;
                const d=last<0?far:(x-last)*(x-last);work[row+x]=d;
            }
            last=-1;
            for(let x=w-1;x>=0;x--){
                if((mask[row+x]>=128)===seedsInside)last=x;
                if(last>=0){const d=(last-x)*(last-x);if(d<work[row+x])work[row+x]=d;}
            }
        }
        for(let x=0;x<w;x++){
            let k=-1;
            for(let q=0;q<h;q++){
                const fq=work[q*w+x];if(fq>=far*.5)continue;
                if(k<0){k=0;v[0]=q;z[0]=-Infinity;z[1]=Infinity;continue;}
                let crossing;
                for(;;){
                    const p=v[k],fp=work[p*w+x];
                    crossing=((fq+q*q)-(fp+p*p))/(2*(q-p));
                    if(crossing>z[k]||k===0)break;
                    k--;
                }
                k++;v[k]=q;z[k]=crossing;z[k+1]=Infinity;
            }
            let p=0;
            for(let y=0;y<h;y++){
                while(p<k&&z[p+1]<y)p++;
                const i=y*w+x;
                if((mask[i]>=128)===seedsInside)continue;
                const q=v[p],d=Math.max(.5,Math.sqrt((y-q)*(y-q)+work[q*w+x])-.5);
                field[i]=seedsInside?d:-d;
            }
        }
    }
    transform(true);transform(false);
    return field;
}
function subjectGlowLayer(mask,w,h,options={},field=null){
    if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w*h>25000000||!mask||mask.length!==w*h)throw Error("人物辉光尺寸无效。");
    const {intensity=65,radius=12,color="#ffffff",shape="soft",angle=315,direction=75,brush=null}=options;
    if(![intensity,radius,angle,direction].every(Number.isFinite)||intensity<0||intensity>100||radius<1||radius>Math.max(w,h)||angle<0||angle>360||direction<0||direction>100||!/^#[0-9a-f]{6}$/i.test(color))throw Error("人物辉光参数无效。");
    const profiles={soft:[1,.2,.65],rim:[.42,.12,.8],wide:[1.5,.3,.5]},profile=profiles[shape];
    if(!profile)throw Error("未知辉光形状。");
    const neutral=brush?.neutral??255;
    if(brush&&(!Number.isInteger(brush.width)||!Number.isInteger(brush.height)||brush.width<1||brush.height<1||brush.data?.length!==brush.width*brush.height||!Number.isFinite(neutral)||neutral<=0||neutral>255))throw Error("画笔蒙版无效。");
    const n=w*h,result=new Uint8ClampedArray(n*4);if(!intensity)return result;
    field=field||subjectGlowDistance(mask,w,h);
    if(field.length!==n)throw Error("轮廓距离尺寸不一致。");
    const rgb=[1,3,5].map(k=>parseInt(color.slice(k,k+2),16)),reaches=[Math.max(1,radius*profile[0]),Math.max(1,radius*profile[1])];
    const rad=angle*Math.PI/180,dx=Math.sin(rad),dy=-Math.cos(rad),mix=direction/100;
    const bx=brush?(brush.width-1)/Math.max(1,w-1):0,by=brush?(brush.height-1)/Math.max(1,h-1):0;
    const power=intensity*2.55,normalStep=Math.max(2,Math.round(radius*.2));
    for(let y=0,i=0;y<h;y++){
        let row0=0,row1=0,fracY=0;
        if(brush){const sy=y*by,iy=Math.floor(sy);fracY=sy-iy;row0=iy*brush.width;row1=Math.min(brush.height-1,iy+1)*brush.width;}
        for(let x=0;x<w;x++,i++){
            const d=field[i],inner=d<0,reach=reaches[inner?1:0],u=Math.max(0,(Math.abs(d)-.5)/reach);
            if(u>=1)continue;
            let a=power*(1-u*u*(3-2*u))*(inner?profile[2]:1);
            if(mix){
                const x0=Math.max(0,x-normalStep),x1=Math.min(w-1,x+normalStep),y0=Math.max(0,y-normalStep),y1=Math.min(h-1,y+normalStep);
                const gx=(field[y*w+x1]-field[y*w+x0])/Math.max(1,x1-x0);
                const gy=(field[y1*w+x]-field[y0*w+x])/Math.max(1,y1-y0),len=Math.hypot(gx,gy);
                const dot=len>0?Math.max(-1,Math.min(1,(gx*dx+gy*dy)/len)):0;
                const light=(.5+.5*dot)**2;
                a*=1-mix+mix*light;
            }
            if(brush){
                const sx=x*bx,ix=Math.floor(sx),rx=sx-ix,jx=Math.min(brush.width-1,ix+1);
                const b0=brush.data[row0+ix]*(1-rx)+brush.data[row0+jx]*rx,b1=brush.data[row1+ix]*(1-rx)+brush.data[row1+jx]*rx;
                a*=(b0*(1-fracY)+b1*fracY)/neutral;
            }
            if(a<.5)continue;
            const k=i*4;result[k]=rgb[0];result[k+1]=rgb[1];result[k+2]=rgb[2];result[k+3]=a;
        }
    }
    return result;
}
function glowPreview(src,layer){
    if(src.length!==layer.length)throw Error("辉光尺寸不一致。");
    const out=new Uint8ClampedArray(src.length);
    for(let i=0;i<out.length;i+=4){
        const a=src[i+3]/255,b=layer[i+3]/255,alpha=a+b-a*b;
        out[i+3]=alpha*255;
        if(alpha)for(let c=0;c<3;c++){
            const x=src[i+c]/255,y=layer[i+c]/255;
            out[i+c]=255*(x*a*(1-b)+y*b*(1-a)+(x+y-x*y)*a*b)/alpha;
        }
    }
    return out;
}
function traceResponse(text){
    const invalid=()=>Error("模型没有返回有效的 RGB 曲线。可使用本地追色，或更换支持图片的模型。");
    let channels;
    try{channels=JSON.parse(text.trim().replace(/^```(?:json)?\s*/i,"").replace(/\s*```$/,"")).channels}catch(_){throw invalid()}
    if(!Array.isArray(channels)||channels.length!==3||channels.some(row=>!Array.isArray(row)||row.length!==anchors.length||
        row.some(x=>!Number.isFinite(x)||x<0||x>255)))throw invalid();
    return channels;
}
function tracePlan(values,amount){
    const power=Math.max(0,Math.min(1,amount/100));
    return {kind:"channels",trace:true,channels:values.map(row=>{
        let previous=-1;
        return anchors.map((x,i)=>{
            const cap=i===0||i===6?22:70;
            const delta=Math.max(-cap,Math.min(cap,row[i]-x));
            const y=Math.min(255-(6-i),Math.max(previous+1,Math.round(x+delta*power)));
            previous=y;
            return [x,y];
        });
    })};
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
// A shallow height field in image space. Preview and output share the same normals.
function lightSurface(pixels,w,h){
    const height=new Float32Array(w*h), surface=new Float32Array(w*h*3);
    for(let i=0;i<w*h;i++){
        const k=i*4;
        height[i]=(.2126*pixels[k]+.7152*pixels[k+1]+.0722*pixels[k+2])*pixels[k+3]/65025;
    }
    const blur=new Float32Array(w*h);
    for(let pass=0;pass<4;pass++){
        const a=pass%2?blur:height,b=pass%2?height:blur;
        for(let i=0;i<a.length;i++){
            const x=i%w;
            b[i]=(4*a[i]+a[x?i-1:i]+a[x<w-1?i+1:i]+a[i<w?i:i-w]+a[i+w<a.length?i+w:i])/8;
        }
    }
    for(let i=0;i<w*h;i++){
        const x=i%w;
        surface[3*i]=(height[x?i-1:i]-height[x<w-1?i+1:i])*1.45;
        surface[3*i+1]=(height[i<w?i:i-w]-height[i+w<w*h?i+w:i])*1.45;
        surface[3*i+2]=height[i]*.045;
    }
    return {surface,w,h};
}
function lightParams(l,aspect){
    const z=l.z/100, dx=(l.x-.5)*aspect,dy=l.y-.5;
    const fall=1/(1+1.6*(dx*dx+dy*dy));
    const rad=l.radius/100*(.35+z)*Math.sqrt(fall);
    const [spread,soft,gain]=[[1,.19,1],[1.22,.7,.84],[1.6,1,.65],[.74,.46,1.1]][l.mod];
    const angle=l.angle*Math.PI/180;
    return {...l,z,rad:rad*spread,soft,power:l.power/100*gain*fall/(.32+z*z),
        cos:Math.cos(angle),sin:Math.sin(angle),rgb:l.color.match(/[a-f0-9]{2}/gi).map(v=>(parseInt(v,16)/255)**2.2)};
}
function lightRows(src,out,w,h,field,lights,start=0,end=h){
    const scale=Math.max(w,h),aspect=w/scale,vertical=h/scale;
    const lamps=lights.filter(l=>l.on&&l.power).map(l=>lightParams(l,w/h));
    const {surface,w:sw,h:sh}=field;
    // Upsample between pixel centres. Blend the two source rows once per output row.
    const resize=sw!==w||sh!==h,stride=3*sw,row=resize?new Float32Array(stride):surface;
    for(let y=start;y<end;y++){
        const v=(y+.5)/h;
        if(resize){
            const sy=Math.max(0,v*sh-.5),top=Math.floor(sy),fy=sy-top;
            const a=top*stride,b=Math.min(top+1,sh-1)*stride;
            for(let k=0;k<stride;k++)row[k]=surface[a+k]+fy*(surface[b+k]-surface[a+k]);
        }
        for(let x=0;x<w;x++){
            const i=4*((y-start)*w+x),u=(x+.5)/w;
            out[i+3]=src[i+3];
            const sx=resize?Math.max(0,u*sw-.5):x,left=Math.floor(sx),fx=sx-left;
            const k=resize?3*left:3*(y*w+x),next=resize&&left<sw-1?k+3:k;
            const nx=row[k]+fx*(row[next]-row[k]),ny=row[k+1]+fx*(row[next+1]-row[k+1]);
            const height=row[k+2]+fx*(row[next+2]-row[k+2]),norm=1/Math.sqrt(1+nx*nx+ny*ny);
            let r=0,g=0,b=0;
            for(let j=0;j<lamps.length;j++){
                const l=lamps[j],dx=(l.x-u)*aspect,dy=(l.y-v)*vertical;
                const planar=dx*dx+dy*dy;
                // Even a rotated square lies inside this bounding circle.
                if(planar>=2*l.rad*l.rad)continue;
                const a=Math.abs(dx*l.cos+dy*l.sin)/l.rad,c=Math.abs(dy*l.cos-dx*l.sin)/l.rad;
                const d=l.shape===1?Math.max(a,c):l.shape===2?Math.max(a*.82,c*3):
                    l.shape===3?Math.max(a,c,(a+c)*.707107):Math.sqrt(planar)/l.rad;
                if(d>=1)continue;
                const z=l.z-height,dist=planar+z*z;
                const t=Math.min(1,(1-d)/l.soft),dot=Math.max(0,(nx*dx+ny*dy+z)*norm/Math.sqrt(dist));
                const f=t*t*(3-2*t)*l.power*dot*z*z/dist;
                r+=l.rgb[0]*f;g+=l.rgb[1]*f;b+=l.rgb[2]*f;
            }
            const reflect=.12+(src[i]+src[i+1]+src[i+2])/765;
            out[i]=255-(255-src[i])/(1+r*reflect);
            out[i+1]=255-(255-src[i+1])/(1+g*reflect);
            out[i+2]=255-(255-src[i+2])/(1+b*reflect);
        }
    }
}
return {lightSurface,lightParams,lightRows,subjectGlowDistance,subjectGlowLayer,glowPreview,traceBaseline,traceResponse,tracePlan,generationRequest,effectAlpha,subjectFit,subjectPlan,subjectAnchors,edge,limit,initials,intent,mesh,frame,restoreFrame,patches,channelPlan,curves,hybrid,cube};
})();
if(typeof module!=="undefined"&&module.exports)module.exports=PSPixels;


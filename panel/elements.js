"use strict";
// Compare two registered RGBA images and keep only significant changed pixels.
globalThis.PSBridgeElements = (() => {
    function difference(before,after,w=0) {
        const delta=new Uint8Array(after.length/4), hist=new Uint32Array(256);
        for(let i=0;i<delta.length;i++){
            const j=i*4;
            if(before[j+3]>=16||after[j+3]>=16)
                for(let k=0;k<4;k++) delta[i]=Math.max(delta[i],Math.abs(before[j+k]-after[j+k]));
            hist[delta[i]]++;
        }
        // Estimate the noise floor. Require local support for weak effects.
        let noise=0,n=hist[0];
        while(n<delta.length*.5)n+=hist[++noise];
        const low=Math.min(31,Math.max(9,noise*2+6)),mask=new Uint8Array(delta.length);
        let changed=0;
        for(let i=0;i<delta.length;i++){
            if(delta[i]<low)continue;
            if(delta[i]<32){
                let votes=0;
                if(w)for(let y=-1;y<=1;y++)for(let x=-1;x<=1;x++){
                    if(i%w+x>=0 && i%w+x<w && delta[i+y*w+x]>=low)votes++;
                }
                if(votes<4)continue;
            }
            mask[i]=1;changed++;
        }
        return {mask,fraction:changed/mask.length,low};
    }
    function components(mask,w,h) {
        const ids=new Int32Array(mask.length), queue=new Int32Array(mask.length);
        const minimum=Math.max(7,Math.round(w*h*.00008));
        const regions=[];
        let id=0;
        for(let i=0;i<mask.length;i++){
            if(!mask[i]||ids[i])continue;
            id++;
            let n=1,x1=w,y1=h,x2=0,y2=0;
            queue[0]=i;ids[i]=id;
            for(let j=0;j<n;j++){
                const p=queue[j],y=Math.floor(p/w),x=p%w;
                x1=Math.min(x1,x);y1=Math.min(y1,y);x2=Math.max(x2,x+1);y2=Math.max(y2,y+1);
                // Eight-connected pixels also preserve thin and diagonal effects.
                for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
                    const u=x+dx,v=y+dy,q=v*w+u;
                    // Do not join two solid corners across a one-pixel diagonal.
                    if(dx&&dy&&x>0&&x<w-1&&y>0&&y<h-1&&!mask[p+dx]&&!mask[p+dy*w]&&
                       mask[p-dx]&&mask[p-dy*w]&&u>0&&u<w-1&&v>0&&v<h-1&&mask[q+dx]&&mask[q+dy*w])continue;
                    if(u>=0&&u<w&&v>=0&&v<h&&mask[q]&&!ids[q]){
                        ids[q]=id;queue[n++]=q;
                    }
                }
            }
            if(n>=minimum)regions.push({x1,y1,x2,y2,id,n});
        }
        return {ids,regions:regions.sort((a,b)=>a.y1-b.y1||a.x1-b.x1)};
    }
    function describe(box,w,h) {
        const x=(box.x1+box.x2)/2/w,y=(box.y1+box.y2)/2/h;
        const horizontal=x<1/3?"左":x>2/3?"右":"中";
        const vertical=y<1/3?"上":y>2/3?"下":"";
        return horizontal + vertical + " · 新增元素";
    }
    function tonePlan(before,after,protect) {
        // Central channel differences separate a global cast from a local addition.
        const histograms=[0,1,2].map(()=>new Uint32Array(511));
        const valid=i=>before[i+3]>=230&&after[i+3]>=230&&(!protect||protect[i/4]<16);
        let total=0;
        for(let i=0;i<before.length;i+=16)if(valid(i)){
            total++;
            for(let c=0;c<3;c++)histograms[c][255+before[i+c]-after[i+c]]++;
        }
        const median=histograms.map(hist=>{
            let sum=0;
            for(let k=0;k<hist.length;k++)if((sum+=hist[k])>=total/2)return k-255;
        });
        const stable=i=>valid(i)&&median.every((v,k)=>Math.abs(before[i+k]-after[i+k]-v)<=16);
        if(median.some(v=>Math.abs(v)>60))return {kind:"skip",reason:"画面变化较大"};

        function stats(pixels,other) {
            const hist=new Uint32Array(256), sum=[0,0,0];
            let count=0;
            for(let i=0;i<pixels.length;i+=16){
                if(!stable(i))continue;
                hist[Math.round(.2126*pixels[i]+.7152*pixels[i+1]+.0722*pixels[i+2])]++;
                count++;
                for(let c=0;c<3;c++)sum[c]+=pixels[i+c];
            }
            const percentile=fraction=>{
                let n=0;
                for(let i=0;i<256;i++){n+=hist[i];if(n>=count*fraction)return i;}
                return 255;
            };
            return {count,q:[percentile(.12),percentile(.5),percentile(.88)],rgb:sum.map(x=>x/count)};
        }
        const base=stats(before,after), image=stats(after,before);
        if(base.count<Math.max(20,total*.45))return {kind:"skip",reason:"稳定区域不足"};
        const limit=(n,lo,hi)=>Math.min(hi,Math.max(lo,n));
        const delta=base.rgb.map((channel,i)=>channel-image.rgb[i]);
        const light=.2126*delta[0]+.7152*delta[1]+.0722*delta[2];
        const cast=delta.map(channel=>channel-light);
        const balance=cast.some(channel=>Math.abs(channel)>=4)
            ? cast.map(channel=>Math.round(limit(channel*.75,-32,32))) : null;
        const plan=(kind,values={})=>balance?{kind,...values,balance}:{kind,...values};
        const shift=base.q.map((value,i)=>value-image.q[i]);
        if(shift.every(delta=>Math.abs(delta)<4))return plan(balance?"balance":"balanced");
        if(Math.max(...shift)-Math.min(...shift)>=6 && image.q[2]-image.q[0]>15){
            const points=[[0,0]];
            image.q.forEach((value,i)=>{
                if(value>points[points.length-1][0] && value<255){
                    const target=limit(Math.round(value+limit(shift[i]*.6,-32,32)),points[points.length-1][1],254);
                    points.push([value,target]);
                }
            });
            points.push([255,255]);
            return plan("curves",{points});
        }
        const correction=shift[1]*.5+(shift[0]+shift[2])*.25;
        if(Math.abs(correction)<2)return plan(balance?"balance":"balanced");
        const mid=image.q[1], target=limit(mid+correction*.7,1,254);
        if(mid>20 && mid<235)return plan("levels",{gamma:limit(Math.log(mid/255)/Math.log(target/255),.7,1.4)});
        return plan("brightness",{brightness:Math.round(limit(correction*.6,-18,18))});
    }
    // Local candidate segmentation: alpha when available, otherwise flood a
    // uniform border background. A complex photograph is left for guided
    // selection rather than labelling every pixel as an object.
    function colorDistance(pixels,a,b){
        const u=a*4,v=b*4;
        return Math.max(Math.abs(pixels[u]-pixels[v]),Math.abs(pixels[u+1]-pixels[v+1]),Math.abs(pixels[u+2]-pixels[v+2]));
    }
    function objectMask(pixels,w,h,tolerance=24){
        const size=w*h,mask=new Uint8Array(size),edge=[];
        let transparent=0;
        for(let i=0;i<size;i++)if(pixels[i*4+3]<16)transparent++;
        if(transparent>size*.005){
            for(let i=0;i<size;i++)mask[i]=pixels[i*4+3]>=16?1:0;
            return {mask,kind:"alpha"};
        }
        // Sample border; require a dominant background color before flooding.
        for(let x=0;x<w;x++){edge.push(x);if(h>1)edge.push((h-1)*w+x);}
        for(let y=1;y<h-1;y++){edge.push(y*w);if(w>1)edge.push(y*w+w-1);}
        const bins=new Map();
        for(const i of edge){
            const j=i*4,key=[0,1,2].map(c=>Math.round(pixels[j+c]/24)).join(",");
            const old=bins.get(key);if(old)old.count++;else bins.set(key,{i,count:1});
        }
        const best=Array.from(bins.values()).sort((a,b)=>b.count-a.count)[0];
        if(!best||best.count<edge.length*.45)return {mask,kind:"manual"};
        const queue=new Int32Array(size),background=new Uint8Array(size);let n=0;
        for(const i of edge)if(!background[i]&&colorDistance(pixels,i,best.i)<=tolerance){
            background[i]=1;queue[n++]=i;
        }
        if(n<edge.length*.65)return {mask,kind:"manual"};
        for(let k=0;k<n;k++){
            const i=queue[k],x=i%w,y=Math.floor(i/w);
            for(const q of [x>0?i-1:-1,x<w-1?i+1:-1,y>0?i-w:-1,y<h-1?i+w:-1]){
                if(q>=0&&!background[q]&&colorDistance(pixels,q,best.i)<=tolerance){background[q]=1;queue[n++]=q;}
            }
        }
        // Cut enclosed holes matching the dominant background too, using a
        // stricter threshold than edge flooding to reduce false holes.
        for(let i=0;i<size;i++)mask[i]=!background[i]&&pixels[i*4+3]>0&&
            colorDistance(pixels,i,best.i)>Math.min(12,tolerance*.5)?1:0;
        return {mask,kind:"border"};
    }
    // Strong local color edges can separate touching, differently-colored
    // foreground candidates. Only partition when substantial coherent regions
    // explain almost all the original component. They remain proposals.
    function objectComponents(mask,pixels,w,h,tolerance=28){
        const base=components(mask,w,h),out=new Int32Array(mask.length),kept=new Set(base.regions.map(b=>b.id));
        const queue=new Int32Array(mask.length),labels=new Int32Array(mask.length),segments=new Map();
        let cid=0;
        for(let i=0;i<mask.length;i++){
            const parent=base.ids[i];
            if(!parent||!kept.has(parent)||labels[i])continue;
            labels[i]=++cid;queue[0]=i;let n=1;
            for(let j=0;j<n;j++){
                const p=queue[j],x=p%w,y=Math.floor(p/w);
                for(const q of [x>0?p-1:-1,x<w-1?p+1:-1,y>0?p-w:-1,y<h-1?p+w:-1]){
                    if(q>=0&&base.ids[q]===parent&&!labels[q]&&colorDistance(pixels,p,q)<=Math.max(16,tolerance)){
                        labels[q]=cid;queue[n++]=q;
                    }
                }
            }
            if(n>=20){
                const list=segments.get(parent)||[];list.push({id:cid,n});segments.set(parent,list);
            }
        }
        const retain=new Map(),parentDefault=new Map();let id=0;
        for(const r of base.regions){
            const significant=(segments.get(r.id)||[]).filter(s=>s.n>=Math.max(20,r.n*.12));
            if(significant.length>1&&significant.reduce((n,s)=>n+s.n,0)>=r.n*.85){
                for(const s of significant)retain.set(s.id,++id);
            }else parentDefault.set(r.id,++id);
        }
        let n=0,unassigned=0;
        for(let i=0;i<mask.length;i++){
            out[i]=parentDefault.get(base.ids[i])||retain.get(labels[i])||0;
            if(out[i])queue[n++]=i;
            else if(labels[i])unassigned++;
        }
        // Match components()' eight-connected support so diagonal details survive a split.
        for(let j=0;j<n&&unassigned;j++){
            const p=queue[j],x=p%w,y=Math.floor(p/w);
            for(let v=Math.max(0,y-1);v<=Math.min(h-1,y+1);v++)for(let u=Math.max(0,x-1);u<=Math.min(w-1,x+1);u++){
                const q=v*w+u;
                if(!out[q]&&base.ids[q]===base.ids[p]){out[q]=out[p];queue[n++]=q;unassigned--;}
            }
        }
        return {ids:out,regions:regionsOf(out,w,h)};
    }
    function regionAt(pixels,w,h,x,y,tolerance=38,eligible=null){
        const source=y*w+x,mask=new Uint8Array(w*h),queue=new Int32Array(mask.length);
        if(x<0||x>=w||y<0||y>=h||!pixels[source*4+3]||eligible&&!eligible[source])return mask;
        mask[source]=1;queue[0]=source;let n=1;
        for(let k=0;k<n;k++){
            const i=queue[k],u=i%w,v=Math.floor(i/w);
            for(const q of [u>0?i-1:-1,u<w-1?i+1:-1,v>0?i-w:-1,v<h-1?i+w:-1]){
                if(q>=0&&!mask[q]&&pixels[q*4+3]>0&&(!eligible||eligible[q])&&colorDistance(pixels,q,source)<=tolerance){mask[q]=1;queue[n++]=q;}
            }
        }
        return mask;
    }
    function polygonMask(points,w,h){
        const mask=new Uint8Array(w*h);
        if(points.length<3)return mask;
        for(let y=0;y<h;y++){
            const crossings=[];
            for(let i=0,j=points.length-1;i<points.length;j=i++){
                const a=points[i],b=points[j],line=y+.5;
                if((a.y>line)!==(b.y>line))crossings.push(a.x+(line-a.y)*(b.x-a.x)/(b.y-a.y));
            }
            crossings.sort((a,b)=>a-b);
            for(let k=0;k+1<crossings.length;k+=2)
                for(let x=Math.max(0,Math.ceil(crossings[k]-.5));x<w&&x+.5<crossings[k+1];x++)mask[y*w+x]=1;
        }
        return mask;
    }
    function regionsOf(ids,w,h){
        const map=new Map();
        for(let i=0;i<ids.length;i++){
            const id=ids[i];if(!id)continue;
            const x=i%w,y=Math.floor(i/w),b=map.get(id);
            if(b){b.x1=Math.min(b.x1,x);b.x2=Math.max(b.x2,x+1);b.y1=Math.min(b.y1,y);b.y2=Math.max(b.y2,y+1);b.n++;}
            else map.set(id,{id,x1:x,x2:x+1,y1:y,y2:y+1,n:1});
        }
        return Array.from(map.values());
    }
    return {difference,components,describe,tonePlan,objectMask,objectComponents,regionAt,polygonMask,regionsOf};
})();

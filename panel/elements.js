"use strict";
// Compare two registered RGBA images and keep only significant changed pixels.
globalThis.PSBridgeElements = (() => {
    function difference(before, after) {
        const mask = new Uint8Array(after.length / 4);
        let changed = 0;
        for (let i=0; i<mask.length; i++) {
            const p=i*4;
            if (before[p+3]<16 && after[p+3]<16) continue;
            const delta=Math.max(Math.abs(after[p]-before[p]),Math.abs(after[p+1]-before[p+1]),
                Math.abs(after[p+2]-before[p+2]),Math.abs(after[p+3]-before[p+3]));
            if (delta>=32) { mask[i]=1; changed++; }
        }
        return {mask,fraction:changed/mask.length};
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
    function tonePlan(before,after) {
        function stats(pixels,other) {
            const hist=new Uint32Array(256), sum=[0,0,0];
            let count=0;
            for(let i=0;i<pixels.length;i+=16){
                if(pixels[i+3]<230||other[i+3]<230)continue;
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
        if(base.count<20||image.count<20)return null;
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
    return {difference,components,describe,tonePlan};
})();

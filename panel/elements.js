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
    return {difference,components,describe,tonePlan};
})();

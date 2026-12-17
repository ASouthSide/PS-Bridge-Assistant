// Estimate the translation that takes target pixels to reference pixels.
// All sampling, isolation and resizing are performed in a disposable document.
function PSGPTContentOffset(original, target, reference) {
    function indexPath(layer) {
        var path = [];
        while (layer.typename !== "Document") {
            var siblings = layer.parent.layers;
            var i = 0;
            while (i < siblings.length && siblings[i].id !== layer.id) i++;
            if (i === siblings.length) throw Error("找不到用于内容对齐的图层。");
            path.unshift(i);
            layer = layer.parent;
        }
        return path;
    }
    function expose(doc, path) {
        var parent = doc;
        for (var k = 0; k < path.length; k++) {
            for (var i = 0; i < parent.layers.length; i++) {
                parent.layers[i].visible = i === path[k];
            }
            parent = parent.layers[path[k]];
        }
    }
    function solid(r, g, b) {
        var c = new SolidColor();
        c.rgb.red = r; c.rgb.green = g; c.rgb.blue = b;
        return c;
    }
    function raster(doc, file) {
        var opts = new BMPSaveOptions();
        opts.depth = BMPDepthType.TWENTYFOUR;
        opts.alphaChannels = false;
        opts.rleCompression = false;
        doc.saveAs(file, opts, true, Extension.LOWERCASE);
        file.encoding = "BINARY";
        if (!file.open("r")) throw Error("无法读取内容对齐的临时图像。");
        var raw;
        try { raw = file.read(); } finally { file.close(); }
        function u16(i) { return raw.charCodeAt(i) + raw.charCodeAt(i+1)*256; }
        function u32(i) { return u16(i) + 65536*u16(i+2); }
        var offset = u32(10), w = u32(18), h = u32(22);
        var stride = Math.ceil(3*w/4)*4;
        if (raw.substr(0,2) !== "BM" || u16(28) !== 24 || w < 1 || h < 1 ||
                w*h > 512*512 || offset + h*stride > raw.length) throw Error("无法解码对齐预览。");
        var out = [];
        for (var y=0; y<h; y++) {
            var pos = offset + (h-1-y)*stride;
            for (var x=0; x<w; x++,pos+=3) {
                out.push((raw.charCodeAt(pos)*11 + raw.charCodeAt(pos+1)*59 + raw.charCodeAt(pos+2)*30)/100);
            }
        }
        return {data:out, width:w, height:h};
    }
    function sampleLayer(doc, path, file) {
        expose(doc,path);
        // A uniform backing gives the registration algorithm transparency edges.
        var base = doc.artLayers.add();
        base.move(doc.layers[doc.layers.length-1], ElementPlacement.PLACEAFTER);
        doc.activeLayer = base;
        doc.selection.selectAll();
        doc.selection.fill(solid(255,60,165));
        doc.selection.deselect();
        return raster(doc,file);
    }
    var work = null, file = null;
    app.activeDocument = original;
    var guides;
    try { guides = original.selection.bounds; }
    catch (_) { throw Error("请先框选目标和参考图层中能相互辨认的细节。"); }
    var targetPath=indexPath(target), refPath=indexPath(reference);
    var w=guides[2].as("px")-guides[0].as("px"), h=guides[3].as("px")-guides[1].as("px");
    if (Math.min(w,h)<8) throw Error("选区太小，请扩大到包含可辨认的图案或纹理。");
    try {
        work = original.duplicate("PS 桥接 · 内容对齐采样", false);
        app.activeDocument = work;
        var mask = work.channels.add();
        app.activeDocument = original;
        original.selection.store(mask);
        app.activeDocument = work;
        work.activeChannels = work.componentChannels;
        work.selection.deselect();
        work.crop(guides);
        var factor = Math.min(1, 240/Math.max(w,h));
        if (factor < 1) work.resizeImage(UnitValue(Math.max(1,Math.round(w*factor)),"px"),
            UnitValue(Math.max(1,Math.round(h*factor)),"px"),undefined,ResampleMethod.BICUBIC);
        if (work.mode !== DocumentMode.RGB) throw Error("内容对齐当前支持 RGB 文档。");
        if (work.bitsPerChannel !== BitsPerChannelType.EIGHT) work.bitsPerChannel=BitsPerChannelType.EIGHT;
        // Background layers cannot have the sampling backdrop inserted below them.
        var bottom = work.layers[work.layers.length-1];
        if (bottom.typename === "ArtLayer" && bottom.isBackgroundLayer) bottom.isBackgroundLayer = false;
        var baseState = work.activeHistoryState;
        file = new File(Folder.temp.fsName + "/ps bridge-align-" + (new Date()).getTime().toString(36) + "-" + Math.floor(Math.random()*1e9) + ".bmp");
        var a = sampleLayer(work,targetPath,file);
        work.activeHistoryState = baseState;
        var b = sampleLayer(work,refPath,file);
        work.activeHistoryState = baseState;
        for (var i=0;i<work.layers.length;i++) work.layers[i].visible=false;
        var matte = work.artLayers.add();
        matte.visible = true;
        work.activeLayer = matte;
        work.selection.selectAll(); work.selection.fill(solid(0,0,0));
        work.selection.load(mask); work.selection.fill(solid(255,255,255)); work.selection.deselect();
        var m = raster(work,file);
        var result = PSGPTCorrelateOffset(a,b,m);
        return {dx:Math.round(result.dx*w/a.width),dy:Math.round(result.dy*h/a.height)};
    } finally {
        if (file && file.exists) file.remove();
        if (work) work.close(SaveOptions.DONOTSAVECHANGES);
        app.activeDocument=original;
    }
}

// Coarse-to-fine, zero-mean normalized correlation, using the actual selection
// at both ends of each pixel pair. Positive dx/dy move the target right/down.
function PSGPTCorrelateOffset(target, reference, mask) {
    var levels=[{a:target.data,b:reference.data,m:mask.data,w:target.width,h:target.height}];
    while (Math.max(levels[levels.length-1].w,levels[levels.length-1].h)>64 &&
           Math.min(levels[levels.length-1].w,levels[levels.length-1].h)>=20) {
        var src=levels[levels.length-1], next={w:Math.floor(src.w/2),h:Math.floor(src.h/2),a:[],b:[],m:[]};
        for(var y=0;y<next.h;y++) for(var x=0;x<next.w;x++) {
            var i=2*y*src.w+2*x, j=i+src.w;
            next.a.push((src.a[i]+src.a[i+1]+src.a[j]+src.a[j+1])/4);
            next.b.push((src.b[i]+src.b[i+1]+src.b[j]+src.b[j+1])/4);
            next.m.push((src.m[i]+src.m[i+1]+src.m[j]+src.m[j+1])/4);
        }
        levels.push(next);
    }
    var coarseDx=0,coarseDy=0, best;
    for(var k=levels.length-1;k>=0;k--) {
        var l=levels[k], stride=Math.max(1,Math.ceil(Math.max(l.w,l.h)/56));
        var selected=0, points=[];
        for(var py=0;py<l.h;py+=stride) for(var px=0;px<l.w;px+=stride) {
            if(l.m[py*l.w+px]>=128) {points.push({x:px,y:py,i:py*l.w+px});selected++;}
        }
        var first=k===levels.length-1;
        var rx=first?Math.floor(l.w*.44):3, ry=first?Math.floor(l.h*.44):3;
        var candidates=[];
        best={score:-2};
        for(var dy=coarseDy*2-ry;dy<=coarseDy*2+ry;dy++) for(var dx=coarseDx*2-rx;dx<=coarseDx*2+rx;dx++) {
            var n=0,as=0,bs=0,aa=0,bb=0,ab=0;
            for(var p=0;p<points.length;p++) {
                var pt=points[p], bx=pt.x+dx, by=pt.y+dy;
                if(bx<0||by<0||bx>=l.w||by>=l.h)continue;
                var bi=by*l.w+bx;
                if(l.m[bi]<128)continue;
                var va=l.a[pt.i],vb=l.b[bi];
                n++;as+=va;bs+=vb;aa+=va*va;bb+=vb*vb;ab+=va*vb;
            }
            if(n<Math.max(12,selected*.38))continue;
            var varianceA=aa-as*as/n,varianceB=bb-bs*bs/n;
            if(varianceA<n*2||varianceB<n*2)continue;
            var score=(ab-as*bs/n)/Math.sqrt(varianceA*varianceB);
            var candidate={dx:dx,dy:dy,score:score};
            if(score>best.score)best=candidate;
            if(first)candidates.push(candidate);
        }
        if(best.score<.38)throw Error("选区内容相似度不足，请选择两层共有的清晰纹理。");
        if(first) for(var ci=0;ci<candidates.length;ci++){
            var other=candidates[ci];
            if(other.score>=best.score-.012 && Math.max(Math.abs(other.dx-best.dx),Math.abs(other.dy-best.dy))>3)
                throw Error("选区存在多个相似位置，请框选更容易区分的细节。");
        }
        coarseDx=best.dx;coarseDy=best.dy;
    }
    return best;
}
$.global.PSGPTContentOffset = PSGPTContentOffset;
$.global.PSGPTCorrelateOffset = PSGPTCorrelateOffset;

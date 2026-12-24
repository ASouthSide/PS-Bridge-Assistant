// The CEP entry point loads the alignment helper by absolute path on demand.
var PSGPT = (function () {
    if (!$.global.PSGPTSession) $.global.PSGPTSession=String((new Date()).getTime())+"-"+Math.floor(Math.random()*1000000000);
    function s(value) { return stringIDToTypeID(value); }
    function px(value) { return UnitValue(value, "px"); }
    function pixels(values) {
        return [values[0].as("px"), values[1].as("px"), values[2].as("px"), values[3].as("px")];
    }
    function selectDocument(id) {
        for (var i=0; i<app.documents.length; i++) {
            if (app.documents[i].id === id) return app.documents[i];
        }
        throw Error("发起时的 Photoshop 文档已经关闭。");
    }
    function color(amount) {
        var value = new SolidColor();
        value.rgb.red = value.rgb.green = value.rgb.blue = amount;
        return value;
    }
    function png(doc, directory, name) {
        var settings = new PNGSaveOptions();
        doc.saveAs(new File(directory + "/" + name), settings, true, Extension.LOWERCASE);
    }
    function crop(doc, range) {
        doc.crop([px(range[0]),px(range[1]),px(range[2]),px(range[3])]);
    }
    function maskFromSelection(mode) {
        var change = new ActionDescriptor();
        var c = charIDToTypeID;
        change.putClass(c("Nw  "), c("Chnl"));
        var mask = new ActionReference();
        mask.putEnumerated(c("Chnl"), c("Chnl"), c("Msk "));
        change.putReference(c("At  "), mask);
        change.putEnumerated(c("Usng"), c("UsrM"), c(mode === "black" ? "HdAl" : (mode === "white" ? "RvlA" : "RvlS")));
        executeAction(c("Mk  "), change, DialogModes.NO);
    }
    function layerPath(doc, layer) {
        var indexes = [];
        while (layer && layer.typename !== "Document") {
            var parent = layer.parent;
            var found = -1;
            for (var i = 0; i < parent.layers.length; i++) {
                if (parent.layers[i].id === layer.id) { found = i; break; }
            }
            if (found < 0) throw Error("找不到要导出的 Photoshop 图层。");
            indexes.unshift(found);
            layer = parent;
        }
        return indexes;
    }
    function isolateLayer(doc, indexes) {
        var container = doc;
        var target = null;
        for (var depth = 0; depth < indexes.length; depth++) {
            var index = indexes[depth];
            target = container.layers[index];
            if (!target) throw Error("复制文档后找不到参考图层。");
            for (var i = container.layers.length - 1; i >= 0; i--) {
                if (i === index) continue;
                var sibling = container.layers[i];
                if (sibling.typename === "ArtLayer" && sibling.isBackgroundLayer) sibling.isBackgroundLayer = false;
                sibling.remove();
            }
            if (!target.visible) target.visible = true;
            container = target;
        }
        if (target) doc.activeLayer = target;
    }
    function resizeReference(doc) {
        var width=doc.width.as("px"),height=doc.height.as("px");
        if (Math.max(width,height)>1800) {
            if (width>=height) doc.resizeImage(px(1800),undefined,undefined,ResampleMethod.BICUBIC);
            else doc.resizeImage(undefined,px(1800),undefined,ResampleMethod.BICUBIC);
        }
    }
    // Photoshop 27.6 does not copy the live selection into a duplicate.
    function duplicateWithSelection(original) {
        var state=original.activeHistoryState, alpha=null, copy=null;
        var name="PS Bridge_selection_"+new Date().getTime()+"_"+Math.floor(Math.random()*1000000);
        try {
            try {
                alpha=original.channels.add();
                alpha.name=name;
                original.activeChannels=original.componentChannels;
                original.selection.store(alpha);
                copy=original.duplicate("PS Bridge 临时参考",true);
            } finally {
                app.activeDocument=original;
                if(alpha) {
                    try { original.activeHistoryState=state; }
                    catch(undoError) { alpha.remove(); throw undoError; }
                }
            }
            app.activeDocument=copy;
            copy.activeChannels=copy.componentChannels;
            var saved=copy.channels.getByName(name);
            copy.selection.load(saved);
            saved.remove();
            copy.selection.bounds;
            return copy;
        } catch(error) {
            if(copy) copy.close(SaveOptions.DONOTSAVECHANGES);
            app.activeDocument=original;
            throw Error("无法将选区复制到临时文档："+error.message);
        }
    }
    function captureFiles(folder,id,kind,outputName,region) {
        var original=selectDocument(id);
        app.activeDocument=original;
        var width=original.width.as("px"),height=original.height.as("px");
        var bounds;
        var referenceLayerPath = null;
        if (kind!=="layer") {
            try{bounds=pixels(original.selection.bounds);}
            catch(_){throw Error("请先创建 Photoshop 选区。");}
            bounds=[Math.max(0,Math.floor(bounds[0])),Math.max(0,Math.floor(bounds[1])),
                Math.min(width,Math.ceil(bounds[2])),Math.min(height,Math.ceil(bounds[3]))];
        } else {
            referenceLayerPath = layerPath(original, original.activeLayer);
            bounds=pixels(original.activeLayer.bounds);
            bounds=[Math.max(0,Math.floor(bounds[0])),Math.max(0,Math.floor(bounds[1])),
                Math.min(width,Math.ceil(bounds[2])),Math.min(height,Math.ceil(bounds[3]))];
        }
        if(kind==="edit" && region && region.pad>0){
            var pad=Math.min(4096,region.pad);
            bounds=[Math.max(0,bounds[0]-pad),Math.max(0,bounds[1]-pad),Math.min(width,bounds[2]+pad),Math.min(height,bounds[3]+pad)];
        }
        if(bounds[2]<=bounds[0] || bounds[3]<=bounds[1]) throw Error("参考范围没有可用像素。");
        var work=null;
        try {
            work=kind==="layer" ? original.duplicate("PS Bridge 临时参考",false) : duplicateWithSelection(original);
            if(kind==="edit" || kind==="selection") {
                // Paint the feathered selection on a separate black layer.
                var selection=work.channels.add();
                work.selection.store(selection);
                var matte=work.artLayers.add();
                work.activeLayer=matte;
                work.activeChannels=work.componentChannels;
                work.selection.selectAll();
                work.selection.fill(color(0));
                work.selection.load(selection);
                if(kind==="edit" && region){
                    if(region.shrink>0)work.selection.contract(Math.min(100,region.shrink));
                    if(region.feather>0)work.selection.feather(Math.min(250,region.feather));
                }
                work.selection.fill(color(255));
                work.selection.deselect();
                pngMask(work,folder,bounds);
                if(kind==="edit") {
                    work.close(SaveOptions.DONOTSAVECHANGES);
                    work=null;
                    app.activeDocument=original;
                    work=original.duplicate("PS Bridge 临时参考",true);
                } else {
                    matte.remove();
                    work.activeChannels=work.componentChannels;
                    work.selection.load(selection);
                    selection.remove();
                }
            }
            if(work.mode!==DocumentMode.RGB) work.changeMode(ChangeMode.RGB);
            if(work.bitsPerChannel!==BitsPerChannelType.EIGHT) work.bitsPerChannel=BitsPerChannelType.EIGHT;
            if(kind==="layer") {
                app.activeDocument = work;
                work.activeChannels = work.componentChannels;
                isolateLayer(work, referenceLayerPath);
            }
            if(kind==="selection") {
                // A layer mask preserves feathering and holes in the selected shape.
                work.activeChannels=work.componentChannels;
                var selected=work.activeLayer;
                if(selected.isBackgroundLayer) selected.isBackgroundLayer=false;
                maskFromSelection();
            }
            work.selection.deselect();
            crop(work,bounds);
            // The panel measures the real encoded PNG before applying the 10 MB rule.
            png(work,folder,outputName==="attachment-1.png" ? outputName : "reference.png");
            return bounds.join(",");
        } finally {
            if(work) work.close(SaveOptions.DONOTSAVECHANGES);
            app.activeDocument=original;
        }
    }
    function pngMask(source,folder,bounds) {
        var mask=source.duplicate("PS Bridge 临时选区",true);
        try {
            mask.selection.deselect();
            if(mask.mode!==DocumentMode.RGB) mask.changeMode(ChangeMode.RGB);
            if(mask.bitsPerChannel!==BitsPerChannelType.EIGHT) mask.bitsPerChannel=BitsPerChannelType.EIGHT;
            crop(mask,bounds);
            png(mask,folder,"selection.png");
        } finally {
            mask.close(SaveOptions.DONOTSAVECHANGES);
            app.activeDocument=source;
        }
    }
    function embed(path) {
        var command=new ActionDescriptor();
        command.putPath(s("null"),new File(path));
        command.putEnumerated(s("freeTransformCenterState"),s("quadCenterState"),s("QCSAverage"));
        command.putBoolean(s("linked"),false);
        executeAction(s("placeEvent"),command,DialogModes.NO);
    }
    function applySavedMask(doc,layer,folder,left,top,targetWidth,targetHeight,maskFile) {
        var sourceId=layer.id;
        var refFile=new File(folder+"/"+(maskFile||"selection.png"));
        if(!refFile.exists) throw Error("缺少局部重绘的选区蒙版。");
        var channel=null;
        doc.activeChannels=doc.componentChannels;
        embed(refFile.fsName);
        var matte=doc.activeLayer;
        if(matte.id===sourceId) throw Error("无法创建独立的临时蒙版图层。");
        try {
            var initial=pixels(matte.bounds);
            var scaleX=targetWidth/(initial[2]-initial[0]), scaleY=targetHeight/(initial[3]-initial[1]);
            if(Math.abs(scaleX-1)>0.001 || Math.abs(scaleY-1)>0.001)
                matte.resize(100*scaleX,100*scaleY,AnchorPosition.MIDDLECENTER);
            var bounds=pixels(matte.bounds);
            matte.translate(px(left-bounds[0]),px(top-bounds[1]));
            doc.activeLayer=matte;
            // Record the translated matte in an alpha channel without using the Windows clipboard.
            channel=doc.channels.add();
            doc.selection.deselect();
            doc.activeChannels=[channel];
            var blend=new ActionDescriptor();
            var source=new ActionDescriptor();
            var ref=new ActionReference();
            ref.putEnumerated(s("channel"),s("channel"),s("RGB"));
            ref.putIdentifier(s("layer"),matte.id);
            source.putReference(s("to"),ref);
            blend.putObject(s("with"),s("calculation"),source);
            executeAction(s("applyImageEvent"),blend,DialogModes.NO);
            doc.activeChannels=doc.componentChannels;
            doc.selection.load(channel);
            doc.activeLayer=layer;
            maskFromSelection();
        } finally {
            doc.activeChannels=doc.componentChannels;
            if(channel) channel.remove();
            if(matte) matte.remove();
        }
    }
    function captureOriginal(folder,id,fileName,fullSize) {
        var original=selectDocument(id), copy=null;
        app.activeDocument=original;
        try {
            copy=original.duplicate("PS Bridge 置入基准",true);
            if(copy.mode!==DocumentMode.RGB) copy.changeMode(ChangeMode.RGB);
            if(copy.bitsPerChannel!==BitsPerChannelType.EIGHT) copy.bitsPerChannel=BitsPerChannelType.EIGHT;
            // Keep an original-size, local comparison base through 8K. Avoid huge PSB allocations.
            if(!fullSize && copy.width.as("px")*copy.height.as("px")>40000000)resizeReference(copy);
            png(copy,folder,fileName||"placement-original.png");
        } finally {
            if(copy) copy.close(SaveOptions.DONOTSAVECHANGES);
            app.activeDocument=original;
        }
    }
    function selectLayerId(id,add) {
        var ref=new ActionReference(), command=new ActionDescriptor();
        ref.putIdentifier(s("layer"),id);
        command.putReference(s("null"),ref);
        if(add) command.putEnumerated(s("selectionModifier"),s("selectionModifierType"),s("addToSelection"));
        command.putBoolean(s("makeVisible"),false);
        executeAction(s("select"),command,DialogModes.NO);
    }
    function subjectTransform(layer,plan,rect) {
        if(!plan || !isFinite(plan.scale)||!isFinite(plan.angle)||!isFinite(plan.dx)||!isFinite(plan.dy)||
           plan.scale<0.5||plan.scale>2||Math.abs(plan.angle)>35||Math.abs(plan.dx)>0.65||Math.abs(plan.dy)>0.65)
            throw Error("主体对齐参数超出范围，请重新选择对应点。");
        var w=rect[2]-rect[0],h=rect[3]-rect[1],b=pixels(layer.bounds);
        var x=(b[0]+b[2]-rect[0]-rect[2])/2,y=(b[1]+b[3]-rect[1]-rect[3])/2;
        var rad=plan.angle*Math.PI/180,co=Math.cos(rad)*plan.scale,si=Math.sin(rad)*plan.scale;
        var dx=plan.dx*w+(co-1)*x-si*y,dy=plan.dy*h+si*x+(co-1)*y;
        if(Math.abs(plan.scale-1)>0.0002)layer.resize(100*plan.scale,100*plan.scale,AnchorPosition.MIDDLECENTER);
        if(Math.abs(plan.angle)>0.01)layer.rotate(plan.angle,AnchorPosition.MIDDLECENTER);
        if(Math.abs(dx)>.15||Math.abs(dy)>.15)layer.translate(px(dx),px(dy));
        return "主体对齐 · "+(100*plan.scale).toFixed(2)+"% · "+plan.angle.toFixed(2)+"° · ΔX "+Math.round(dx)+" px · ΔY "+Math.round(dy)+" px";
    }
    function nativeAlignmentOffset(original,target,reference) {
        var targetPath=layerPath(original,target), refPath=layerPath(original,reference), clone=null;
        try {
            clone=original.duplicate("PS Bridge 对齐分析",false);
            app.activeDocument=clone;
            clone.selection.deselect();
            var a=layerAt(clone,targetPath), b=layerAt(clone,refPath);
            if(b.isBackgroundLayer) b.isBackgroundLayer=false;
            var startA=pixels(a.bounds), startB=pixels(b.bounds);
            selectLayerId(b.id,false);
            selectLayerId(a.id,true);
            var c=charIDToTypeID, descriptor=new ActionDescriptor(), layers=new ActionReference();
            layers.putEnumerated(c("Lyr "),c("Ordn"),c("Trgt"));
            descriptor.putReference(c("null"),layers);
            descriptor.putEnumerated(c("Usng"),c("ADSt"),s("ADSContent"));
            descriptor.putEnumerated(c("Aply"),s("projection"),s("translation"));
            executeAction(c("Algn"),descriptor,DialogModes.NO);
            var endA=pixels(a.bounds), endB=pixels(b.bounds);
            var dx=endA[0]-startA[0]-(endB[0]-startB[0]);
            var dy=endA[1]-startA[1]-(endB[1]-startB[1]);
            if(!isFinite(dx)||!isFinite(dy)||Math.abs(dx)>original.width.as("px")/3||Math.abs(dy)>original.height.as("px")/3)
                throw Error("对齐位移过大。");
            return {dx:dx,dy:dy};
        } finally {
            if(clone) clone.close(SaveOptions.DONOTSAVECHANGES);
            app.activeDocument=original;
        }
    }
    function applyTonePlan(layer,tone) {
        if(!tone) return "";
        var tools=[];
        if(tone.kind==="curves"){
            layer.adjustCurves(tone.points);
            tools.push("曲线");
        } else if(tone.kind==="levels"){
            layer.adjustLevels(0,255,tone.gamma,0,255);
            tools.push("色阶");
        } else if(tone.kind==="brightness"){
            layer.adjustBrightnessContrast(tone.brightness,0);
            tools.push("亮度／对比度");
        }
        if(tone.balance){
            var soft=[Math.round(tone.balance[0]/2),Math.round(tone.balance[1]/2),Math.round(tone.balance[2]/2)];
            layer.adjustColorBalance(soft,tone.balance,soft,true);
            tools.push("色彩平衡");
        }
        return tools.join("、");
    }
    function editableCorrection(doc,layer,plan,skin){
        if(!plan)throw Error("缺少色调分析数据。");
        // Clip adjustments to the one image. A duplicate would show through erased pixels.
        var c=charIDToTypeID,tools=[],baseId=layer.id,protect=null;
        doc.activeLayer=layer;
        doc.activeChannels=doc.componentChannels;
        doc.selection.deselect();
        if(skin){
            var desc=new ActionDescriptor();desc.putEnumerated(s("colors"),s("colors"),s("skinTone"));
            desc.putInteger(s("fuzziness"),40);executeAction(s("colorRange"),desc,DialogModes.NO);
            doc.selection.invert();
            protect=doc.channels.add();doc.selection.store(protect);
            doc.activeChannels=doc.componentChannels;
        }
        function adjustment(type,value,label){
            if(protect)doc.selection.load(protect);
            var mk=new ActionDescriptor(),ref=new ActionReference(),use=new ActionDescriptor();
            ref.putClass(c("AdjL"));mk.putReference(c("null"),ref);
            use.putObject(c("Type"),c(type),value);mk.putObject(c("Usng"),c("AdjL"),use);
            executeAction(c("Mk  "),mk,DialogModes.NO);
            var adjustmentLayer=doc.activeLayer;adjustmentLayer.name=(plan.trace?"AI 追色 · ":"置入校色 · ")+label;
            adjustmentLayer.grouped=true;tools.push(label);
        }
        function numbers(a){var list=new ActionList();for(var i=0;i<a.length;i++)list.putInteger(a[i]);return list;}
        var d=new ActionDescriptor(),list=new ActionList(),chan=new ActionDescriptor(),rgb=new ActionReference();
        rgb.putEnumerated(c("Chnl"),c("Chnl"),c("Cmps"));chan.putReference(c("Chnl"),rgb);
        if(plan.kind==="channels"){
            var labels=["Rd  ","Grn ","Bl  "];
            if(!plan.channels||plan.channels.length!==3)throw Error("缺少通道曲线。");
            for(var j=0;j<3;j++){
                var rgbRef=new ActionReference(),channel=new ActionDescriptor(),points=new ActionList(),curve=plan.channels[j];
                rgbRef.putEnumerated(c("Chnl"),c("Chnl"),c(labels[j]));channel.putReference(c("Chnl"),rgbRef);
                if(!curve||curve.length>16||curve.length<2)throw Error("校色曲线无效。");
                for(var k=0;k<curve.length;k++){
                    var xy=new ActionDescriptor(),x=curve[k][0],y=curve[k][1];
                    if(!(x>=0&&x<=255&&y>=0&&y<=255)||(k&&curve[k-1][0]>=x))throw Error("校色点无效。");
                    xy.putDouble(c("Hrzn"),x);xy.putDouble(c("Vrtc"),y);points.putObject(c("Pnt "),xy);
                }
                channel.putList(c("Crv "),points);list.putObject(c("CrvA"),channel);
            }
            d.putList(c("Adjs"),list);adjustment("Crvs",d,"RGB 分通道校正");
        }else if(plan.kind==="curves"||plan.kind==="brightness"){
            var pts=new ActionList(),values=plan.points||[[0,0],[128,128+plan.brightness],[255,255]];
            for(var i=0;i<values.length;i++){
                var pt=new ActionDescriptor();pt.putDouble(c("Hrzn"),values[i][0]);pt.putDouble(c("Vrtc"),values[i][1]);pts.putObject(c("Pnt "),pt);
            }
            chan.putList(c("Crv "),pts);list.putObject(c("CrvA"),chan);d.putList(c("Adjs"),list);adjustment("Crvs",d,"曲线");
        }else if(plan.kind==="levels"){
            chan.putList(c("Inpt"),numbers([0,255]));chan.putDouble(c("Gmm "),plan.gamma);
            list.putObject(c("LvlA"),chan);d.putList(c("Adjs"),list);adjustment("Lvls",d,"色阶");
        }
        if(plan.balance){
            var bal=new ActionDescriptor();bal.putList(c("MdtL"),numbers(plan.balance));bal.putBoolean(c("PrsL"),true);
            adjustment("ClrB",bal,"色彩平衡");
        }
        if(!tools.length)throw Error("没有适用的调整项。");
        if(protect){protect.remove();doc.selection.deselect();tools.push("肤色保护");}
        selectLayerId(baseId,false);
        doc.activeChannels=doc.componentChannels;
        return {layer:doc.activeLayer,status:"剪贴校色 · "+tools.join("、"),applied:true};
    }
    // Do not insert the next result between a prior image and its clipped corrections.
    function aboveCorrections(doc){
        var current=doc.activeLayer,stack=current.parent.layers,top=current;
        for(var i=0;i<stack.length;i++)if(stack[i].id===current.id)break;
        for(var j=i-1;j>=0;j--){
            var item=stack[j];
            if(item.typename!=="ArtLayer"||!item.grouped)break;
            top=item;
        }
        if(top.id!==current.id)selectLayerId(top.id,false);
        doc.activeChannels=doc.componentChannels;
    }
    function placementType(doc,layer,options){
        doc.activeLayer=layer;
        var name=layer.name;
        if(options.smartObject){
            if(layer.kind!==LayerKind.SMARTOBJECT)executeAction(s("newPlacedLayer"),new ActionDescriptor(),DialogModes.NO);
        }else if(layer.kind!==LayerKind.NORMAL)layer.rasterize(RasterizeType.ENTIRELAYER);
        var output=doc.activeLayer;
        if(options.smartObject && output.kind!==LayerKind.SMARTOBJECT)throw Error("Photoshop 未返回可编辑智能对象，已停止置入。");
        if(output.name!==name)output.name=name;
        return output;
    }
    function colorPlacement(doc,layer,reference,options) {
        if(options.tone && options.tone.kind==="skip")
            return {layer:layer,status:options.tone.reason+"，保留原色",applied:false};
        if(options.tone && options.tone.kind==="balanced")
            return {layer:layer,status:"与原画面色调接近，保留原色",applied:false};
        if(doc.mode!==DocumentMode.RGB || (!reference && !options.tone))
            return {layer:layer,status:"缺少可用的 RGB 校色基准，保留原色",applied:false,problem:true};
        var history=doc.activeHistoryState;
        function adjust(usePlan) {
            doc.activeLayer=layer;
            if(layer.kind!==LayerKind.NORMAL)layer.rasterize(RasterizeType.ENTIRELAYER);
            var raster=doc.activeLayer;
            var method=usePlan?applyTonePlan(raster,options.tone):"";
            if(!method) {
                if(!reference)throw Error("缺少匹配颜色的参考图层。");
                applyMatchColor(doc,reference,options.colorSettings);
                method="匹配颜色";
            }
            return {layer:doc.activeLayer,status:"已校色 · "+method,applied:true};
        }
        if(options.editable||options.skin){
            try{return editableCorrection(doc,layer,options.tone,options.skin);}
            catch(err){doc.activeHistoryState=history;return {layer:doc.activeLayer,status:"剪贴校色未完成，已保留原色 · "+String(err.message).replace(/[|\r\n]/g," "),applied:false,problem:true};}
        }
        try { return adjust(true); }
        catch(_) {
            doc.activeHistoryState=history;
            layer=doc.activeLayer;
            if(reference && options.tone) {
                try { return adjust(false); }
                catch(__) { doc.activeHistoryState=history; }
            }
            return {layer:doc.activeLayer,status:"Photoshop 校色未完成，保留原色",applied:false,problem:true};
        }
    }
    function saveColorPreview(folder,doc,report) {
        if(!report || !report.applied)return;
        try {
            captureOriginal(folder,doc.id,"placement-color-preview.png");
            report.preview=true;
        } catch(_) { report.preview=false; }
    }
    function generatedLayerName(taskId,preset,provider,w,h) {
        function part(value,fallback) {
            var text=String(value||"").replace(/[\x00-\x1f_]+/g," ").replace(/^\s+|\s+$/g,"");
            return text.slice(0,60)||fallback;
        }
        var names={codex:"Codex",geminiApp:"Gemini App",gemini:"Gemini API",openai:"OpenAI API",grs:"GRS API",aji:"阿吉 AI",jimeng:"即梦官方 API",jimengWeb:"即梦网页端",jimengProxy:"即梦兼容 API",momo:"墨墨代理"};
        var service=names.hasOwnProperty(provider)?names[provider]:provider;
        if(service==="Gemini" || service==="OpenAI") service+=" API";
        return [/^PSB-/.test(taskId)?"PSB":"AI插件生成",part(preset,"自定义"),w+"×"+h,part(service,"未知渠道"),
            part(String(taskId||"").replace(/^(?:PSB|ps bridge|psgpt)-/,""),"未知编号")].join("_");
    }
    function visibleBackground(doc) {
        try { if(doc.backgroundLayer.visible) return doc.backgroundLayer; } catch (_) {}
        function bottomPixel(parent) {
            for(var i=parent.layers.length-1;i>=0;i--){
                var item=parent.layers[i], nested;
                if(!item.visible) continue;
                if(item.typename==="ArtLayer" && item.kind===LayerKind.NORMAL) return item;
                if(item.typename==="LayerSet"){nested=bottomPixel(item);if(nested)return nested;}
            }
            return null;
        }
        return bottomPixel(doc);
    }
    // Transparent layers have tight pixel bounds. Use the full placed rectangle instead.
    function placedFrame(layer,fx){
        if(!fx)return pixels(layer.bounds);
        var ref=new ActionReference();
        ref.putIdentifier(s("layer"),layer.id);
        var desc=executeActionGet(ref).getObjectValue(s("smartObjectMore"));
        var quad=desc.getList(s("transform"));
        return [quad.getDouble(0),quad.getDouble(1),quad.getDouble(4),quad.getDouble(5)];
    }
    function placeFile(folder,id,width,height,kind,range,resultWidth,resultHeight,archive,taskId,preset,provider,options,report) {
        options=options||{};
        if(options.smartObject&&options.match)options.editable=true;
        var fx=options.transparentFx===true;
        if(fx){options.match=false;options.subject=null;}
        var doc=id?selectDocument(id):app.documents.add(px(resultWidth),px(resultHeight),72,"AI 成图",NewDocumentMode.RGB,fx?DocumentFill.TRANSPARENT:DocumentFill.WHITE);
        var warnings=[];
        var reference=id && (options.align || options.match) ? visibleBackground(doc) : null;
        app.activeDocument=doc;
        var history=doc.activeHistoryState;
        var previous=null;
        try {
            var canvasWidth=doc.width.as("px"),canvasHeight=doc.height.as("px");
            if(kind==="edit" && doc.mode!==DocumentMode.RGB) throw Error("局部重绘请使用 RGB 文档。");
            if(id) {
                try { doc.selection.bounds; previous=doc.channels.add(); doc.selection.store(previous); }
                catch(_){ if(previous){previous.remove(); previous=null;} }
            }
            doc.selection.deselect();
            doc.activeChannels=doc.componentChannels;
            aboveCorrections(doc);
            embed(archive || folder+(options.repaired ? "/repair-result.png" : "/result.png"));
            var layer=doc.activeLayer, placedId=layer.id;
            selectLayerId(placedId,false);
            doc.activeChannels=doc.componentChannels;
            layer.name=generatedLayerName(taskId,preset,provider,resultWidth,resultHeight);
            var useBounds=kind==="edit" || (options.align && (kind==="layer"||kind==="selection") && range && width>0 && height>0);
            var target=useBounds?range.split(","):[0,0,canvasWidth,canvasHeight];
            for(var i=0;i<4;i++) target[i]=Number(target[i]);
            var scaleX=1,scaleY=1;
            if(useBounds && width>0 && height>0){
                scaleX=canvasWidth/width; scaleY=canvasHeight/height;
                target[0]*=scaleX; target[2]*=scaleX;
                target[1]*=scaleY; target[3]*=scaleY;
            }
            var b=placedFrame(layer,fx);
            var sx=(target[2]-target[0])/(b[2]-b[0]);
            var sy=(target[3]-target[1])/(b[3]-b[1]);
            if(!isFinite(sx)||!isFinite(sy)||sx<=0||sy<=0) throw Error("成图没有可用的像素边界。");
            if(kind!=="edit") sx=sy=Math.min(sx,sy);
            if(Math.abs(sx-1)>0.001||Math.abs(sy-1)>0.001) layer.resize(100*sx,100*sy,AnchorPosition.MIDDLECENTER);
            b=placedFrame(layer,fx);
            layer.translate(px((target[0]+target[2]-b[0]-b[2])/2),px((target[1]+target[3]-b[1]-b[3])/2));
            if(!fx && options.align && kind!=="edit") {
                if(options.subject){
                    var beforeSubject=doc.activeHistoryState;
                    try {
                        var subjectStatus=subjectTransform(layer,options.subject,target);
                        if(report)report.subject=subjectStatus;
                    }catch(subjectError){
                        doc.activeHistoryState=beforeSubject;
                        layer=doc.activeLayer;
                        warnings.push("主体变换失败，已保留初始位置。可在「校色与对齐」使用两点对齐");
                    }
                }else if(useBounds && (target[0]>0||target[1]>0||target[2]<canvasWidth||target[3]<canvasHeight)){
                    warnings.push("主体特征不足，已按原参考范围置入");
                }else if(!reference) warnings.push("未找到可对齐的背景像素图层");
                else {
                    var beforeAlign=doc.activeHistoryState;
                    try {
                        if(previous) doc.selection.load(previous); else doc.selection.selectAll();
                        var shift=nativeAlignmentOffset(doc,layer,reference);
                        if(shift.dx || shift.dy) layer.translate(px(shift.dx),px(shift.dy));
                    } catch (_) {
                        doc.activeHistoryState=beforeAlign;
                        warnings.push("背景纹理不足或位置不唯一，保留原位置");
                    }
                    doc.selection.deselect();
                    layer=doc.activeLayer;
                }
            }
            if(options.match && !(options.editable||options.skin)) {
                var colorResult=colorPlacement(doc,layer,reference,options);
                layer=colorResult.layer;
                placedId=layer.id;
                if(report){report.status=colorResult.status;report.applied=colorResult.applied;}
                if(colorResult.problem)warnings.push(colorResult.status);
            }
            layer=placementType(doc,layer,options);placedId=layer.id;
            if(kind==="edit") applySavedMask(doc,layer,folder,target[0],target[1],target[2]-target[0],target[3]-target[1]);
            else if(options.mask) {
                doc.activeLayer=layer;
                if(options.mask==="auto" && kind==="selection" && range && width>0 && height>0 &&
                    (new File(folder+"/selection.png")).exists) {
                    var savedBounds=range.split(","), mx=canvasWidth/width, my=canvasHeight/height;
                    applySavedMask(doc,layer,folder,savedBounds[0]*mx,savedBounds[1]*my,
                        (savedBounds[2]-savedBounds[0])*mx,(savedBounds[3]-savedBounds[1])*my);
                } else if(options.mask==="auto" && kind==="selection" && previous) {
                    doc.selection.load(previous);
                    maskFromSelection();
                } else {
                    doc.selection.deselect();
                    maskFromSelection(options.mask==="black" ? "black" : "white");
                }
            }
            if(options.match && (options.editable||options.skin)){
                selectLayerId(placedId,false);doc.selection.deselect();
                var editableResult=colorPlacement(doc,doc.activeLayer,reference,options);
                if(report){report.status=editableResult.status;report.applied=editableResult.applied;}
                if(editableResult.problem)warnings.push(editableResult.status);
            }
            if(previous){doc.selection.load(previous);previous.remove();}else{doc.selection.deselect();}
            // Removing the temporary matte can invalidate a DOM layer reference.
            if(doc.activeLayer.id!==placedId) {
                var ref=new ActionReference(), command=new ActionDescriptor();
                ref.putIdentifier(s("layer"),placedId);
                command.putReference(s("null"),ref);
                command.putBoolean(s("makeVisible"),false);
                executeAction(s("select"),command,DialogModes.NO);
            }
            doc.activeChannels=doc.componentChannels;
            if(!fx)saveColorPreview(folder,doc,report);
            return warnings.join("；");
        } catch(error) {
            if(id) doc.activeHistoryState=history;
            else doc.close(SaveOptions.DONOTSAVECHANGES);
            throw error;
        }
    }
    function checkSession(session){
        if(session && session!==$.global.PSGPTSession)throw Error("发起时的 Photoshop 文档已经关闭。");
    }
    function moveVersion(layer,group){
        // Keep the colour adjustment and its image together without moving unrelated linked layers.
        var links=layer.linkedLayers||[],adjustment=null,visible=layer.visible;
        for(var i=0;i<links.length;i++){
            if(links[i].typename==="LayerSet"&&links[i].name==="置入校色 · 可关闭")adjustment=links[i];
        }
        var stack=layer.parent.layers,clips=[];
        for(i=0;i<stack.length;i++)if(stack[i].id===layer.id)break;
        for(var j=i-1;j>=0;j--){
            var clip=stack[j];
            if(clip.typename!=="ArtLayer"||!clip.grouped||clip.name.indexOf("置入校色 · ")!==0)break;
            clips.push(clip);
        }
        layer.move(group,ElementPlacement.INSIDE);
        var below=layer;
        for(i=0;i<clips.length;i++){
            clips[i].move(below,ElementPlacement.PLACEBEFORE);
            clips[i].grouped=true;below=clips[i];
        }
        if(adjustment)adjustment.move(layer,ElementPlacement.PLACEBEFORE);
        layer.visible=visible;
    }
    function versionGroup(doc,layer,series,taskId,seen) {
        var key="series:"+series, record=seen[key], root=null, old=seen[series], first=null;
        if(record&&record.doc===doc.id){
            for(var i=0;i<doc.layerSets.length;i++)if(doc.layerSets[i].id===record.group)root=doc.layerSets[i];
        }
        if(!root){
            if(old&&old.doc===doc.id)visitLayers(doc,"",function(l){if(l.id===old.layer&&l.parent.typename==="Document")first=l;});
            root=doc.layerSets.add();root.name=first?first.name:"AI 生成版本 · "+series;
            if(first){
                var original=root.layerSets.add();original.name="第 1 轮";
                moveVersion(first,original);
            }
            seen[key]={group:root.id,doc:doc.id};
        }
        var round=root.layerSets.add();round.name="第 "+root.layerSets.length+" 轮 · "+taskId.slice(-6);
        moveVersion(layer,round);
        doc.activeLayer=layer;
        return [root.id,round.id];
    }
    function placeWithReceipt(folder,id,w,h,kind,range,rw,rh,file,taskId,preset,provider,options){
        if(options&&options.session)checkSession(options.session);
        var expected=generatedLayerName(taskId,preset,provider,rw,rh);
        var doc=id?selectDocument(id):null,prior=null;
        var seen=$.global.PSBridgeReceipts || ($.global.PSBridgeReceipts={});
        var last=seen[taskId];
        if(!doc && last)doc=documentIfOpen(last.doc);
        if(doc) visitLayers(doc,"",function(candidate){
            if(candidate.name===expected || (last && last.doc===doc.id && last.layer===candidate.id))prior=candidate;
        });
        if(prior && !confirm("此任务已有图层「"+prior.name+"」。是否另放一份？",true)){
            app.activeDocument=doc;
            doc.activeLayer=prior;
            return [doc.id,prior.id,encodeURIComponent(prior.name),"已定位已有图层，未重复置入","",0].join("|");
        }
        var report={};
        var warning=placeFile(folder,id,w,h,kind,range,rw,rh,file,taskId,preset,provider,options,report);
        doc=app.activeDocument;
        var layer=doc.activeLayer;
        var groups=[0,0];
        if(options && options.series && options.series!==taskId){
            var mark=doc.activeHistoryState;
            try{groups=versionGroup(doc,layer,options.series,taskId,seen);}
            catch(e){doc.activeHistoryState=mark;warning+=" 版本分组未完成，已保留图层";layer=doc.activeLayer;}
        }
        seen[taskId]={doc:doc.id,layer:layer.id};
        return [doc.id,layer.id,encodeURIComponent(layer.name),warning,report.status||"",report.preview?"1":"",groups[0],groups[1],report.subject||""].join("|");
    }
    function placeElements(folder,id,rw,rh,parts,taskId,preset,provider,options) {
        checkSession(options&&options.session);
        if(!parts || !parts.length) throw Error("请先确认要生成的独立元素。");
        var doc=id?selectDocument(id):app.documents.add(px(rw),px(rh),72,"AI 新增元素",NewDocumentMode.RGB,DocumentFill.TRANSPARENT);
        app.activeDocument=doc;
        options=options||{};
        var history=doc.activeHistoryState, selection=null, group=null, layer=null, warnings=[], colorCount=0, colorStatus="";
        var dw=doc.width.as("px"), dh=doc.height.as("px");
        var scaleX=Math.min(dw/rw,dh/rh), scaleY=scaleX;
        var ox=(dw-rw*scaleX)/2, oy=(dh-rh*scaleY)/2;
        var patch=options.patch;
        if(patch && patch.bounds && patch.width>0 && patch.height>0){
            var box=patch.bounds, rx=dw/patch.width, ry=dh/patch.height;
            ox=box.left*rx;
            oy=box.top*ry;
            scaleX=(box.right-box.left)*rx/rw;
            scaleY=(box.bottom-box.top)*ry/rh;
            if(patch.fit){
                var fit=Math.min(scaleX,scaleY);
                ox+=(rw*scaleX-rw*fit)/2;oy+=(rh*scaleY-rh*fit)/2;
                scaleX=scaleY=fit;
            }
        }
        var reference=id ? visibleBackground(doc) : null;
        function previousLayer(parent,layerId) {
            for(var i=0;i<parent.layers.length;i++){
                var item=parent.layers[i];
                if(item.id===layerId) return item;
                if(item.typename==="LayerSet"){
                    var child=previousLayer(item,layerId);
                    if(child)return child;
                }
            }
            return null;
        }
        function finishLayer(layer) {
            var corrected=colorPlacement(doc,layer,reference,options);
            if(corrected.applied)colorCount++;
            colorStatus=corrected.status;
            if(corrected.problem && warnings.join().indexOf(corrected.status)<0)warnings.push(corrected.status);
            return corrected.layer;
        }
        try {
            if(options.align && !patch && reference){
                try {
                    doc.selection.deselect();
                    embed(folder+"/"+(options.repaired?"repair-result.png":"result.png"));
                    layer=doc.activeLayer;
                    var bounds=pixels(layer.bounds);
                    layer.resize(100*rw*scaleX/(bounds[2]-bounds[0]),100*rh*scaleY/(bounds[3]-bounds[1]),AnchorPosition.MIDDLECENTER);
                    bounds=pixels(layer.bounds);
                    layer.translate(px(ox-bounds[0]),px(oy-bounds[1]));
                    var shift=nativeAlignmentOffset(doc,layer,reference);
                    ox+=shift.dx;
                    oy+=shift.dy;
                } catch (_) {
                    warnings.push("背景纹理不足或位置不唯一，保留原位置");
                } finally {
                    doc.activeHistoryState=history;
                    reference=visibleBackground(doc);
                }
            }
            try { doc.selection.bounds;selection=doc.channels.add();doc.selection.store(selection); } catch (_) {}
            doc.selection.deselect();
            aboveCorrections(doc);
            if(parts.length>1){
                group=doc.layerSets.add();
                group.name=generatedLayerName(taskId,preset,provider,rw,rh);
            }
            for(var n=0;n<parts.length;n++){
                var p=parts[n];
                if(!/^element-[1-9][0-9]*\.png$/.test(p.file)||!isFinite(p.x)||!isFinite(p.y)||!isFinite(p.w)||!isFinite(p.h)||
                    p.x<0||p.y<0||p.w<=0||p.h<=0||p.x+p.w>rw||p.y+p.h>rh||!new File(folder+"/"+p.file).exists)
                    throw Error("独立元素文件或坐标无效。");
                aboveCorrections(doc);
                embed(folder+"/"+p.file);
                layer=doc.activeLayer;
                if(group && layer.parent.id!==group.id)layer.move(group,ElementPlacement.INSIDE);
                layer.name=String(p.name||"新增元素").replace(/[\x00-\x1f]/g," ").slice(0,100);
                var b=pixels(layer.bounds);
                layer.resize(100*p.w*scaleX/(b[2]-b[0]),100*p.h*scaleY/(b[3]-b[1]),AnchorPosition.MIDDLECENTER);
                b=pixels(layer.bounds);
                layer.translate(px(ox+p.x*scaleX-b[0]),px(oy+p.y*scaleY-b[1]));
                layer=finishLayer(layer);
                layer=placementType(doc,layer,options);
                if(p.softMask){
                    var sourceId=layer.id;
                    var beforeMask=doc.activeHistoryState;
                    for(var attempt=0;attempt<2;attempt++){
                        try{
                            applySavedMask(doc,layer,folder,ox+p.x*scaleX,oy+p.y*scaleY,p.w*scaleX,p.h*scaleY,p.file.replace(".png","-mask.png"));
                            break;
                        }catch(maskError){
                            if(attempt)throw maskError;
                            doc.activeHistoryState=beforeMask;
                            selectLayerId(sourceId,false);layer=doc.activeLayer;
                        }
                    }
                    doc.selection.deselect();
                    selectLayerId(sourceId,false);
                    layer=doc.activeLayer;
                }
                if(!p.softMask && options.mask)maskFromSelection(options.mask==="black"?"black":"white");
            }
            doc.activeChannels=doc.componentChannels;
            if(selection){doc.selection.load(selection);selection.remove();}
            var replaced=options.replacePlacement;
            if(replaced && replaced.documentId===doc.id){
                var oldLayer=previousLayer(doc,replaced.layerId);
                if(oldLayer && oldLayer.name===replaced.name){
                    // Older receipts may have a linked correction group containing a full copy.
                    var linked=oldLayer.linkedLayers||[];
                    for(var k=0;k<linked.length;k++)if(linked[k].typename==="LayerSet" && linked[k].name==="置入校色 · 可关闭")linked[k].visible=false;
                    oldLayer.visible=false;
                }
            }
            if(group) doc.activeLayer=group; else if(layer) doc.activeLayer=layer;
            if(options.remember) {
                var report={applied:colorCount>0};
                saveColorPreview(folder,doc,report);
                return [parts.length,doc.id,doc.activeLayer.id,encodeURIComponent(doc.activeLayer.name),warnings.join("；"),
                    colorCount?"已校色 · "+colorCount+"/"+parts.length+" 个图层":colorStatus,report.preview?"1":""].join("|");
            }
            return [parts.length].concat(warnings).join("；");
        } catch(error) {
            if(id)doc.activeHistoryState=history;else doc.close(SaveOptions.DONOTSAVECHANGES);
            throw error;
        }
    }
    function run(callback) {
        var saved=app.displayDialogs;
        app.displayDialogs=DialogModes.NO;
        try {return "OK|"+callback();}
        catch(error){return "ERR|"+error.message+(error.line?"（JSX "+error.line+"）":"");}
        finally{app.displayDialogs=saved;}
    }
    var layerPreview = null;
    function visitLayers(parent, prefix, callback) {
        for (var i = 0; i < parent.layers.length; i++) {
            var layer = parent.layers[i];
            var label = prefix + layer.name;
            if (layer.typename === "LayerSet") visitLayers(layer, label + " / ", callback);
            else callback(layer, label);
        }
    }
    function layerAt(doc, indexes) {
        var layer = doc;
        for (var i = 0; i < indexes.length; i++) layer = layer.layers[indexes[i]];
        return layer;
    }
    function alignmentOffset(doc, target, reference, mode) {
        if (mode === "content") return nativeAlignmentOffset(doc, target, reference);
        var a = pixels(target.bounds), b = pixels(reference.bounds);
        if (a[0] >= a[2] || a[1] >= a[3] || b[0] >= b[2] || b[1] >= b[3])
            throw Error("目标和参考图层都需要有可对齐的内容。");
        return {dx:Math.round((b[0]+b[2]-a[0]-a[2])/2), dy:Math.round((b[1]+b[3]-a[1]-a[3])/2)};
    }
    function matchValue(settings, key, fallback, maximum) {
        var value = Number(settings && settings[key] !== undefined ? settings[key] : fallback);
        if (!isFinite(value) || value < 0 || value > maximum) throw Error("校色参数超出范围。");
        return Math.round(value);
    }
    function applyMatchColor(doc, reference, settings) {
        var descriptor = new ActionDescriptor(), source = new ActionReference();
        source.putIdentifier(s("layer"), reference.id);
        source.putName(s("document"), doc.name);
        descriptor.putReference(s("source"), source);
        descriptor.putInteger(s("lightness"), matchValue(settings, "lightness", 100, 200));
        descriptor.putInteger(s("colorRange"), matchValue(settings, "colorRange", 100, 200));
        descriptor.putInteger(s("fade"), matchValue(settings, "fade", 0, 100));
        descriptor.putBoolean(s("selection"), false);
        executeAction(s("matchColor"), descriptor, DialogModes.NO);
    }
    function documentIfOpen(id) {
        try { return selectDocument(id); } catch (_) { return null; }
    }
    return {
        selectionRevision:16,
        traceTarget:function(){return run(function(){
            if(!app.documents.length)throw Error("请先打开照片。");
            var d=app.activeDocument,l=d.activeLayer;
            if(d.mode!==DocumentMode.RGB||l.typename!=="ArtLayer"||
                !(l.kind===LayerKind.NORMAL||l.kind===LayerKind.SMARTOBJECT))throw Error("请选择 RGB 文档中的照片或智能对象图层。");
            return l.id+"|"+encodeURIComponent(l.name);
        });},
        applyTrace:function(id,t,w,h,session,plan){return run(function(){
            checkSession(session);
            var d=app.activeDocument,target=d.activeLayer,previous=d.activeHistoryState;
            if(d.id!==id||target.id!==t||d.width.as("px")!==w||d.height.as("px")!==h)throw Error("文档、画布或目标图层已变化，请重新预览。");
            if(!plan||plan.kind!=="channels")throw Error("追色参数不完整。");
            var selection=null;
            try{
                try{d.selection.bounds;selection=d.channels.add();d.selection.store(selection);d.activeChannels=d.componentChannels;}catch(noSelection){if(selection)throw noSelection;}
                if(target.isBackgroundLayer||target.allLocked){target=target.duplicate();target.name="AI 追色 · 原图副本";}
                editableCorrection(d,target,plan,false);
                if(selection){d.selection.load(selection);selection.remove();}
                d.activeChannels=d.componentChannels;
                return "已建立 AI 追色剪贴曲线";
            }catch(e){d.activeHistoryState=previous;throw e;}
        });},
        glowMaskSource:function(id,t){return run(function(){
            var d=app.activeDocument;
            if(d.id!==id||d.activeLayer.id!==t)throw Error("请切回需要辉光的人物图层。");
            try{d.selection.bounds;return "selection";}catch(noSelection){return "alpha";}
        });},
        applyGlow:function(id,t,w,h,session,folder){return run(function(){
            checkSession(session);
            var d=app.activeDocument,target=d.activeLayer,history=d.activeHistoryState,copy=null;
            if(d.id!==id||target.id!==t||d.width.as("px")!==w||d.height.as("px")!==h)
                throw Error("文档、画布或目标图层已变化，请重新预览。");
            try{
                copy=app.open(new File(folder+"/result.png"));
                if(copy.width.as("px")!==w||copy.height.as("px")!==h)throw Error("辉光图层尺寸不一致。");
                var layer=copy.activeLayer.duplicate(target,ElementPlacement.PLACEBEFORE);
                app.activeDocument=d;layer.name="人物轮廓辉光 · 本地";layer.blendMode=BlendMode.SCREEN;d.activeLayer=layer;
                return "";
            }catch(e){app.activeDocument=d;d.activeHistoryState=history;throw e;}
            finally{if(copy){app.activeDocument=copy;copy.close(SaveOptions.DONOTSAVECHANGES);}app.activeDocument=d;}
        });},
        studioCurves:function(id,t,ref,plan,skin){return run(function(){
            if(!app.documents.length||app.activeDocument.id!==id)throw Error("请切回预览文档。");
            var d=app.activeDocument,h=d.activeHistoryState;
            try{
                if(d.mode!==DocumentMode.RGB)throw Error("请先切换到 RGB 模式。");
                selectLayerId(ref,false);
                selectLayerId(t,false);
                var target=d.activeLayer;
                if(target.id!==t||target.isBackgroundLayer||target.allLocked)throw Error("目标图层已改变。");
                if(plan.kind!=="channels")throw Error("缺少 RGB 校正。");
                return editableCorrection(d,target,plan,skin).status;
            }catch(e){d.activeHistoryState=h;throw e;}
        });},
        studioGrid:function(id,t,folder,label){return run(function(){
            if(!app.documents.length||app.activeDocument.id!==id)throw Error("请切回预览文档。");
            var d=selectDocument(id);app.activeDocument=d;var h=d.activeHistoryState,copy=null;
            try{
                selectLayerId(t,false);var target=d.activeLayer;
                copy=app.open(new File(folder+"/result.png"));
                if(copy.width.as("px")!==d.width.as("px")||copy.height.as("px")!==d.height.as("px"))throw Error("画布已改变，请重新预览。");
                var result=copy.activeLayer.duplicate(target,ElementPlacement.PLACEBEFORE);
                app.activeDocument=d;result.name=target.name+" · "+(label||"网格对齐");d.activeLayer=result;return "";
            }catch(e){app.activeDocument=d;d.activeHistoryState=h;throw e;}
            finally{if(copy)copy.close(SaveOptions.DONOTSAVECHANGES);app.activeDocument=d;}
        });},
        studioDocs:function(){return run(function(){
            var a=[];for(var i=0;i<app.documents.length;i++){var d=app.documents[i];a.push(d.id+","+encodeURIComponent(d.name));}return a.join("|");
        });},
        studioActivate:function(id){return run(function(){app.activeDocument=selectDocument(id);return "";});},
        studioReceipt:function(id,layerId,session){return run(function(){
            checkSession(session);
            var d=selectDocument(id), found=false;
            visitLayers(d,"",function(layer){if(layer.id===layerId)found=true;});
            return found?"1":"0";
        });},
        studioGroup:function(id,ids,name,session,groupId){return run(function(){
            checkSession(session);
            var d=selectDocument(id);app.activeDocument=d;var h=d.activeHistoryState;
            try{
                var group=null,i,common=null,same=true;
                for(i=0;i<ids.length;i++){
                    selectLayerId(ids[i],false);
                    var parent=d.activeLayer.parent;
                    if(parent.typename!=="LayerSet"||(common&&common.id!==parent.id))same=false;
                    common=parent;
                    if(parent.typename==="LayerSet"&&groupId&&parent.id===groupId)group=parent;
                }
                if(same&&common&&(common.id===groupId||common.name===name))return String(common.id);
                if(!group){group=d.layerSets.add();group.name=name;}
                for(i=ids.length-1;i>=0;i--){
                    selectLayerId(ids[i],false);
                    if(d.activeLayer.parent.typename!=="LayerSet"||d.activeLayer.parent.id!==group.id)
                        moveVersion(d.activeLayer,group);
                }
                return String(group.id);
            }catch(err){d.activeHistoryState=h;throw err;}
        });},
        studioAction:function(set,name){return run(function(){app.doAction(name,set);return "";});},
        studioZone:function(id,op,names,force){return run(function(){
            var d=selectDocument(id),prefix="PS Bridge • ",channels=[],labels=[],i,j,c;
            if(d.id!==app.activeDocument.id)throw Error("请先切回原文档。");
            var size=d.width.as("px")+"x"+d.height.as("px"),h=d.activeHistoryState;
            for(i=0;i<d.channels.length;i++){
                c=d.channels[i];if(c.name.indexOf(prefix)!==0)continue;
                if(op==="list")labels.push(encodeURIComponent(c.name.substring(prefix.length)));
                else for(j=0;j<names.length;j++)if(c.name===prefix+names[j])channels.push(c);
            }
            if(op==="list")return labels.join("|");
            try{
                if(op==="save"){
                    if(!names[0]||names[0].length>60)throw Error("请输入 1 到 60 字的名称。");
                    d.selection.bounds;
                    c=d.channels.add();c.name=prefix+names[0]+" "+(new Date()).getTime().toString().slice(-5)+" • "+size;d.selection.store(c);
                    d.activeChannels=d.componentChannels;return "";
                }
                if(channels.length!==names.length)throw Error("同名或缺少通道，请检查名称。");
                for(i=0;i<channels.length;i++)if(!force&&channels[i].name.split(" • ").pop()!==size)return "size";
                for(i=0;i<channels.length;i++){
                    if(op==="删除")channels[i].remove();
                    else d.selection.load(channels[i],op==="从当前选区减去"?SelectionType.DIMINISH:(i?SelectionType.EXTEND:SelectionType.REPLACE));
                }
                return "";
            }catch(e){d.activeHistoryState=h;throw e;}
        });},
        studioSample:function(id,layerId,folder,name,mode){return run(function(){
            var doc=selectDocument(id),copy=null,target;
            app.activeDocument=doc;
            visitLayers(doc,"",function(l){if(l.id===layerId)target=l;});
            if(!target)throw Error("图层已失效。");
            var indices=layerPath(doc,target);
            try{
                copy=mode==="lock"?duplicateWithSelection(doc):doc.duplicate("PS Bridge 取样",false);
                app.activeDocument=copy;
                if(mode==="lock"){
                    copy.selection.bounds;
                    var chan=copy.channels.add();copy.selection.store(chan);copy.activeChannels=copy.componentChannels;
                    copy.activeLayer=copy.artLayers.add();copy.selection.selectAll();copy.selection.fill(color(0));
                    copy.selection.load(chan);copy.selection.fill(color(255));copy.selection.deselect();copy.flatten();
                }else{
                    copy.selection.deselect();isolateLayer(copy,indices);
                    if(mode==="unmasked"){
                        var del=new ActionDescriptor(),ref=new ActionReference();ref.putEnumerated(s("channel"),s("channel"),s("mask"));
                        del.putReference(s("null"),ref);del.putBoolean(s("apply"),false);executeAction(s("delete"),del,DialogModes.NO);
                    }
                    if(mode==="mask"){
                        var rr=new ActionReference(),ds=new ActionDescriptor(),mr=new ActionReference();
                        rr.putProperty(s("channel"),s("selection"));ds.putReference(s("null"),rr);
                        mr.putEnumerated(s("channel"),s("channel"),s("mask"));ds.putReference(s("to"),mr);
                        executeAction(s("set"),ds,DialogModes.NO);
                        var saved=copy.channels.add();copy.selection.store(saved);copy.activeChannels=copy.componentChannels;
                        copy.activeLayer=copy.artLayers.add();copy.selection.selectAll();copy.selection.fill(color(0));copy.selection.load(saved);copy.selection.fill(color(255));copy.selection.deselect();copy.flatten();
                    }
                }
                if(copy.mode!==DocumentMode.RGB)copy.changeMode(ChangeMode.RGB);
                if(mode==="subject"||mode==="trace") {
                    var factor=(mode==="trace"?1024:1600)/Math.max(copy.width.as("px"),copy.height.as("px"));
                    if(factor<1)copy.resizeImage(px(Math.round(copy.width.as("px")*factor)),px(Math.round(copy.height.as("px")*factor)),null,ResampleMethod.BICUBIC);
                }
                png(copy,folder,name);return "";
            }finally{if(copy)copy.close(SaveOptions.DONOTSAVECHANGES);app.activeDocument=doc;}
        });},
        studioMatte:function(id,targetId,folder,defringe){return run(function(){
            var d=selectDocument(id);app.activeDocument=d;var h=d.activeHistoryState;
            try{
                selectLayerId(targetId,false);var copy=d.activeLayer.duplicate();d.activeLayer=copy;copy.name+=" · 精修蒙版";
                d.selection.deselect();var del=new ActionDescriptor(),ref=new ActionReference();
                ref.putEnumerated(s("channel"),s("channel"),s("mask"));del.putReference(s("null"),ref);
                del.putBoolean(s("apply"),false);executeAction(s("delete"),del,DialogModes.NO);
                if(defringe){
                    if(copy.kind!==LayerKind.NORMAL)copy.rasterize(RasterizeType.ENTIRELAYER);
                    var desc=new ActionDescriptor();desc.putUnitDouble(s("width"),s("pixelsUnit"),defringe);
                    executeAction(s("defringe"),desc,DialogModes.NO);
                }
                applySavedMask(d,copy,folder,0,0,d.width.as("px"),d.height.as("px"));
                selectLayerId(targetId,false);d.activeLayer.visible=false;selectLayerId(copy.id,false);return "";
            }catch(e){d.activeHistoryState=h;throw Error("请确认当前图层有像素蒙版且可编辑。"+e.message);}
        });},
        studioActive:function(){return run(function(){return String(app.activeDocument.activeLayer.id);});},
        studioTone:function(id){return run(function(){
            var doc=selectDocument(id);app.activeDocument=doc;var dup=doc.duplicate("PS Bridge 调色",true);
            try{
                dup.activeLayer.autoLevels();var result=dup.activeLayer.duplicate(doc,ElementPlacement.PLACEATBEGINNING);
                app.activeDocument=doc;result.name="自动色阶";doc.activeLayer=result;
            }finally{dup.close(SaveOptions.DONOTSAVECHANGES);app.activeDocument=doc;}
            return "";
        });},
        studioFile:function(op,source,id){return run(function(){
            var old=app.documents.length?app.activeDocument:null,d,f=new File(source),opened=null;
            if(op==="open"){
                for(var i=0;i<app.documents.length;i++){
                    var same=false;try{same=app.documents[i].fullName.fsName===f.fsName;}catch(_){}
                    if(same)throw Error("源文件已在编辑，请先关闭。");
                }
                try{
                    opened=app.open(f);d=opened.duplicate("PS Bridge 批处理副本",false);
                }finally{if(opened)opened.close(SaveOptions.DONOTSAVECHANGES);}
                app.activeDocument=d;return String(d.id);
            }
            d=selectDocument(id);app.activeDocument=d;
            if(op==="save"){
                if(f.exists)throw Error("输出已存在，停止覆盖。");
                var opt=new PhotoshopSaveOptions();opt.layers=true;d.saveAs(f,opt,true,Extension.LOWERCASE);
            }
            if(op==="close")d.close(SaveOptions.DONOTSAVECHANGES);
            return "";
        });},
        studioVerify:function(folder){return run(function(){
            var old=app.documents.length?app.activeDocument:null,a=null,b=null,src=null,log=[];
            try{
                src=app.documents.add(px(120),px(80),72,"PS Bridge 标记",NewDocumentMode.RGB,DocumentFill.TRANSPARENT);
                var corners=[[0,0],[115,75],[0,75],[115,0]];
                for(var i=0;i<4;i++){
                    var x=corners[i][0],y=corners[i][1];
                    src.selection.select([[x,y],[x+5,y],[x+5,y+5],[x,y+5]]);src.selection.fill(color(255));
                }
                src.selection.deselect();png(src,folder,"result.png");
                src.selection.selectAll();src.selection.fill(color(255));src.flatten();png(src,folder,"selection.png");
                src.close(SaveOptions.DONOTSAVECHANGES);src=null;
                a=app.documents.add(px(240),px(160),72,"PS Bridge 自检");
                b=app.documents.add(px(32),px(32),72,"PS Bridge 切换测试");
                for(var j=0;j<3;j++){
                    app.activeDocument=b;
                    placeFile(folder,a.id,j===2?120:240,j===2?80:160,j?"edit":"text",j===2?"6,4,114,76":"12,8,132,88",120,80,null,"test"+j,"","",{},null);
                    var l=a.activeLayer,actual=pixels(l.bounds),expected=[[0,0,240,160],[12,8,132,88],[12,8,228,152]][j];
                    if(app.activeDocument.id!==a.id||!l.id)throw Error("文档或图层不匹配。");
                    for(var k=0;k<4;k++)if(Math.abs(actual[k]-expected[k])>2)throw Error("置入范围异常 "+j+" "+l.name+" #"+l.id+" "+actual.join(","));
                    log.push(["切换文档与整图","选区","缩放"][j]+" #"+l.id+" · "+actual.join(","));
                }
                return log.join("\n");
            }finally{
                if(src)src.close(SaveOptions.DONOTSAVECHANGES);if(b)b.close(SaveOptions.DONOTSAVECHANGES);
                if(a)a.close(SaveOptions.DONOTSAVECHANGES);if(old)app.activeDocument=old;
            }
        });},
        focusPlacement:function(id,layerId,name){
            return run(function(){
                var original=app.documents.length ? app.activeDocument : null;
                var doc=selectDocument(id);
                try {
                    app.activeDocument=doc;
                    selectLayerId(layerId,false);
                    if(doc.activeLayer.id!==layerId || doc.activeLayer.name!==name) throw Error("原生成图层已重命名或删除。");
                    return "";
                } catch(error) {
                    if(original) app.activeDocument=original;
                    throw Error("找不到原生成图层，可从预览重新置入。");
                }
            });
        },
        capturePlacementOriginal:function(folder,id){return run(function(){captureOriginal(folder,id);return "";});},
        studioInput:function(folder,id){return run(function(){captureOriginal(folder,id,"reference.png",true);return "";});},
        placeElements:function(folder,id,rw,rh,parts,taskId,preset,provider,options){
            return run(function(){return placeElements(folder,id,rw,rh,parts,taskId,preset,provider,options);});
        },
        matchOptions:function(){
            return run(function(){
                if (!app.documents.length) throw Error("请先打开 Photoshop 文档。");
                var doc = app.activeDocument, target = doc.activeLayer, choices = [],below=false;
                if (target.typename !== "ArtLayer" || target.allLocked || target.isBackgroundLayer)
                    throw Error("请先选中可编辑的目标图层。");
                visitLayers(doc, "", function(layer, label){
                    if(layer.id===target.id){below=true;return;}
                    var item=layer.id + "," + encodeURIComponent(label);
                    if(below && layer.visible){ choices.unshift(item);below=false; }else choices.push(item);
                });
                if (!choices.length) throw Error("当前文档需要至少两个图层。");
                return [doc.id, target.id, encodeURIComponent(target.name)].concat(choices).join("|");
            });
        },
        previewMatch:function(id, targetId, referenceId, mode, token, settings){
            return run(function(){
                if (layerPreview && documentIfOpen(layerPreview.previewId)) throw Error("请先确认或取消已有预览。");
                if (mode !== "align" && mode !== "content" && mode !== "subject" && mode !== "color") throw Error("未知图层调整方式。");
                var original = selectDocument(id), target, reference;
                app.activeDocument = original;
                visitLayers(original, "", function(layer){
                    if (layer.id === targetId) target = layer;
                    if (layer.id === referenceId) reference = layer;
                });
                if (!target || !reference || targetId === referenceId) throw Error("图层已变化，请重新选择参考图层。");
                var targetPath = layerPath(original, target), referencePath = layerPath(original, reference);
                var shift=null,subjectStatus="";
                if(mode!=="color" && mode!=="subject")try{shift=alignmentOffset(original,target,reference,mode);}catch(_){throw Error("纹理不足或内容不匹配，已保留原位置。");}
                var historyName = original.activeHistoryState.name, historyLength = original.historyStates.length;
                var preview = original.duplicate("PS 桥接预览 - " + token, false);
                try {
                    app.activeDocument = preview;
                    var pTarget = layerAt(preview,targetPath), pReference = layerAt(preview,referencePath);
                    if (mode === "color" && (preview.mode !== DocumentMode.RGB || pTarget.kind !== LayerKind.NORMAL || pReference.kind !== LayerKind.NORMAL))
                        throw Error("校色需要 RGB 文档中的两个像素图层。");
                    app.activeDocument = preview;
                    preview.selection.deselect();
                    var result = pTarget.duplicate(pTarget, ElementPlacement.PLACEBEFORE);
                    result.name = pTarget.name + " · " + (mode === "color" ? "校色" : (mode === "subject" ? "人物主体对齐" : mode === "align" ? "中心对齐" : "内容对齐"));
                    result.visible = true;
                    preview.activeLayer = result;
                    var baseline = preview.activeHistoryState;
                    if (mode === "color") applyMatchColor(preview, pReference, settings);
                    else if(mode==="subject"){
                        subjectStatus=subjectTransform(result,settings,[0,0,preview.width.as("px"),preview.height.as("px")]);
                        // Only the temporary document gets an overlay. Keep the source layer untouched.
                        pTarget.visible=false;pReference.visible=true;
                        preview.activeLayer=result;
                        var opacity=result.opacity;
                        result.opacity=50;
                    }
                    else if (shift.dx || shift.dy) result.translate(px(shift.dx), px(shift.dy));
                    layerPreview = { id:id, previewId:preview.id, targetId:targetId, referenceId:referenceId,
                        targetPath:targetPath, referencePath:referencePath, mode:mode, historyName:historyName,
                        historyLength:historyLength, token:token, baseline:baseline, result:result, source:pReference, opacity:opacity, valid:true };
                } catch (error) {
                    preview.close(SaveOptions.DONOTSAVECHANGES);
                    app.activeDocument = original;
                    throw error;
                }
                if(subjectStatus)return subjectStatus+" · 50% 叠加预览";
                return shift?"错位 ΔX "+shift.dx+" px · ΔY "+shift.dy+" px":"Photoshop 匹配颜色 · 在临时文档实时预览";
            });
        },
        updateMatch:function(token, settings){
            return run(function(){
                var state = layerPreview;
                if (!state || state.token !== token || state.mode !== "color") throw Error("请重新开启校色预览。");
                var preview = selectDocument(state.previewId);
                app.activeDocument = preview;
                state.valid = false;
                // Restart each slider update from the untouched duplicate.
                preview.activeHistoryState = state.baseline;
                preview.activeLayer = state.result;
                applyMatchColor(preview, state.source, settings);
                state.valid = true;
                return "";
            });
        },
        finishMatch:function(token, apply){
            return run(function(){
                var state = layerPreview;
                if (!state || state.token !== token) throw Error("预览已失效，请重新操作。");
                var preview = documentIfOpen(state.previewId), original = documentIfOpen(state.id);
                if (apply) {
                    if (!preview || !original) throw Error("预览或原文档已关闭，请取消后重新预览。");
                    if (!state.valid) throw Error("当前预览未完成，请调整参数后重试。");
                    app.activeDocument = original;
                    var target = layerAt(original,state.targetPath), reference = layerAt(original,state.referencePath);
                    if (target.id !== state.targetId || reference.id !== state.referenceId ||
                        original.historyStates.length !== state.historyLength ||
                        original.activeHistoryState.name !== state.historyName)
                        throw Error("原文档在预览期间有修改，请取消后重新预览。");
                    var previousLayer = original.activeLayer, history = original.activeHistoryState;
                    try {
                        app.activeDocument = preview;
                        var output = state.result.duplicate(target, ElementPlacement.PLACEBEFORE);
                        app.activeDocument = original;
                        original.activeLayer = output;
                        if(state.mode==="subject")output.opacity=state.opacity;
                    }
                    catch (error) {
                        app.activeDocument = original;
                        original.activeHistoryState = history;
                        original.activeLayer = previousLayer;
                        app.activeDocument = preview;
                        throw error;
                    }
                }
                if (preview) preview.close(SaveOptions.DONOTSAVECHANGES);
                layerPreview = null;
                if (original) app.activeDocument = original;
                return "";
            });
        },
        exportLayers:function(folder,id){
            return run(function(){
                var original=selectDocument(id), records=[], skipped=[], count=0;
                function collect(parent,prefix){
                    for(var i=0;i<parent.layers.length;i++){
                        var layer=parent.layers[i],name=prefix+layer.name;
                        if(layer.typename==="LayerSet") collect(layer,name+" - ");
                        else records.push({name:name,indexes:layerPath(original,layer)});
                    }
                }
                collect(original,"");
                for(var i=0;i<records.length;i++){
                    var item=records[i],work=null;
                    try{
                        work=original.duplicate("PS 导出临时文档",false);
                        app.activeDocument=work;
                        isolateLayer(work,item.indexes);
                        if(work.mode!==DocumentMode.RGB) work.changeMode(ChangeMode.RGB);
                        if(work.bitsPerChannel!==BitsPerChannelType.EIGHT) work.bitsPerChannel=BitsPerChannelType.EIGHT;
                        var safe=item.name.replace(/[<>:"\/\\|?*\x00-\x1f]/g,"_").replace(/[. ]+$/g,"").slice(0,90);
                        png(work,folder,("000"+(i+1)).slice(-Math.max(3,String(i+1).length))+" - "+(safe||"图层")+".png");
                        count++;
                    }catch(error){skipped.push(item.name+": "+error.message);}
                    finally{if(work) work.close(SaveOptions.DONOTSAVECHANGES);app.activeDocument=original;}
                }
                return count+"|"+skipped.join("\n");
            });
        },
        openFolder:function(folder){
            return run(function(){if(!new Folder(folder).execute()) throw Error("无法打开成图文件夹。");return "";});
        },
        pickReferences:function(){
            try {
                var files=File.openDialog("选择参考图","图像:*.png;*.jpg;*.jpeg;*.bmp",true);
                if(!files) return "OK|";
                if(files instanceof File) files=[files];
                var names=[];
                for(var i=0;i<files.length;i++) names.push(encodeURIComponent(files[i].fsName));
                return "OK|"+names.join("|");
            } catch(error) { return "ERR|"+error.message; }
        },
        context:function(){
            return run(function(){
                if(!app.documents.length) return [app.version,"","","",$.global.PSGPTSession].join("|");
                var d=app.activeDocument;
                return [app.version,d.id,d.width.as("px"),d.height.as("px"),$.global.PSGPTSession].join("|");
            });
        },
        capture:function(folder,id,kind,outputName,region){return run(function(){return captureFiles(folder,id,kind,outputName,region);});},
        placeArchive:function(file,rw,rh,folder,id,w,h,kind,range,taskId,preset,provider,options){
            return run(function(){
                var current=id||(app.documents.length?app.activeDocument.id:0);
                if(kind==="edit"&&!id)throw Error("原局部重绘文档不可用，已保留成图。");
                return placeWithReceipt(folder,current,w,h,kind,range,rw,rh,file,taskId,preset,provider,options);
            });
        },
        place:function(folder,id,w,h,kind,range,rw,rh,taskId,preset,provider,options){
            return run(function(){return placeFile(folder,id,w,h,kind,range,rw,rh,null,taskId,preset,provider,options);});
        },
        placeRetained:function(folder,id,w,h,kind,range,rw,rh,taskId,preset,provider,options){
            return run(function(){
                return placeWithReceipt(folder,id,w,h,kind,range,rw,rh,null,taskId,preset,provider,options);
            });
        }
    };
}());
$.global.PSGPT = PSGPT;





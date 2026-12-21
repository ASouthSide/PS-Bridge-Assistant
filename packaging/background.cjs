// npm run background generates local CEP resources and WinForms' offline rendering.
const fs=require('node:fs'),path=require('node:path'),esbuild=require('esbuild');
const {chromium}=require('../vendor/playwright-core');
const opts={entryPoints:['packaging/background.jsx'],bundle:true,format:'iife',target:'chrome90',
    define:{'process.env.NODE_ENV':'"production"'},minify:true,legalComments:'inline',write:false};
(async()=>{
    const js=(await esbuild.build(opts)).outputFiles[0].text;
    const browser=await chromium.launch({executablePath:process.env.EDGE_PATH||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true,
        args:['--disable-background-networking','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    try{
        const files={};
        for(const design of ['atlas','native']){
            const page=await browser.newPage({viewport:{width:640,height:420}});
            const requests=[],errors=[];
            page.on('pageerror',e=>errors.push(e.message));
            page.on('console',m=>{if(m.type()==='error')console.warn(m.text().slice(0,240))});
            await page.route('**/*',r=>{requests.push(r.request().url());return r.abort()});
            await page.setContent('<html data-design="'+design+'" data-glass="true"><style>body{margin:0}#bridgeGradient{position:fixed;inset:0}'+fs.readFileSync('panel/tokens.css','utf8')+'</style><div id="bridgeGradient" data-bake></div></html>');
            await page.addScriptTag({content:js});
            await page.waitForTimeout(1600);
            if(errors.length||requests.length)throw Error(JSON.stringify({errors,requests}));
            const img=await page.evaluate(()=>{
                const c=document.querySelector('canvas');
                if(!c)throw Error('WebGL 2 required for shader build');
                const buf=document.createElement('canvas');buf.width=c.width;buf.height=c.height;
                const g=buf.getContext('2d');g.drawImage(c,0,0);
                const rgba=g.getImageData(0,0,c.width,c.height).data,values=new Set();
                for(let i=0;i<rgba.length;i+=2048)values.add(rgba[i]+rgba[i+1]+rgba[i+2]);
                if(values.size<8)throw Error('Flat background '+values.size);
                return buf.toDataURL('image/png').split(',')[1];
            });
            files['shader-'+design+'.png']=Buffer.from(img,'base64');
            await page.close();
        }
        for(const [name,data] of Object.entries(files))fs.writeFileSync(path.join('panel',name),data);
        fs.writeFileSync('panel/gradient.js',js);
        console.log('Rendered both ShaderGradient backgrounds offline');
    }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
import React, {useEffect} from 'react';
import {createRoot} from 'react-dom/client';
import {useFrame, useThree} from '@react-three/fiber';
import {ShaderGradient,ShaderGradientCanvas} from '@shadergradient/react';

const html=document.documentElement;
const host=document.getElementById('bridgeGradient');
const still=matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)');
const dark=matchMedia('(prefers-color-scheme: dark)');
const baking=host.hasAttribute('data-bake');
let root, failed=false;
function fallback(){
    failed=true;
    host.hidden=true;
    const old=root;root=null;
    if(old)setTimeout(()=>old.unmount(),0);
}
class Guard extends React.Component {
    state={error:false};
    static getDerivedStateFromError(){return {error:true}}
    componentDidCatch(){fallback()}
    render(){return this.state.error?null:this.props.children}
}
function Background({warm}){
    const setLoop=useThree(s=>s.setFrameloop);
    const invalidate=useThree(s=>s.invalidate);
    useEffect(()=>{
        if(baking)return;
        setLoop("demand");
        const timer=setInterval(invalidate,100);
        return ()=>clearInterval(timer);
    },[invalidate,setLoop]);
    useFrame(({scene})=>{
        if(scene.children.some(c=>c.isMesh || c.children?.length)){
            host.dataset.ready='yes';
        }
    });
    const tone=name=>getComputedStyle(html).getPropertyValue('--'+(warm?'native':'atlas')+'-'+name).trim();
    return <ShaderGradient type="plane" animate={baking?'off':'on'} control="props"
        color1={tone('bloom')} color2={tone('haze')} color3={tone('cool')}
        uTime={1} uSpeed={0.08} uFrequency={4} uDensity={1.4} uStrength={1.6}
        positionX={0} positionY={0} positionZ={0} rotationX={0} rotationY={0} rotationZ={0}
        cDistance={3.6} cAzimuthAngle={180} cPolarAngle={90} zoomOut={false}
        brightness={1.05} lightType="3d" grain="off" reflection={0} cameraZoom={1}
        enableTransition={false} toggleAxis={false} />;
}
function sync(){
    if(failed)return;
    if(!baking&&(html.dataset.glass!=='true'||document.hidden||still.matches||dark.matches)){
        if(root)root.unmount();
        root=null;host.hidden=true;return;
    }
    if(!window.WebGL2RenderingContext){fallback();return;}
    host.hidden=false;
    if(!root)root=createRoot(host);
    const warm=html.dataset.design==='native';
    root.render(<Guard><ShaderGradientCanvas lazyLoad={false} pixelDensity={baking?1:0.5} pointerEvents="none"
        preserveDrawingBuffer={baking} powerPreference="low-power">
        <Background key={String(warm)} warm={warm}/>
    </ShaderGradientCanvas></Guard>);
}
host.addEventListener('webglcontextlost',fallback,true);
new MutationObserver(sync).observe(html,{attributes:true,attributeFilter:['data-design','data-glass']});
document.addEventListener('visibilitychange',sync);
still.addEventListener('change',sync);dark.addEventListener('change',sync);
sync();

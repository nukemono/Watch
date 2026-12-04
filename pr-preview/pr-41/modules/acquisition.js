import {platform,permissionSnapshot,VERSION} from './platform.js';
import {createCamera} from './camera.js';
import {createGeolocation} from './geolocation.js';
import {createOrientation} from './orientation.js';
export {VERSION,GPS_OPTIONS,GPS_MAX_ACCURACY} from './platform.js';
export {positionToLegacy} from './geolocation.js';
const KEYS=['camera','gps','orientation','motion'];
export function createAcquisition({env=globalThis,video,onState=()=>{},onLog=()=>{},onData=()=>{},previewTimeout,dataTimeout}={}){
  if(!video)throw new TypeError('video element required');
  const states=Object.fromEntries(KEYS.map(k=>[k,{status:'idle'}]));
  const now=()=>env.performance?.now?.()??Date.now();const epoch=now();
  // Consumer callbacks cannot break sensor handling. Log callback errors without raw data.
  const log=(feature,event,detail={})=>{try{onLog({version:VERSION,elapsedMs:Math.round(now()-epoch),feature,event,...detail});}catch{}};
  const deliver=(kind,data)=>{try{onData(kind,data);}catch(e){log(kind,'consumer-error',{name:e?.name||'Error'});}};
  const ctx=k=>({now,log:(event,detail)=>log(k,event,detail),get:()=>({...states[k]}),
    set:(status,detail={})=>{states[k]={status,...detail};log(k,status,detail);try{onState(k,{...states[k]});}catch{}},
    update:detail=>{states[k]={...states[k],...detail};},deliver});
  const camera=createCamera(ctx('camera'),env,video,{previewTimeout});const gps=createGeolocation(ctx('gps'),env);const orientation=createOrientation(ctx('orientation'),env,'orientation',{dataTimeout});const motion=createOrientation(ctx('motion'),env,'motion',{dataTimeout});
  const controllers={camera,gps,orientation,motion};
  return {version:VERSION,platform:()=>platform(env),permissions:()=>permissionSnapshot(env),snapshot:()=>Object.fromEntries(KEYS.map(k=>[k,{...states[k]}])),
    startCamera:camera.start,startGps:gps.start,startOrientation:orientation.start,startMotion:motion.start,
    stop:key=>{if(!controllers[key])throw new TypeError('Unknown feature');controllers[key].stop();},stopAll:()=>KEYS.forEach(k=>controllers[k].stop())};
}

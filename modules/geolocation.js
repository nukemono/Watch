import {GPS_OPTIONS,GPS_MAX_ACCURACY,finite,errorInfo,namedError,requireSecure,activation} from './platform.js';
export function positionToLegacy(pos){const c=pos.coords;return {lat:c.latitude,lon:c.longitude,accuracy:c.accuracy,altitude:finite(c.altitude)?c.altitude:null,altitudeAccuracy:finite(c.altitudeAccuracy)?c.altitudeAccuracy:null,timestamp:pos.timestamp};}
export function createGeolocation(ctx,env){
  let generation=0,active=false,watchId=null;
  const clear=()=>{if(watchId!==null){try{env.navigator.geolocation.clearWatch(watchId);}catch{}watchId=null;} };
  function stop(){generation++;active=false;clear();ctx.set('stopped',{stage:'stop'});}
  function start(){
    if(active){ctx.log('duplicate-ignored',{stage:'start'});return false;}
    const id=++generation;active=true;const started=ctx.now();let received=false;
    ctx.set('requesting',{stage:'watchPosition',activation:activation(env)});
    try{requireSecure(env);if(!env.navigator?.geolocation?.watchPosition)throw namedError('NotSupportedError','位置情報API 非対応');
      const handle=env.navigator.geolocation.watchPosition(pos=>{
        if(id!==generation||!active)return;const location=positionToLegacy(pos);
        if(!finite(location.lat)||!finite(location.lon)||!finite(location.accuracy)||location.accuracy<0){ctx.set('error',{stage:'position',error:{name:'InvalidPosition',message:'無効な座標または精度'}});return;}
        const quality=location.accuracy<=GPS_MAX_ACCURACY;const state=quality?'ready':'quality-insufficient';
        const previous=ctx.get();if(!received||previous.status!==state)ctx.set(state,{stage:'position',accuracy:location.accuracy,elapsedMs:ctx.now()-started});else ctx.update({accuracy:location.accuracy});
        received=true;ctx.deliver('gps',location); // Coordinates only to in-process consumer, never to diagnostic logs.
      },err=>{
        if(id!==generation||!active)return;const code=err.code;const status=code===1?'permission-denied':code===2?'position-unavailable':code===3?'timeout':'error';
        if(code===1){active=false;generation++;clear();ctx.deliver('gps',null);}
        ctx.set(status,{stage:'watchPosition',error:errorInfo(err),elapsedMs:ctx.now()-started,hadPosition:received});
      },{...GPS_OPTIONS});
      if(id!==generation||!active){env.navigator.geolocation.clearWatch(handle);return false;}
      watchId=handle;return true;
    }catch(e){if(id===generation){active=false;clear();ctx.set('error',{stage:'watchPosition',error:errorInfo(e)});}return false;}
  }
  return {start,stop};
}

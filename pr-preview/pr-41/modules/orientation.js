import {finite,activation,errorInfo,namedError,requireSecure} from './platform.js';
export function createOrientation(ctx,env,kind,{dataTimeout=15000}={}){
  const direction=kind==='orientation';let generation=0,active=false,permissionPending=false,timer=null,received=false,count=0,absoluteCount=0,handler=null,absHandler=null;
  const cleanup=()=>{if(timer!==null)env.clearTimeout(timer);timer=null;if(handler)env.removeEventListener(direction?'deviceorientation':'devicemotion',handler,true);if(absHandler)env.removeEventListener('deviceorientationabsolute',absHandler,true);handler=absHandler=null;};
  function stop(){generation++;active=false;cleanup();ctx.set('stopped',{stage:'stop'});}
  async function start(){
    if(active||permissionPending){ctx.log('duplicate-ignored',{stage:'start'});return false;}
    const id=++generation;active=true;received=false;count=absoluteCount=0;const started=ctx.now();
    ctx.set('requesting',{stage:'requestPermission',activation:activation(env)});
    try{requireSecure(env);const api=direction?env.DeviceOrientationEvent:env.DeviceMotionEvent;
      if(!api)throw namedError('NotSupportedError',kind+' 非対応');
      if(typeof api.requestPermission==='function'){
        let result;permissionPending=true;try{result=await api.requestPermission();}finally{permissionPending=false;}if(id!==generation)return false;
        if(result!=='granted'){active=false;ctx.set('permission-denied',{stage:'requestPermission',permission:result});return false;}
        ctx.set('granted',{stage:'requestPermission',permission:result});
      }else ctx.set('waiting-data',{stage:'requestPermission',permission:'not-required-or-not-exposed'});
      handler=e=>{if(id!==generation||!active)return;count++;
        const valid=direction?[e.alpha,e.beta,e.gamma].every(finite):[e.acceleration,e.accelerationIncludingGravity,e.rotationRate].some(v=>v&&Object.values({x:v.x,y:v.y,z:v.z,alpha:v.alpha,beta:v.beta,gamma:v.gamma}).some(finite));
        if(valid&&!received){received=true;if(timer!==null)env.clearTimeout(timer);timer=null;ctx.set('ready',{stage:'event',elapsedMs:ctx.now()-started,count,absoluteCount});}
        else ctx.update({count,absoluteCount});
        ctx.deliver(kind,e);
      };
      if(direction){absHandler=e=>{if(id!==generation||!active)return;absoluteCount++;ctx.update({absoluteCount});ctx.deliver('absoluteOrientation',e);};env.addEventListener('deviceorientationabsolute',absHandler,true);}
      env.addEventListener(direction?'deviceorientation':'devicemotion',handler,true);
      ctx.set('waiting-data',{stage:'event',count,absoluteCount});
      timer=env.setTimeout(()=>{timer=null;if(id===generation&&!received)ctx.set('timeout',{stage:'event',count,absoluteCount,error:{name:'DataTimeout',message:'有効なセンサーイベントが未受信'}});},dataTimeout);
      return true;
    }catch(e){if(id===generation){active=false;cleanup();ctx.set(e?.name==='NotAllowedError'?'permission-denied':'error',{stage:'requestPermission',error:errorInfo(e)});}return false;}
  }
  return {start,stop};
}

export const VERSION = '0.1.0-diagnostic';
export const GPS_OPTIONS = Object.freeze({enableHighAccuracy:true, maximumAge:1000, timeout:15000});
export const GPS_MAX_ACCURACY = 50;
export const CAMERA_OPTIONS = Object.freeze({basic:{video:true,audio:false},rear:{video:{facingMode:{ideal:'environment'}},audio:false}});
export const finite = Number.isFinite;
export function platform(env=globalThis){
  const n=env.navigator||{}, ua=n.userAgent||'';
  const ios=/iPhone|iPad|iPod/i.test(ua)||(/Mac/i.test(n.platform||'')&&n.maxTouchPoints>1);
  return {os:ios?'iPhone/iPad':/Android/i.test(ua)?'Android':'other',userAgent:ua,secure:env.isSecureContext===true,
    camera:typeof n.mediaDevices?.getUserMedia==='function',gps:typeof n.geolocation?.watchPosition==='function',
    orientation:typeof env.DeviceOrientationEvent!=='undefined',motion:typeof env.DeviceMotionEvent!=='undefined',
    orientationPermission:typeof env.DeviceOrientationEvent?.requestPermission==='function',motionPermission:typeof env.DeviceMotionEvent?.requestPermission==='function'};
}
export function activation(env){return env.navigator?.userActivation?.isActive??null;}
export function errorInfo(err){return {name:String(err?.name||'Error'),message:String(err?.message||err||'Unknown error'),...(typeof err?.code==='number'?{code:err.code}:{})};}
export function namedError(name,message){return Object.assign(new Error(message),{name});}
export function requireSecure(env){if(env.isSecureContext!==true)throw namedError('SecurityError','HTTPS または localhost が必要です');}
export function cameraFailure(err){return err?.name==='NotAllowedError'?'permission-denied':err?.name==='SecurityError'?'security-error':'error';}
export async function permissionSnapshot(env){
  const result={};
  await Promise.all(['camera','geolocation','accelerometer','gyroscope','magnetometer'].map(async name=>{
    try{result[name]=typeof env.navigator?.permissions?.query==='function'?(await env.navigator.permissions.query({name})).state:'unsupported';}
    catch(e){result[name]='unsupported: '+(e?.name||'Error');}
  }));return result;
}

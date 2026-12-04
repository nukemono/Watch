import {CAMERA_OPTIONS,activation,errorInfo,namedError,requireSecure,cameraFailure} from './platform.js';
function release(stream){for(const t of stream?.getTracks?.()||[]){try{t.stop();}catch{}}}
function waitForFrame(video,env,signal,ms){
  return new Promise((resolve,reject)=>{
    let timer,interval,frameId,done=false;
    const cleanup=()=>{env.clearTimeout(timer);env.clearInterval(interval);signal.removeEventListener('abort',abort);if(frameId!=null)video.cancelVideoFrameCallback?.(frameId);};
    const finish=(err)=>{if(done)return;done=true;cleanup();err?reject(err):resolve();};
    const abort=()=>finish(namedError('AbortError','取得を停止しました'));
    if(signal.aborted){abort();return;}
    signal.addEventListener('abort',abort,{once:true});
    timer=env.setTimeout(()=>finish(namedError('FrameTimeout','映像フレームを時間内に確認できません')),ms);
    if(typeof video.requestVideoFrameCallback==='function')frameId=video.requestVideoFrameCallback(()=>finish());
    else interval=env.setInterval(()=>{if(video.readyState>=2&&video.videoWidth>0&&video.videoHeight>0&&!video.paused)finish();},50);
  });
}
function bounded(promise,env,signal,ms){return new Promise((resolve,reject)=>{
  let done=false,timer;const finish=(err,value)=>{if(done)return;done=true;env.clearTimeout(timer);signal.removeEventListener('abort',abort);err?reject(err):resolve(value);};
  const abort=()=>finish(namedError('AbortError','取得を停止しました'));
  if(signal.aborted){abort();return;}signal.addEventListener('abort',abort,{once:true});
  timer=env.setTimeout(()=>finish(namedError('PlaybackTimeout','映像再生が時間内に完了しません')),ms);
  Promise.resolve(promise).then(v=>finish(null,v),e=>finish(e));
});}
export function createCamera(ctx,env,video,{previewTimeout=8000}={}){
  let generation=0, busy=false, pendingRequest=false, stream=null, aborter=null, mode=null, track=null, removeTrackEvents=()=>{};
  function dispose(){aborter?.abort();aborter=null;removeTrackEvents();removeTrackEvents=()=>{};release(stream);stream=null;track=null;try{video.pause();video.srcObject=null;}catch{} }
  function stop(){generation++;busy=false;dispose();ctx.set('stopped',{stage:'stop',measurementReady:false});}
  async function start(kind='rear'){
    if(!Object.hasOwn(CAMERA_OPTIONS,kind))throw new TypeError('Unknown camera mode');
    if(busy||pendingRequest||stream){ctx.log('duplicate-ignored',{stage:'start'});return false;}
    const id=++generation;busy=true;mode=kind;aborter=new AbortController();const signal=aborter.signal;
    let stage='getUserMedia';const started=ctx.now();
    ctx.set('requesting',{stage,mode,activation:activation(env),measurementReady:false});
    try{
      requireSecure(env);if(!env.navigator?.mediaDevices?.getUserMedia)throw namedError('NotSupportedError','getUserMedia 非対応');
      // No await before API invocation: keep the caller's user gesture when available.
      let acquired;pendingRequest=true;
      try{acquired=await env.navigator.mediaDevices.getUserMedia(CAMERA_OPTIONS[kind]);}finally{pendingRequest=false;}
      if(id!==generation){release(acquired);return false;}
      stream=acquired;track=stream.getVideoTracks()[0];if(!track||track.readyState==='ended')throw namedError('NotReadableError','有効な映像トラックがありません');
      const facing=track.getSettings?.().facingMode||'unknown';
      const ended=()=>{if(id!==generation)return;generation++;busy=false;dispose();ctx.set('stopped',{stage:'track-ended',measurementReady:false});};
      const muted=()=>{if(id!==generation)return;ctx.set('waiting-data',{stage:'track-muted',mode,facing,measurementReady:false});};
      const unmuted=()=>{if(id!==generation||busy)return;ctx.set('waiting-data',{stage:'track-unmuted',mode,facing,measurementReady:false});void confirmPlayback(id,facing);};
      const paused=()=>{if(id!==generation||busy)return;ctx.set('waiting-data',{stage:'video-paused',mode,facing,measurementReady:false});};
      const playing=()=>{if(id!==generation||busy||track?.muted||ctx.get().status==='ready')return;void confirmPlayback(id,facing);};
      video.addEventListener?.('pause',paused);video.addEventListener?.('playing',playing);
      track.addEventListener?.('ended',ended);track.addEventListener?.('mute',muted);track.addEventListener?.('unmute',unmuted);
      removeTrackEvents=()=>{track?.removeEventListener?.('ended',ended);track?.removeEventListener?.('mute',muted);track?.removeEventListener?.('unmute',unmuted);video.removeEventListener?.('pause',paused);video.removeEventListener?.('playing',playing);};
      ctx.set('acquired',{stage:'stream',mode,facing,elapsedMs:ctx.now()-started,measurementReady:false});
      stage='video-setup';video.controls=false;video.removeAttribute?.('controls');video.autoplay=true;video.muted=true;video.defaultMuted=true;video.playsInline=true;video.setAttribute?.('playsinline','');video.setAttribute?.('webkit-playsinline','');if('disablePictureInPicture' in video)video.disablePictureInPicture=true;video.srcObject=stream;
      stage='video.play';await bounded(video.play(),env,signal,previewTimeout);
      if(id!==generation)return false;
      stage='video-frame';await waitForFrame(video,env,signal,previewTimeout);
      if(id!==generation)return false;
      if(track.muted){ctx.set('waiting-data',{stage:'track-muted',mode,facing,measurementReady:false});return false;}
      ctx.set('ready',{stage:'video-frame',mode,facing,width:video.videoWidth,height:video.videoHeight,elapsedMs:ctx.now()-started,measurementReady:facing==='environment'});ctx.deliver('camera',stream);return true;
    }catch(e){if(id!==generation)return false;dispose();ctx.set(stage==='getUserMedia'?cameraFailure(e):'error',{stage,error:errorInfo(e),mode,elapsedMs:ctx.now()-started,measurementReady:false});return false;}
    finally{if(id===generation)busy=false;}
  }
  async function confirmPlayback(id,facing){
    try{await waitForFrame(video,env,aborter.signal,previewTimeout);if(id!==generation||track?.muted||video.paused)return;ctx.set('ready',{stage:'video-frame',mode,facing,width:video.videoWidth,height:video.videoHeight,measurementReady:facing==='environment'});}
    catch(e){if(id===generation){ctx.set('error',{stage:'video-frame',mode,error:errorInfo(e),measurementReady:false});dispose();}}
  }
  return {start,stop};
}

import {createAcquisition} from './acquisition.js';
const keys=['orientation','motion','camera','gps'];
const names={orientation:'方向センサー',motion:'動作センサー',camera:'カメラ',gps:'位置情報'};
const methods={orientation:'startOrientation',motion:'startMotion',camera:'startCamera',gps:'startGps'};
const states={idle:'待機',requesting:'許可・API応答待ち',granted:'許可済み',acquired:'映像接続中','waiting-data':'データ待ち',ready:'取得成功','quality-insufficient':'取得済み・精度不足','permission-denied':'権限拒否','security-error':'セキュリティエラー','position-unavailable':'位置情報取得不能',timeout:'タイムアウト',error:'取得失敗',stopped:'停止'};
export function featureReady(key,s){return s.status==='ready'&&(key!=='camera'||s.measurementReady===true);}
export function canRequest(key,s){return !featureReady(key,s)&&!['requesting','granted','acquired'].includes(s.status)&&!(s.status==='waiting-data'&&key!=='camera')&&s.status!=='quality-insufficient';}
export function allReady(snapshot){return keys.every(k=>featureReady(k,snapshot[k]));}
function message(k,s){
  const parts=[states[s.status]||s.status];
  if(k==='camera'&&s.status==='ready'&&!s.measurementReady)parts.push('背面を確認できません（'+(s.facing||'unknown')+'）');
  if(k==='gps'&&Number.isFinite(s.accuracy))parts.push(s.accuracy.toFixed(1)+'m');
  if(s.stage)parts.push(s.stage);
  if(s.error)parts.push([s.error.name,s.error.code===undefined?'':'code='+s.error.code,s.error.message].filter(Boolean).join(' / '));
  return parts.join(' ｜ ');
}
export function installRecovery(bridge,doc=document,env=globalThis,factory=createAcquisition){
  if(!bridge)throw Error('取得ブリッジが見つかりません');
  const $=id=>doc.getElementById(id);
  const start=$('startBtn'),card=start.closest('.card');
  if(!card)throw Error('開始画面が見つかりません');
  const style=doc.createElement('style');
  style.textContent='.user-permission-card.recovery-card{flex-direction:column!important;gap:10px!important;overflow-y:auto!important;justify-content:safe center!important;padding:16px!important}.recovery-panel{width:100%;max-width:420px;color:#fff;text-align:left;flex-shrink:0}.recovery-panel h3{margin:0 0 8px;font-size:1.1rem}.recovery-panel .recovery-row{display:grid;grid-template-columns:1fr auto;align-items:center;gap:8px;padding:7px 0;border-bottom:1px solid #555}.recovery-panel .recovery-row button{margin:0!important;width:auto!important;min-height:44px;font-size:14px;padding:8px 10px}.recovery-panel small{display:block;font-size:12px;overflow-wrap:anywhere;color:#ddd}.recovery-panel p{font-size:13px;color:#ddd;line-height:1.4;margin:8px 0}.recovery-panel a{color:#b5dbff}.recovery-protected .user-permission-card{display:none!important}';
  doc.head.append(style);card.classList.add('recovery-card');
  const panel=doc.createElement('section');panel.className='recovery-panel';panel.setAttribute('aria-label','個別取得・復旧');
  const title=doc.createElement('h3');title.textContent='センサー取得・復旧検証版';panel.append(title);
  const intro=doc.createElement('p');intro.textContent='未取得の機能を1つずつ許可します。正常な機能は再起動しません。';panel.append(intro);
  const rows={};
  for(const k of keys){
    const row=doc.createElement('div');row.className='recovery-row';
    const info=doc.createElement('div'),label=doc.createElement('strong'),detail=doc.createElement('small'),button=doc.createElement('button');
    label.textContent=names[k];detail.setAttribute('role','status');button.type='button';button.textContent='取得';
    info.append(label,detail);const stop=doc.createElement('button');stop.type='button';stop.textContent='停止';stop.className='hidden';row.append(info,button,stop);panel.append(row);rows[k]={detail,button,stop};
  }
  const guide=doc.createElement('p');guide.textContent='拒否の場合は対象サイト・端末の権限を確認して、その機能だけ再取得してください。設定の自動解除はできません。';panel.append(guide);
  const saved=doc.createElement('button');saved.type='button';saved.textContent='保存データを開く';saved.onclick=()=>$('userSavedBtn')?.click();panel.append(saved);
  const diagnostic=doc.createElement('a');diagnostic.href='./permission-diagnostic.html';diagnostic.textContent='独立診断ページ（移動すると取得停止）';
  const link=doc.createElement('p');link.append(diagnostic);panel.append(link);start.before(panel);
  let acq=null,disposed=false,last={},timer=null,visibleReady=false;
  function sync(){
    if(disposed||!acq)return;
    const snapshot=acq.snapshot(),ready=allReady(snapshot);
    bridge.setReady(ready);bridge.setFeatureSnapshot(snapshot);
    const protectedUI=bridge.protected();
    for(const k of keys){
      const s=snapshot[k],row=rows[k],msg=message(k,s),enabled=canRequest(k,s);
      if(row.detail.textContent!==msg)row.detail.textContent=msg;
      row.button.disabled=!enabled||protectedUI||!bridge.allowFeature(k);row.stop.classList.toggle('hidden',!bridge.diagnosticsEnabled());row.stop.disabled=protectedUI||['idle','stopped'].includes(s.status);
      row.button.textContent=featureReady(k,s)?'取得済み':s.status==='idle'?'取得':'再取得';
    }
    const next=keys.find(k=>bridge.allowFeature(k)&&canRequest(k,snapshot[k]));
    doc.body.classList.toggle('recovery-protected',protectedUI);
    if(ready){start.disabled=true;start.textContent='取得中';}
    else {start.disabled=!next||protectedUI;start.textContent=next?names[next]+'を取得':'取得結果を待っています';}
    if(ready!==visibleReady){visibleReady=ready;bridge.render();}
  }
  function status(k,s){
    const prior=last[k];last[k]=s.status;
    const ready=featureReady(k,s),label=message(k,s);
    if(k==='camera'){
      bridge.status('cameraStatus',ready?'カメラ: OK':'カメラ: '+label,ready?'ok':canRequest(k,s)?'bad':'warn');
      const fallback=$('fallback');if(fallback){fallback.textContent='カメラ: '+label;fallback.classList.toggle('hidden',s.status==='ready');}
    }else if(k==='gps'){
      bridge.status('gpsStatus',s.status==='ready'||s.status==='quality-insufficient'?'GPS: '+s.accuracy.toFixed(0)+'m':'GPS: '+label,s.status==='ready'&&s.accuracy<=30?'ok':s.status==='quality-insufficient'||s.status==='ready'?'warn':canRequest(k,s)?'bad':'warn');
    }else if(!ready)bridge.status('sensorStatus','センサー: '+label,canRequest(k,s)?'bad':'warn');
    if(!ready&&(prior==='ready'||s.status==='permission-denied'||s.status==='error'||s.status==='stopped'||s.status==='timeout'||s.status==='position-unavailable'||s.status==='security-error')){
      bridge.setReady(false);bridge.invalidate(k,names[k]+'の取得中断: '+label);
    }
    sync();
  }
  acq=factory({env,video:bridge.video,onState:status,onData:(k,data)=>bridge.accept(k,data)});
  function request(k){
    if(disposed||bridge.protected()||!bridge.allowFeature(k))return false;
    const s=acq.snapshot()[k];if(!canRequest(k,s))return false;
    if(s.status!=='idle'&&s.status!=='stopped')acq.stop(k);
    bridge.invalidate(k,names[k]+'の再取得');
    const result=k==='camera'?acq.startCamera('rear'):acq[methods[k]]();
    sync();return result;
  }
  bridge.requestSensor=k=>['orientation','motion'].includes(k)&&bridge.sensorModeEnabled?.()===true?request(k):false;
  for(const k of keys){rows[k].button.onclick=()=>void request(k);rows[k].stop.onclick=()=>{if(!disposed&&!bridge.protected()&&bridge.diagnosticsEnabled()){acq.stop(k);sync();}};}
  start.onclick=()=>{const next=keys.find(k=>bridge.allowFeature(k)&&canRequest(k,acq.snapshot()[k]));if(next)void request(next);};
  const onHide=()=>{acq.stopAll();sync();};
  const onShow=()=>sync();
  env.addEventListener('pagehide',onHide);env.addEventListener('pageshow',onShow);
  timer=env.setInterval(sync,300);
  sync();bridge.render();
  return {snapshot:acq.snapshot,request,dispose(){if(disposed)return;acq.stopAll();disposed=true;env.clearInterval(timer);env.removeEventListener('pagehide',onHide);env.removeEventListener('pageshow',onShow);bridge.setReady(false);}};
}
function boot(){
  try{installRecovery(window.__solarwatchRecoveryBridge);}
  catch(e){console.error(e);const start=document.getElementById('startBtn');if(start){start.disabled=true;start.textContent='取得モジュールの初期化失敗';}}
}
if(typeof document!=='undefined'){if(document.readyState==='loading'||!document.querySelector('.user-permission-card'))document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();}

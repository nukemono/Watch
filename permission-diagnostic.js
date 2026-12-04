import {createAcquisition,VERSION} from './modules/acquisition.js';
const $=id=>document.getElementById(id);
const keys=['camera','gps','orientation','motion'];
const labels={idle:'待機',requesting:'許可・API応答待ち',granted:'許可済み',acquired:'ストリーム取得済み', 'waiting-data':'データ待ち',ready:'取得成功','quality-insufficient':'取得済み・精度不足','permission-denied':'権限拒否','security-error':'セキュリティエラー','position-unavailable':'位置情報取得不能',timeout:'タイムアウト',error:'取得失敗',stopped:'停止'};
const logs=[];let dropped=0,scenarioGeneration=0,scenarioBusy=false,renderPending=false;
function log(entry){logs.push({at:new Date().toISOString(),...entry});if(logs.length>500){logs.shift();dropped++;}scheduleRender();}
function scheduleRender(){if(renderPending)return;renderPending=true;requestAnimationFrame(()=>{renderPending=false;render();});}
const acq=createAcquisition({video:$('preview'),onState:scheduleRender,onLog:log});
function serialize(){return JSON.stringify({version:VERSION,platform:acq.platform(),dropped,states:acq.snapshot(),events:logs},null,2);}
function render(){const states=acq.snapshot();for(const k of keys){const s=states[k],el=$(k+'-status');el.textContent=labels[s.status]||s.status;el.dataset.state=s.status;const details=[];if(s.stage)details.push('段階: '+s.stage);if(s.mode)details.push('条件: '+s.mode);if(s.facing)details.push('カメラ方向: '+s.facing);if(s.width)details.push(`${s.width} × ${s.height}`);if(s.measurementReady!==undefined&&s.status==='ready')details.push(s.measurementReady?'背面確認済み（API値）':'背面未確認・測定採用不可');if(Number.isFinite(s.accuracy))details.push('精度: '+s.accuracy.toFixed(1)+' m');if(s.count!==undefined)details.push('イベント: '+s.count);if(k==='orientation'&&s.absoluteCount!==undefined)details.push('絶対方位イベント: '+s.absoluteCount);if(s.error)details.push([s.error.name,s.error.code===undefined?'':'code='+s.error.code,s.error.message].filter(Boolean).join(' / '));$(k+'-detail').textContent=details.join(' ｜ ');} $('log').textContent=logs.map(x=>`${x.at.slice(11,23)} ${x.feature||'diagnostic'} ${x.event} ${JSON.stringify(Object.fromEntries(Object.entries(x).filter(([k])=>!['at','version','feature','event'].includes(k))))}`).join('\n');}
function scenarioLog(event,detail={}){log({feature:'scenario',event,...detail});}
function setScenarioBusy(value){scenarioBusy=value;for(const id of ['legacy-v4','legacy-user','camera-first','camera-basic','camera-rear','camera-stop','gps-start','gps-stop','orientation-start','orientation-stop','motion-start','motion-stop'])$(id).disabled=value;}
function stopAll(){scenarioGeneration++;setScenarioBusy(false);acq.stopAll();$('scenario').textContent='停止しました';scenarioLog('stop');}
async function scenario(kind){if(scenarioBusy)return;const gen=++scenarioGeneration;acq.stopAll();setScenarioBusy(true);$('scenario').textContent='試験中: '+kind;scenarioLog('start',{kind});const current=()=>gen===scenarioGeneration;
  try{
    if(kind==='camera-first'){await acq.startCamera('rear');if(!current())return;}
    // These awaits intentionally reproduce the original serial order for comparison.
    // No attempt is made to silently re-request a permission after rejection.
    const direction=await acq.startOrientation();if(!current())return;
    if(!direction){scenarioLog('halt',{kind,stage:'orientation'});return;}
    const motion=await acq.startMotion();if(!current())return;
    if(!motion){scenarioLog('halt',{kind,stage:'motion'});return;}
    if(kind!=='camera-first'){const camera=await acq.startCamera('rear');if(!current())return;if(kind==='legacy-user'&&!camera){scenarioLog('halt',{kind,stage:'camera'});return;}}
    acq.startGps();scenarioLog('sequence-finished',{kind});
  }catch(e){if(current())scenarioLog('exception',{kind,name:e?.name,message:e?.message});}
  finally{if(current()){setScenarioBusy(false);$('scenario').textContent='順序試験終了。各取得状態を確認してください。';}}
}
for(const mode of ['basic','rear'])$('camera-'+mode).onclick=()=>{if(scenarioBusy||['requesting','acquired'].includes(acq.snapshot().camera.status))return;acq.stop('camera');void acq.startCamera(mode);};
for(const [key,method] of [['gps','startGps'],['orientation','startOrientation'],['motion','startMotion']]){$(key+'-start').onclick=()=>{if(!scenarioBusy)void acq[method]();};$(key+'-stop').onclick=()=>acq.stop(key);}
$('camera-stop').onclick=()=>acq.stop('camera');$('stop-all').onclick=stopAll;
$('legacy-v4').onclick=()=>void scenario('legacy-v4');$('legacy-user').onclick=()=>void scenario('legacy-user');$('camera-first').onclick=()=>void scenario('camera-first');
$('permissions').onclick=async()=>{const result=await acq.permissions();$('permission-result').hidden=false;$('permission-result').textContent=JSON.stringify(result,null,2);log({feature:'permissions',event:'snapshot',result});};
$('copy').onclick=async()=>{const content=serialize();try{await navigator.clipboard.writeText(content);$('copy-status').textContent='コピーしました。共有前に内容を確認してください。';$('manual-copy').hidden=true;}catch{$('manual-copy').hidden=false;$('manual-copy').value=content;$('manual-copy').focus();$('manual-copy').select();$('copy-status').textContent='自動コピーできません。選択したログを手動コピーしてください。';}};
$('clear-log').onclick=()=>{logs.length=0;dropped=0;$('manual-copy').value='';$('manual-copy').hidden=true;$('copy-status').textContent='診断ログのみ消去しました。';render();};
$('reload').onclick=()=>{if(confirm('ログをコピー済みですか？ ページを再読み込みします。')){stopAll();location.reload();}};
window.addEventListener('pagehide',stopAll);
$('version').textContent=VERSION;$('platform').textContent=JSON.stringify(acq.platform());$('boot').textContent=window.isSecureContext?'準備完了':'HTTPSで開いてください';log({feature:'diagnostic',event:'boot'});render();

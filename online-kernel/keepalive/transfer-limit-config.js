const KEY='nnk_transferLimitMB';
const plain=value=>!!value&&typeof value==='object'&&!Array.isArray(value)&&[Object.prototype,null].includes(Object.getPrototypeOf(value));
export function validTransferLimit(value){return Number.isSafeInteger(value)&&value>=1&&value<=1024;}
export async function saveTransferLimit({profile,value,indexedDB,storage,isCurrent,timeoutMs}={}){
 if(!validTransferLimit(value))throw Error('补传容量须为 1 至 1024 MiB 的整数');
 return await saveConfigValue({profile,value,indexedDB,storage,isCurrent,timeoutMs,key:KEY});
}
// Fixed local configuration fields only; callers cannot select arbitrary game keys.
export async function saveConfigValue({profile,key,value,indexedDB,storage,isCurrent=()=>true,timeoutMs=10000}={}){
 if(![KEY,'nnk_mqttUrl','nnk_autoTransfer'].includes(key))throw Error('不允许修改的游戏配置字段');
 if(key===KEY&&!validTransferLimit(value))throw Error('补传容量须为 1 至 1024 MiB 的整数');
 if(key==='nnk_autoTransfer'&&typeof value!=='boolean')throw Error('自动补传开关必须为布尔值');
 if(key==='nnk_mqttUrl'&&typeof value!=='string')throw Error('信令服务器地址必须是字符串');
 const label=key===KEY?'补传容量':key==='nnk_autoTransfer'?'自动补传开关':'信令服务器地址';
 return saveEntries({profile,indexedDB,storage,isCurrent,timeoutMs,label,entries:[[key,value]],value});
}

// 昵称、头像与联机模式的副本必须一起提交。空字段保留游戏原值，未变的工坊值不覆盖游戏里的手动修改。
export async function savePlayerIdentity({profile,name,avatar,hasCharacter,indexedDB,storage,isCurrent,timeoutMs}={}){
 if(typeof name!=='string'||name.length>12||typeof avatar!=='string'||avatar.length>24||/[\x00-\x1f\x7f]/.test(name+avatar))throw Error('联机昵称或头像武将 ID 无效');
 const old=profile?.identity||{},config=profile?.config||{};
 const identity={name:old.name??old.connectNickname??config.onlineName??'',avatar:old.avatar??old.connectAvatar??config.onlineAvatar??''};
 if(avatar&&avatar!==identity.avatar&&!hasCharacter?.(avatar))throw Error('头像武将「'+avatar+'」未在本机加载，请更换头像或启用对应扩展后重启游戏。');
 const entries=[['nnk_onlineName',name],['nnk_onlineAvatar',avatar]];
 function field(value,previous,current,key,stamp){
  if(!value||value===previous&&value!==current)return current;
  entries.push([key,value],[key+'_mode_config_connect',value],[stamp,value]);
  return value;
 }
 identity.name=field(name,config.onlineName,identity.name,'connect_nickname','nnk_identityStamped');
 identity.avatar=field(avatar,config.onlineAvatar,identity.avatar,'connect_avatar','nnk_avatarStamped');
 const persistence=await saveEntries({profile,indexedDB,storage,isCurrent,timeoutMs,label:'人物标识',entries});
 return {persistence,entries,identity};
}

async function saveEntries({profile,indexedDB,storage,isCurrent=()=>true,timeoutMs=10000,label,entries,value}){
 const config=profile?.configStorage;
 if(!plain(config)||typeof config.prefix!=='string'||!config.prefix.length||config.prefix.length>160||/[\x00-\x1f\x7f]/.test(config.prefix)||typeof config.useDB!=='boolean')throw Error('缺少当前游戏的配置存储信息');
 if(typeof isCurrent!=='function'||!Number.isSafeInteger(timeoutMs)||timeoutMs<=0||timeoutMs>60000)throw Error(label+'保存参数无效');
 const current=()=>{if(!isCurrent())throw Error('原'+label+'设置操作已失效');};
 current();
 if(!config.useDB){
  const local=storage===undefined?globalThis.localStorage:storage;
  if(typeof local?.getItem!=='function'||typeof local?.setItem!=='function')throw Error('当前环境无法访问游戏配置');
  const storageKey=config.prefix+'config';let live;
  try{live=JSON.parse(local.getItem(storageKey));}catch{throw Error('原游戏配置无法读取');}
  if(!plain(live))throw Error('原游戏配置格式无效');
  current();for(const [key,item] of entries)live[key]=item;
  local.setItem(storageKey,JSON.stringify(live));
  let actual;try{actual=JSON.parse(local.getItem(storageKey));}catch{}
  if(!plain(actual)||entries.some(([key,item])=>actual[key]!==item))throw Error(label+'保存读回不一致');
  current();
  return {saved:true,value,storage:'localstorage'};
 }
 const factory=indexedDB===undefined?globalThis.indexedDB:indexedDB;
 return new Promise((resolve,reject)=>{
  let ended=false,database=null,transaction=null;
  const timer=setTimeout(()=>{try{transaction?.abort();}catch{}finish(Error(label+'配置保存超时'));},timeoutMs);
  function finish(error){if(ended)return;ended=true;clearTimeout(timer);try{database?.close();}catch{}if(error)reject(error);else resolve({saved:true,value,storage:'indexeddb'});}
  function readBack(){
   if(ended)return;
   try{current();transaction=database.transaction(['config'],'readonly');
    const store=transaction.objectStore('config'),actual=new Map();
    for(const [key] of entries){
     const read=store.get(key);
     read.onsuccess=()=>{actual.set(key,read.result);};
    }
    transaction.onerror=()=>{};transaction.onabort=()=>finish(Error(label+'读回失败'));
    transaction.oncomplete=()=>{try{current();if(entries.some(([key,item])=>actual.get(key)!==item))throw Error(label+'保存读回不一致');finish();}catch(error){finish(error);}};
   }catch(error){finish(error);}
  }
  try{
   if(typeof factory?.open!=='function')throw Error('当前环境无法访问游戏配置数据库');
   const request=factory.open(config.prefix+'data');
   request.onupgradeneeded=()=>{try{request.transaction?.abort();}catch{}finish(Error('未找到当前游戏的配置数据库'));};
   request.onblocked=()=>finish(Error('游戏配置数据库被占用'));request.onerror=()=>finish(Error('无法打开游戏配置数据库'));
   request.onsuccess=()=>{
    database=request.result;if(ended){try{database.close();}catch{}return;}
    try{current();if(!database.objectStoreNames.contains('config'))throw Error('游戏配置数据库缺少 config 存储区');
     transaction=database.transaction(['config'],'readwrite');const store=transaction.objectStore('config');
     if(store.keyPath!==null||store.autoIncrement)throw Error('游戏配置存储格式与当前版本不一致');
     current();
     for(const [key,item] of entries){
      const write=store.put(item,key);
      if(write)write.onsuccess=()=>{try{current();}catch(error){try{transaction.abort();}catch{}finish(error);}};
     }
     transaction.onerror=()=>{};transaction.onabort=()=>finish(Error(label+'未保存'));transaction.oncomplete=readBack;
    }catch(error){try{transaction?.abort();}catch{}finish(error);}
   };
  }catch(error){finish(error);}
 });
}

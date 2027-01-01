const KEYS=["memories","wishlist","letters","events","moods","done","gameSessions"];
function stable(value){if(Array.isArray(value))return "["+value.map(stable).join(",")+"]";if(value&&typeof value==="object")return "{"+Object.keys(value).sort().map(k=>JSON.stringify(k)+":"+stable(value[k])).join(",")+"}";return JSON.stringify(value)}
function identity(value){return value&&typeof value==="object"&&value.id!=null?"id:"+value.id:"value:"+stable(value)}
function mergeArray(base=[],local=[],remote=[]){
 const same=(a,b)=>stable(a)===stable(b);
 if(same(local,base))return remote.slice();
 if(same(remote,base)||same(local,remote))return local.slice();
 const b=new Map(base.map(x=>[identity(x),x])),l=new Map(local.map(x=>[identity(x),x])),r=new Map(remote.map(x=>[identity(x),x]));
 const removedByLocal=new Set([...b.keys()].filter(k=>!l.has(k)));
 const removedByRemote=new Set([...b.keys()].filter(k=>!r.has(k)));
 const out=[],seen=new Set();
 for(const [k,v] of r){if((b.has(k)&&removedByLocal.has(k))||(b.has(k)&&removedByRemote.has(k)))continue;out.push(v);seen.add(k)}
 for(const [k,v] of l){if(seen.has(k)||b.has(k))continue;out.push(v);seen.add(k)}
 return out;
}
export function miMergeStates(base={},local={},remote={}){
 const merged={...remote};
 for(const key of KEYS){
  const b=Array.isArray(base[key])?base[key]:[];
  const l=Array.isArray(local[key])?local[key]:[];
  const r=Array.isArray(remote[key])?remote[key]:[];
  merged[key]=mergeArray(b,l,r);
 }
 return merged;
}

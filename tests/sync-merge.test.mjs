import test from "node:test";
import assert from "node:assert/strict";
import {miMergeStates} from "../mi-sync-merge.js";

const empty={memories:[],wishlist:[],letters:[],events:[],moods:[],done:[],gameSessions:[]};
test("keeps additions made independently by both partners",()=>{
 const a=miMergeStates(empty,{...empty,memories:[{id:"a",title:"A"}]},{...empty,wishlist:["Trip"]});
 assert.deepEqual(a.memories,[{id:"a",title:"A"}]);
 assert.deepEqual(a.wishlist,["Trip"]);
});
test("keeps both partners' additions to the same list",()=>{
 const base={...empty,memories:[{id:"base",title:"Base"}]};
 const merged=miMergeStates(base,{...base,memories:[...base.memories,{id:"one",title:"One"}]},{...base,memories:[...base.memories,{id:"two",title:"Two"}]});
 assert.deepEqual(merged.memories.map(x=>x.id),["base","two","one"]);
});
test("preserves a deletion while retaining the other partner's new item",()=>{
 const base={...empty,wishlist:["old"]};
 const merged=miMergeStates(base,{...base,wishlist:[]},{...base,wishlist:["old","new"]});
 assert.deepEqual(merged.wishlist,["new"]);
});
test("does not overwrite remote changes when local state is unchanged",()=>{
 const base={...empty,letters:["before"]},remote={...base,letters:["before","remote"]};
 assert.deepEqual(miMergeStates(base,base,remote).letters,["before","remote"]);
});

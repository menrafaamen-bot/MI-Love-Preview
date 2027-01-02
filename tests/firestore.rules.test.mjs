import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { initializeTestEnvironment, assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc, updateDoc, serverTimestamp, Timestamp, runTransaction } from "firebase/firestore";
import { miMergeStates } from "../mi-sync-merge.js";
import fs from "node:fs";

const owner="owner-user", partner="partner-user", outsider="outsider-user", code="ABC123DEF456";
const state={memories:[],wishlist:[],letters:[],events:[],moods:[],done:[],gameSessions:[]};
let env;
before(async()=>{
 env=await initializeTestEnvironment({projectId:"demo-mi-couples",firestore:{rules:fs.readFileSync("firestore.rules","utf8")}});
 await env.withSecurityRulesDisabled(async c=>{
  const db=c.firestore();
  for(const uid of [owner,partner,outsider]) await setDoc(doc(db,"users",uid),{email:uid+"@example.test",createdAt:Timestamp.now()});
  await setDoc(doc(db,"invites",code),{ownerUid:owner,ownerEmail:"owner-user@example.test",initialState:state,status:"open",createdAt:Timestamp.now(),expiresAt:Timestamp.fromMillis(Date.now()+3600000)});
  await setDoc(doc(db,"couples",code),{inviteCode:code,ownerUid:owner,partnerUid:partner,members:[owner,partner],createdAt:Timestamp.now()});
  await setDoc(doc(db,"couples",code,"shared","state"),{state,updatedBy:owner,updatedAt:Timestamp.now()});
 });
});
after(async()=>{if(env)await env.cleanup()});
test("invite owner can refresh only pending initial state",async()=>{
 const db=env.authenticatedContext(owner,{email:"owner-user@example.test"}).firestore();
 await assertSucceeds(updateDoc(doc(db,"invites",code),{initialState:{...state,memories:[{title:"new"}]}}));
});
test("non-owner cannot refresh invite state",async()=>{
 const db=env.authenticatedContext(partner,{email:"partner-user@example.test"}).firestore();
 await assertFails(updateDoc(doc(db,"invites",code),{initialState:state}));
});
test("owner cannot change invite status through refresh permission",async()=>{
 const db=env.authenticatedContext(owner,{email:"owner-user@example.test"}).firestore();
 await assertFails(updateDoc(doc(db,"invites",code),{status:"claimed",initialState:state}));
});
test("couple member can update shared state",async()=>{
 const db=env.authenticatedContext(partner,{email:"partner-user@example.test"}).firestore();
 await assertSucceeds(setDoc(doc(db,"couples",code,"shared","state"),{state:{...state,wishlist:[{title:"Together"}]},updatedBy:partner,updatedAt:serverTimestamp()}));
});
test("outsider cannot read or write shared state",async()=>{
 const db=env.authenticatedContext(outsider,{email:"outsider-user@example.test"}).firestore();
 await assertFails(getDoc(doc(db,"couples",code,"shared","state")));
 await assertFails(setDoc(doc(db,"couples",code,"shared","state"),{state,updatedBy:outsider,updatedAt:serverTimestamp()}));
});
test("shared state accepts live quiz start and answer events in gameSessions",async()=>{
 const db=env.authenticatedContext(owner,{email:"owner-user@example.test"}).firestore();
 const gameSessions=[
  {id:"start-1",kind:"mi-live-start",sessionId:"room-1",questions:["Q1","Q2"]},
  {id:"answer-1",kind:"mi-live-answer",sessionId:"room-1",questionIndex:0,uid:owner,answer:"My answer"}
 ];
 await assertSucceeds(setDoc(doc(db,"couples",code,"shared","state"),{state:{...state,gameSessions},updatedBy:owner,updatedAt:serverTimestamp()}));
});
test("shared state rejects unexpected keys",async()=>{
 const db=env.authenticatedContext(owner,{email:"owner-user@example.test"}).firestore();
 await assertFails(setDoc(doc(db,"couples",code,"shared","state"),{state:{...state,admin:true},updatedBy:owner,updatedAt:serverTimestamp()}));
});

test("partner can redeem invite and atomically create couple plus initial shared state",async()=>{
 const pairCode="PAIR1234ABCD";
 await env.withSecurityRulesDisabled(async c=>{
  await setDoc(doc(c.firestore(),"invites",pairCode),{ownerUid:owner,ownerEmail:"owner-user@example.test",initialState:state,status:"open",createdAt:Timestamp.now(),expiresAt:Timestamp.fromMillis(Date.now()+3600000)});
 });
 const db=env.authenticatedContext(partner,{email:"partner-user@example.test"}).firestore();
 await assertSucceeds(runTransaction(db,async tx=>{
  const inviteRef=doc(db,"invites",pairCode),inviteSnap=await tx.get(inviteRef),v=inviteSnap.data();
  tx.update(inviteRef,{partnerUid:partner,partnerEmail:"partner-user@example.test",status:"claimed",claimedAt:serverTimestamp()});
  tx.set(doc(db,"couples",pairCode),{inviteCode:pairCode,ownerUid:v.ownerUid,partnerUid:partner,members:[v.ownerUid,partner],createdAt:serverTimestamp()});
  tx.set(doc(db,"users",owner),{coupleId:pairCode},{merge:true});
  tx.set(doc(db,"users",partner),{coupleId:pairCode},{merge:true});
  tx.set(doc(db,"couples",pairCode,"shared","state"),{state:v.initialState,updatedBy:partner,updatedAt:serverTimestamp()});
 }));
 const result=await getDoc(doc(db,"couples",pairCode));
 assert.deepEqual(result.data().members,[owner,partner]);
});
test("same account cannot redeem its own invite",async()=>{
 const db=env.authenticatedContext(owner,{email:"owner-user@example.test"}).firestore();
 await assertFails(updateDoc(doc(db,"invites",code),{partnerUid:owner,partnerEmail:"owner-user@example.test",status:"claimed",claimedAt:serverTimestamp()}));
});
test("expired invite cannot be redeemed",async()=>{
 const expired="EXPIRED12345";
 await env.withSecurityRulesDisabled(async c=>setDoc(doc(c.firestore(),"invites",expired),{ownerUid:owner,ownerEmail:"owner-user@example.test",initialState:state,status:"open",createdAt:Timestamp.now(),expiresAt:Timestamp.fromMillis(Date.now()-1000)}));
 const db=env.authenticatedContext(outsider,{email:"outsider-user@example.test"}).firestore();
 await assertFails(updateDoc(doc(db,"invites",expired),{partnerUid:outsider,partnerEmail:"outsider-user@example.test",status:"claimed",claimedAt:serverTimestamp()}));
});
test("already-paired account cannot create another invite",async()=>{
 const paired="already-paired-user";
 await env.withSecurityRulesDisabled(async c=>setDoc(doc(c.firestore(),"users",paired),{email:"already-paired-user@example.test",createdAt:Timestamp.now(),coupleId:"OLDPAIR12345"}));
 const db=env.authenticatedContext(paired,{email:"already-paired-user@example.test"}).firestore();
 await assertFails(setDoc(doc(db,"invites","NEWPAIR12345"),{ownerUid:paired,ownerEmail:"already-paired-user@example.test",initialState:state,status:"open",createdAt:serverTimestamp(),expiresAt:Timestamp.fromMillis(Date.now()+3600000)}));
});
test("already-paired account cannot redeem another open invite",async()=>{
 const paired="already-paired-partner";
 await env.withSecurityRulesDisabled(async c=>setDoc(doc(c.firestore(),"users",paired),{email:"already-paired-partner@example.test",createdAt:Timestamp.now(),coupleId:"OLDPAIR12345"}));
 const db=env.authenticatedContext(paired,{email:"already-paired-partner@example.test"}).firestore();
 await assertFails(updateDoc(doc(db,"invites",code),{partnerUid:paired,partnerEmail:"already-paired-partner@example.test",status:"claimed",claimedAt:serverTimestamp()}));
});
test("invite from an already-paired owner cannot be redeemed",async()=>{
 const pairedOwner="already-paired-invite-owner",freshPartner="fresh-invite-partner",blockedCode="BLOCKED123456";
 await env.withSecurityRulesDisabled(async c=>{
  const db=c.firestore();
  await setDoc(doc(db,"users",pairedOwner),{email:"already-paired-invite-owner@example.test",createdAt:Timestamp.now(),coupleId:"OLDPAIR12345"});
  await setDoc(doc(db,"users",freshPartner),{email:"fresh-invite-partner@example.test",createdAt:Timestamp.now()});
  await setDoc(doc(db,"invites",blockedCode),{ownerUid:pairedOwner,ownerEmail:"already-paired-invite-owner@example.test",initialState:state,status:"open",createdAt:Timestamp.now(),expiresAt:Timestamp.fromMillis(Date.now()+3600000)});
 });
 const db=env.authenticatedContext(freshPartner,{email:"fresh-invite-partner@example.test"}).firestore();
 await assertFails(updateDoc(doc(db,"invites",blockedCode),{partnerUid:freshPartner,partnerEmail:"fresh-invite-partner@example.test",status:"claimed",claimedAt:serverTimestamp()}));
});
test("claimed invite cannot be redeemed a second time",async()=>{
 const db=env.authenticatedContext(outsider,{email:"outsider-user@example.test"}).firestore();
 await assertFails(updateDoc(doc(db,"invites",code),{partnerUid:outsider,partnerEmail:"outsider-user@example.test",status:"claimed",claimedAt:serverTimestamp()}));
});
test("two authenticated partners can concurrently add data without losing either update",async()=>{
 const ownerDb=env.authenticatedContext(owner,{email:"owner-user@example.test"}).firestore();
 const partnerDb=env.authenticatedContext(partner,{email:"partner-user@example.test"}).firestore();
 const refFor=db=>doc(db,"couples",code,"shared","state");
 const ownerLocal={...state,memories:[{id:"owner-memory",title:"Owner"}]};
 const partnerLocal={...state,wishlist:["Partner trip"]};
 const write=(db,uid,local)=>runTransaction(db,async tx=>{
  const ref=refFor(db),snap=await tx.get(ref),latest=snap.data().state;
  const merged=miMergeStates(state,local,latest);
  tx.set(ref,{state:merged,updatedBy:uid,updatedAt:serverTimestamp()});
 });
 await Promise.all([write(ownerDb,owner,ownerLocal),write(partnerDb,partner,partnerLocal)]);
 const finalSnap=await getDoc(refFor(ownerDb));
 assert.deepEqual(finalSnap.data().state.memories,[{id:"owner-memory",title:"Owner"}]);
 assert.ok(finalSnap.data().state.wishlist.includes("Partner trip"));
});

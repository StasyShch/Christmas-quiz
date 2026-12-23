import { initializeApp } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-app.js";
import { getAuth, signInAnonymously, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";
import { getDatabase, ref, set, get, onValue, remove } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-database.js";
const config={
 apiKey:"AIzaSyAlKjoXOtkGHYA85n6-1z2fYMojL5nrVnE",
 authDomain:"christmas-quiz2.firebaseapp.com",
 projectId:"christmas-quiz2",
 databaseURL:"https://christmas-quiz2-default-rtdb.europe-west1.firebasedatabase.app",
 storageBucket:"christmas-quiz2.firebasestorage.app",
 messagingSenderId:"265868957571",
 appId:"1:265868957571:web:221fd263369f09177908b6"
};
const app=initializeApp(config), auth=getAuth(app), db=getDatabase(app);
const uid=await new Promise((resolve,reject)=>{
 const unsub=onAuthStateChanged(auth,async user=>{unsub();try{resolve((user|| (await signInAnonymously(auth)).user).uid)}catch(e){reject(e)}},reject);
});
export {uid};
export const put=(path,value)=>set(ref(db,path),value);
export const read=async path=>(await get(ref(db,path))).val();
export const watch=(path,cb,err)=>onValue(ref(db,path),snap=>cb(snap.val()),err);
export const del=path=>remove(ref(db,path));

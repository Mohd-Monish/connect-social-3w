import test, {before,after} from 'node:test';
import assert from 'node:assert/strict';
import {MongoMemoryServer} from 'mongodb-memory-server';
import {MongoClient,ObjectId} from 'mongodb';
import {createApp,initializeCollections} from '../src/app.js';
let mongo,client,db,server,base,userA,userB,postId;
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/pV0AAAAASUVORK5CYII=';
before(async()=>{
  mongo=process.env.TEST_MONGODB_URI?null:await MongoMemoryServer.create({instance:{args:['--nounixsocket']}});
  client=await new MongoClient(process.env.TEST_MONGODB_URI||mongo.getUri()).connect();
  db=client.db('connect_test_'+Date.now());await initializeCollections(db);
  const app=createApp({db,secret:'integration-test-secret-32-characters-1234',disableRateLimit:true});
  server=app.listen(0,'127.0.0.1');await new Promise(r=>server.on('listening',r));
  base='http://127.0.0.1:'+server.address().port+'/api';
});
after(async()=>{if(server)await new Promise(resolve=>server.close(resolve));if(db)await db.dropDatabase();if(client)await client.close();if(mongo)await mongo.stop();});
async function req(path,method='GET',data,token){
  const res=await fetch(base+path,{method,headers:{...(data?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{})},...(data?{body:JSON.stringify(data)}:{})});
  return {status:res.status,data:await res.json()};
}
test('signup, duplicate checks, password hashed, login',async()=>{
  assert.equal((await req('/health')).data.status,'ok');
  let a=await req('/auth/signup','POST',{username:'Anaya',email:'anaya@example.test',password:'strong-test-password'});
  assert.equal(a.status,201);userA=a.data;assert.equal(userA.user.username,'Anaya');
  assert.equal(userA.user.email,undefined);let raw=await db.collection('users').findOne({email:'anaya@example.test'});assert.notEqual(raw.passwordHash,'strong-test-password');assert.equal(raw.password,undefined);
  let b=await req('/auth/signup','POST',{username:'Ravi',email:'ravi@example.test',password:'strong-other-password'});
  assert.equal(b.status,201);userB=b.data;
  assert.equal((await req('/auth/signup','POST',{username:'Anaya',email:'another@example.test',password:'strong-test-password'})).status,409);
  assert.equal((await req('/auth/login','POST',{email:'anaya@example.test',password:'wrong'})).status,401);
  assert.equal((await req('/auth/login','POST',{email:'anaya@example.test',password:'strong-test-password'})).status,200);
  assert.equal((await req('/auth/me','GET',undefined,userA.token)).data.user.username,'Anaya');
});
test('public feed and valid text, image-only and combined posts',async()=>{
  assert.equal((await req('/posts','POST',{text:'hello'})).status,401);
  assert.equal((await req('/posts','POST',{text:' ',image:null},userA.token)).status,400);
  assert.equal((await req('/posts','POST',{text:'bad',image:'data:image/svg+xml;base64,AAAA'},userA.token)).status,400);
  const t=await req('/posts','POST',{text:'Hello community',image:null},userA.token);assert.equal(t.status,201);postId=t.data.post.id;
  assert.equal((await req('/posts','POST',{text:'',image:png},userB.token)).status,201);
  assert.equal((await req('/posts','POST',{text:'An image and text',image:png},userB.token)).status,201);
  let feed=await req('/posts?limit=2');assert.equal(feed.data.posts.length,2);assert.ok(feed.data.nextCursor);assert.ok(feed.data.posts.every(p=>!p.author.email));
  let page2=await req('/posts?limit=2&cursor='+feed.data.nextCursor);assert.equal(page2.data.posts.length,1);assert.equal(page2.data.posts[0].id,postId);assert.equal(page2.data.nextCursor,null);
});
test('idempotent likes, comment names and counts survive persistence',async()=>{
  let url='/posts/'+postId;
  let l=await req(url+'/like','PUT',{liked:true},userB.token);assert.equal(l.status,200);assert.equal(l.data.post.likesCount,1);assert.deepEqual(l.data.post.likedBy,['Ravi']);assert.equal(l.data.post.liked,true);
  let repeat=await req(url+'/like','PUT',{liked:true},userB.token);assert.equal(repeat.data.post.likesCount,1);
  let unrelated=await req('/posts','GET',undefined,userA.token);assert.equal(unrelated.data.posts.find(p=>p.id===postId).liked,false);
  let c=await req(url+'/comments','POST',{text:'Nice post!'},userB.token);assert.equal(c.status,201);assert.equal(c.data.post.commentsCount,1);assert.equal(c.data.post.comments[0].username,'Ravi');
  assert.equal((await req(url+'/comments','POST',{text:' '},userA.token)).status,400);
  assert.equal((await req(url+'/like','PUT',{liked:false},userB.token)).data.post.likesCount,0);
  assert.equal((await req('/posts','GET')).data.posts.find(p=>p.id===postId).commentsCount,1);
  const raw=await db.collection('posts').findOne({_id:new ObjectId(postId)});assert.equal(raw.comments[0].username,'Ravi');
});
test('only two collections, invalid token and missing posts handled',async()=>{
  assert.deepEqual((await db.listCollections().toArray()).map(x=>x.name).sort(),['posts','users']);
  assert.equal((await req('/posts','GET',undefined,'bad-token')).status,401);
  assert.equal((await req('/posts/'+new ObjectId()+'/like','PUT',{liked:true},userA.token)).status,404);
});

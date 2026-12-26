import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import { ObjectId } from 'mongodb';
import { clean, hashPassword, verifyPassword, validEmail, validateImage } from './security.js';

function fail(status, message) { throw Object.assign(new Error(message), { status }); }
const publicUser = u => ({ id: String(u._id), username: u.username });
function id(value) { if (typeof value !== 'string' || !/^[0-9a-f]{24}$/i.test(value)) fail(400,'Invalid post ID.'); return new ObjectId(value); }
function postView(p, viewer) {
  return { id: String(p._id), author: { id: String(p.author.id), username: p.author.username },
    text: p.text || '', image: p.image || null, createdAt: p.createdAt,
    likesCount: p.likes.length, liked: viewer ? p.likes.some(l => String(l.id) === String(viewer.id)) : false,
    likedBy: p.likes.map(l => l.username),
    commentsCount: p.comments.length,
    comments: p.comments.map(c => ({ id: String(c.id), username:c.username, text:c.text, createdAt:c.createdAt }))
  };
}
export async function initializeCollections(db) {
  await db.collection('users').createIndex({ email: 1 }, { unique: true });
  await db.collection('users').createIndex({ usernameKey: 1 }, { unique: true });
  await db.collection('posts').createIndex({ createdAt: -1, _id: -1 });
}
export function createApp({ db, secret, origins = [], disableRateLimit = false }) {
  if (!secret || secret.length < 32) throw new Error('JWT_SECRET must contain at least 32 characters');
  const app = express();
  if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(helmet({ crossOriginResourcePolicy: { policy:'cross-origin' } }));
  app.use(cors({ origin: (origin, cb) => cb(null, !origin || origins.includes(origin)), methods:['GET','POST','PUT','OPTIONS'], allowedHeaders:['Content-Type','Authorization'] }));
  app.use(express.json({ limit:'2.2mb' }));
  app.use((req,_res,next)=>{ if(!req.body) req.body={}; next(); });
  if (!disableRateLimit) app.use('/api',rateLimit({windowMs:60_000,limit:180,standardHeaders:'draft-7',legacyHeaders:false,message:{error:'Too many requests. Please wait a moment.'}}));
  const users=db.collection('users'), posts=db.collection('posts');
  function auth(req,res,next) {
    const header=req.headers.authorization;
    if (!header?.startsWith('Bearer ')) return next();
    try { const token=jwt.verify(header.slice(7),secret,{algorithms:['HS256'],issuer:'connect-social'}); req.viewer={id:token.sub,username:token.username}; }
    catch { return res.status(401).json({error:'Your session expired. Sign in again.'}); }
    next();
  }
  function required(req,res,next) { if(!req.viewer) return res.status(401).json({error:'Please sign in first.'}); next(); }
  const sign=u=>jwt.sign({username:u.username},secret,{algorithm:'HS256',subject:String(u._id),issuer:'connect-social',expiresIn:'24h'});
  const authLimiter=disableRateLimit?(_q,_s,n)=>n():rateLimit({windowMs:15*60_000,limit:25,standardHeaders:'draft-7',legacyHeaders:false,message:{error:'Too many sign-in attempts. Try later.'}});
  app.get('/api/health',(_req,res)=>res.json({status:'ok'}));
  app.post('/api/auth/signup',authLimiter,async(req,res)=>{
    const username=clean(req.body.username,32), email=clean(req.body.email,254).toLowerCase(), password=req.body.password;
    if(username.length<2 || !/^[\p{L}\p{N}_. -]+$/u.test(username)) fail(400,'Use a username with 2–32 letters, numbers, spaces or ._- .');
    if(!validEmail(email)) fail(400,'Enter a valid email address.');
    if(typeof password!=='string'||password.length<8||password.length>128) fail(400,'Password must contain 8–128 characters.');
    const u={_id:new ObjectId(),username,usernameKey:username.toLowerCase(),email,passwordHash:await hashPassword(password),createdAt:new Date()};
    try { await users.insertOne(u); } catch(e) { if(e.code===11000) fail(409,'This email or username is already registered.'); throw e; }
    res.status(201).json({user:publicUser(u),token:sign(u)});
  });
  app.post('/api/auth/login',authLimiter,async(req,res)=>{
    const email=clean(req.body.email,254).toLowerCase(),password=req.body.password;
    if(typeof password!=='string'||password.length>128) fail(400,'Enter your email and password.');
    const u=await users.findOne({email});
    if(!u||!await verifyPassword(password,u.passwordHash)) fail(401,'Email or password is incorrect.');
    res.json({user:publicUser(u),token:sign(u)});
  });
  app.use('/api',auth);
  app.get('/api/auth/me',required,async(req,res)=>{
    const u=await users.findOne({_id:id(req.viewer.id)});
    if(!u) fail(401,'Account not found. Sign in again.');
    res.json({user:publicUser(u)});
  });
  app.get('/api/posts',async(req,res)=>{
    const limit=Math.min(12,Math.max(1,Number.parseInt(req.query.limit,10)||6));
    let query={};
    if(req.query.cursor){
      let cursor;try {cursor=JSON.parse(Buffer.from(String(req.query.cursor),'base64url').toString());}catch{fail(400,'Invalid feed cursor.');}
      const date=new Date(cursor.date);
      if(!Number.isFinite(date.getTime())) fail(400,'Invalid feed cursor.');
      const oid=id(cursor.id);
      query={$or:[{createdAt:{$lt:date}},{createdAt:date,_id:{$lt:oid}}]};
    }
    const found=await posts.find(query).sort({createdAt:-1,_id:-1}).limit(limit+1).toArray();
    const page=found.slice(0,limit), last=page.at(-1);
    const nextCursor=found.length>limit&&last?Buffer.from(JSON.stringify({date:last.createdAt,id:String(last._id)})).toString('base64url'):null;
    res.json({posts:page.map(p=>postView(p,req.viewer)),nextCursor});
  });
  app.post('/api/posts',required,async(req,res)=>{
    const text=clean(req.body.text,2000),image=validateImage(req.body.image);
    if(!text&&!image) fail(400,'Write something or choose an image.');
    const p={_id:new ObjectId(),author:{id:id(req.viewer.id),username:req.viewer.username},text,image,likes:[],comments:[],createdAt:new Date()};
    await posts.insertOne(p);res.status(201).json({post:postView(p,req.viewer)});
  });
  // Set desired state rather than toggle; retrying a request is safe.
  app.put('/api/posts/:id/like',required,async(req,res)=>{
    if(typeof req.body.liked!=='boolean') fail(400,'Provide the desired like state.');
    const oid=id(req.params.id),like={id:id(req.viewer.id),username:req.viewer.username};
    const update=req.body.liked?{$addToSet:{likes:like}}:{$pull:{likes:{id:like.id}}};
    const result=await posts.findOneAndUpdate({_id:oid},update,{returnDocument:'after'});
    if(!result) fail(404,'Post not found.');
    res.json({post:postView(result,req.viewer)});
  });
  app.post('/api/posts/:id/comments',required,async(req,res)=>{
    const text=clean(req.body.text,500);if(!text) fail(400,'Write a comment first.');
    const comment={id:new ObjectId(),userId:id(req.viewer.id),username:req.viewer.username,text,createdAt:new Date()};
    const result=await posts.findOneAndUpdate({_id:id(req.params.id)},{$push:{comments:comment}},{returnDocument:'after'});
    if(!result) fail(404,'Post not found.');res.status(201).json({post:postView(result,req.viewer)});
  });
  app.use((_req,res)=>res.status(404).json({error:'Route not found.'}));
  app.use((err,_req,res,_next)=>{
    const status=err.status || (err.type==='entity.too.large'?413:500);
    if(status>=500) console.error(err.message);
    res.status(status).json({error:status>=500?'Something went wrong. Please try again.':err.message});
  });
  return app;
}

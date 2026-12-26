import {MongoMemoryServer} from 'mongodb-memory-server';
import {MongoClient} from 'mongodb';
import {createApp,initializeCollections} from '../src/app.js';
const m=await MongoMemoryServer.create({instance:{args:['--nounixsocket']}});
const c=await new MongoClient(m.getUri()).connect();const db=c.db('connect_preview');await initializeCollections(db);
const app=createApp({db,secret:'local-development-secret-only-not-production-123',origins:['http://localhost:5173','http://127.0.0.1:5173'],disableRateLimit:true});
const s=app.listen(8080,'127.0.0.1',()=>console.log('Preview API is ready'));
async function stop(){s.close();await c.close();await m.stop();process.exit();}
process.on('SIGTERM',stop);process.on('SIGINT',stop);

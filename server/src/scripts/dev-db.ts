// Local MongoDB for trying VFI Pulse without Atlas (development only).
//   npm run dev:db   → mongodb://127.0.0.1:27018/vfi_pulse  (data kept in server/.data/mongo)
import { mkdirSync } from 'node:fs';
import { MongoMemoryServer } from 'mongodb-memory-server';

const dbPath = new URL('../../.data/mongo', import.meta.url).pathname;
mkdirSync(dbPath, { recursive: true });
const server = await MongoMemoryServer.create({ instance: { port: 27018, dbPath, storageEngine: 'wiredTiger' } });
console.log(`\n✔ Local MongoDB running at ${server.getUri()}vfi_pulse`);
console.log('  Put this in .env as MONGODB_URI, then run: npm run seed && npm run dev\n  Ctrl+C to stop.\n');
const stop = async () => {
  await server.stop({ doCleanup: false });
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
setInterval(() => undefined, 1 << 30);

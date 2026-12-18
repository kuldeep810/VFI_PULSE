import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.NODE_ENV = 'test';
process.env.MONGODB_URI ||= 'mongodb://placeholder/test';
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret';
process.env.STORAGE_DRIVER = 'local';
process.env.LOCAL_UPLOAD_DIR = mkdtempSync(join(tmpdir(), 'vfi-uploads-'));
process.env.DISABLE_JOBS = 'true';
process.env.TZ = 'Asia/Kolkata';
process.env.MAIL_DRIVER = 'off'; // never send real email from tests

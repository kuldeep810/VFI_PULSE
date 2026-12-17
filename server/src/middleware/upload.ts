import multer from 'multer';
import { ALLOWED_FILE_EXTENSIONS, MAX_FILE_BYTES, MAX_FILES_PER_UPLOAD } from '@vfi/shared';
import { badRequest } from '../lib/http';

/** Multipart uploads held in memory (≤25 MB each) then written to S3 / disk by the storage service. */
export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_BYTES, files: MAX_FILES_PER_UPLOAD },
  fileFilter: (_req, file, cb) => {
    const ext = file.originalname.split('.').pop()?.toLowerCase() ?? '';
    if (!ALLOWED_FILE_EXTENSIONS.includes(ext)) {
      return cb(badRequest(`"${file.originalname}" is not an allowed file type`));
    }
    cb(null, true);
  },
});

/** Multipart forms send structured fields as a JSON string in `data`. */
export function jsonField(body: any): unknown {
  if (typeof body?.data === 'string') {
    try {
      return JSON.parse(body.data);
    } catch {
      throw badRequest('Invalid form data');
    }
  }
  return body;
}

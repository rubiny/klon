const fs = require('fs');
const path = require('path');
const multer = require('multer');

const PUBLIC_DIR = path.join(__dirname, '..', '..', 'public');
const MAX_PHOTOS = 3;
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

class PhotoUploadError extends Error {
  constructor(message) {
    super(message);
    this.name = 'PhotoUploadError';
  }
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function photoErrorPage(message) {
  return `<!DOCTYPE html><html lang="da"><head><meta charset="utf-8"><title>Billeder afvist</title></head><body style="font-family:system-ui,sans-serif;max-width:36rem;margin:3rem auto;padding:0 1rem;"><h1>Billeder afvist</h1><p>${escapeHtml(message)}</p><p><a href="/haandvaerkere/tilmeld">Tilbage til formularen</a></p></body></html>`;
}

function sniffImageExt(buf) {
  if (!buf || buf.length < 6) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'png';
  }
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    return 'webp';
  }
  const gif = buf.toString('ascii', 0, 6);
  if (gif === 'GIF87a' || gif === 'GIF89a') return 'gif';
  return null;
}

function validatePhotoBuffers(files) {
  const list = files || [];
  if (list.length > MAX_PHOTOS) {
    throw new PhotoUploadError('Højst 3 billeder. Det fjerde og yderligere filer afvises.');
  }
  for (const file of list) {
    const buf = file && file.buffer;
    if (!buf || !buf.length) {
      throw new PhotoUploadError('En af filerne er tom.');
    }
    if (buf.length > MAX_PHOTO_BYTES) {
      throw new PhotoUploadError('Hvert billede må højst være 5 MB.');
    }
    if (!sniffImageExt(buf)) {
      throw new PhotoUploadError('Kun billedfiler (JPG, PNG, WEBP eller GIF). Andre filer afvises.');
    }
  }
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    files: MAX_PHOTOS,
    fileSize: MAX_PHOTO_BYTES,
    fields: 40,
    fieldSize: 200_000,
  },
  fileFilter(req, file, cb) {
    if (!/^image\/(jpeg|png|webp|gif)$/i.test(file.mimetype || '')) {
      return cb(new PhotoUploadError('Kun billedfiler (JPG, PNG, WEBP eller GIF). Andre filer afvises.'));
    }
    return cb(null, true);
  },
});

function acceptListingPhotos(req, res, next) {
  upload.array('photos', MAX_PHOTOS)(req, res, (err) => {
    if (err) {
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
          return res.status(400).send(photoErrorPage('Højst 3 billeder. Det fjerde og yderligere filer afvises.'));
        }
        if (err.code === 'LIMIT_FILE_SIZE') {
          return res.status(400).send(photoErrorPage('Hvert billede må højst være 5 MB.'));
        }
      }
      const message = err instanceof PhotoUploadError ? err.message : 'Billederne kunne ikke læses.';
      return res.status(400).send(photoErrorPage(message));
    }
    try {
      validatePhotoBuffers(req.files || []);
    } catch (checkErr) {
      const message = checkErr instanceof PhotoUploadError ? checkErr.message : 'Billederne kunne ikke læses.';
      return res.status(400).send(photoErrorPage(message));
    }
    return next();
  });
}

function saveListingPhotos(orderId, files) {
  const list = Array.isArray(files) ? files : [];
  validatePhotoBuffers(list);
  if (!list.length) return [];

  const safeId = String(orderId || '').replace(/[^A-Za-z0-9-]/g, '');
  if (!safeId) throw new PhotoUploadError('Ugyldigt ansøgnings-id.');

  const prepared = list.map((file) => ({
    buf: file.buffer,
    ext: sniffImageExt(file.buffer),
  }));
  const dir = path.join(PUBLIC_DIR, 'uploads', 'listings', safeId);
  fs.mkdirSync(dir, { recursive: true });
  return prepared.map((file, index) => {
    const name = `${index + 1}.${file.ext}`;
    fs.writeFileSync(path.join(dir, name), file.buf);
    return `/uploads/listings/${safeId}/${name}`;
  });
}

module.exports = {
  MAX_PHOTOS,
  MAX_PHOTO_BYTES,
  PhotoUploadError,
  acceptListingPhotos,
  saveListingPhotos,
  sniffImageExt,
};

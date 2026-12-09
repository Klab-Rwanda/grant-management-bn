import multer from "multer";
import type { RequestHandler } from "express";

const allowedMimeTypes = [
  "application/pdf",
  "image/png",
  "image/jpeg",
];

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024,
    files: 1,
  },
  fileFilter(_req, file, callback) {
    if (!allowedMimeTypes.includes(file.mimetype)) {
      callback(new Error("Only PDF, PNG, or JPEG files are allowed"));
      return;
    }

    callback(null, true);
  },
});

export const receiveEvidenceFile: RequestHandler = (req, res, next) => {
  upload.single("file")(req, res, (error) => {
    if (!error) {
      next();
      return;
    }

    if (error instanceof multer.MulterError) {
      const status = error.code === "LIMIT_FILE_SIZE" ? 413 : 400;
      res.status(status).json({ error: error.message });
      return;
    }

    res.status(400).json({
      error:
        error instanceof Error ? error.message : "Invalid uploaded file",
    });
  });
};
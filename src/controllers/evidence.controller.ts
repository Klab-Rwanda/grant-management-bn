import type { NextFunction, Request, RequestHandler, Response } from "express";
import { Types } from "mongoose";
import {
  EvidenceStorageServiceError,
  getStartupEvidenceFile,
  listStartupEvidence as listStartupEvidenceService,
  MAX_EVIDENCE_FILE_SIZE_BYTES,
  uploadStartupEvidence as uploadStartupEvidenceService,
} from "../services/evidenceStorage.service";

const evidenceCategories = [
  "receipt",
  "invoice",
  "bank_statement",
  "deliverable",
  "agreement",
  "other",
] as const;

type EvidenceCategory = (typeof evidenceCategories)[number];

function isEvidenceCategory(value: string): value is EvidenceCategory {
  return evidenceCategories.some((category) => category === value);
}

function getParam(req: Request, name: string): string | null {
  const value = req.params[name];
  return typeof value === "string" ? value : null;
}

function pagination(req: Request): { page: number; limit: number } | null {
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? 20);
  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 100
  ) return null;
  return { page, limit };
}

function safeFilename(value: string): string {
  return value
    .replace(/[\\/\r\n"]/g, "_")
    .replace(/[\u0000-\u001f\u007f]/g, "_")
    .trim()
    .slice(0, 180);
}

function handleError(error: unknown, res: Response, next: NextFunction): void {
  if (error instanceof EvidenceStorageServiceError) {
    res.status(error.statusCode).json({ error: error.message });
    return;
  }
  next(error);
}

export const uploadStartupEvidence: RequestHandler = async (req, res, next) => {
  const startupId = req.startupAccess!.startupId;
  const filenameHeader = req.get("x-file-name");
  const categoryHeader = req.get("x-evidence-category") ?? "other";
  const grantAwardId = req.get("x-grant-award-id");
  const mimeType = req.get("content-type")?.split(";")[0].trim().toLowerCase();

  if (!Buffer.isBuffer(req.body)) {
    res.status(400).json({ error: "Upload a PDF, JPEG, or PNG file" });
    return;
  }
  if (!filenameHeader || !safeFilename(filenameHeader)) {
    res.status(400).json({
      error: "Provide a valid filename",
    });
    return;
  }
  if (!mimeType) {
    res.status(400).json({ error: "Upload a PDF, JPEG, or PNG file" });
    return;
  }
  if (!isEvidenceCategory(categoryHeader)) {
    res.status(400).json({
      error: "Choose a valid evidence category: receipt, invoice, bank_statement, deliverable, agreement, or other",
    });
    return;
  }
  if (grantAwardId !== undefined && !Types.ObjectId.isValid(grantAwardId)) {
    res.status(400).json({
      error: "Choose a valid grant award",
    });
    return;
  }
  if (req.body.length > MAX_EVIDENCE_FILE_SIZE_BYTES) {
    res.status(413).json({ error: "Evidence files cannot exceed 20 MB" });
    return;
  }

  try {
    const evidence = await uploadStartupEvidenceService({
      startupId,
      actorId: req.auth!.userId,
      grantAwardId,
      category: categoryHeader,
      filename: safeFilename(filenameHeader),
      mimeType,
      bytes: req.body,
    });
    res.status(201).json({ evidence });
  } catch (error) {
    handleError(error, res, next);
  }
};

export const listStartupEvidence: RequestHandler = async (req, res, next) => {
  const paging = pagination(req);
  if (!paging) {
    res.status(400).json({ error: "Invalid page or limit" });
    return;
  }
  try {
    res.json(await listStartupEvidenceService(
      req.startupAccess!.startupId,
      paging.page,
      paging.limit,
    ));
  } catch (error) {
    handleError(error, res, next);
  }
};

export const downloadStartupEvidence: RequestHandler = async (req, res, next) => {
  const evidenceId = getParam(req, "evidenceId");
  if (!evidenceId || !Types.ObjectId.isValid(evidenceId)) {
    res.status(400).json({ error: "Invalid evidence ID" });
    return;
  }
  try {
    const { evidence, stream } = await getStartupEvidenceFile(
      req.startupAccess!.startupId,
      evidenceId,
    );
    const filename = safeFilename(evidence.originalFilename) || "evidence";
    const asciiFilename = filename.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
    const encodedFilename = encodeURIComponent(filename).replace(/['()*]/g, (char) =>
      `%${char.charCodeAt(0).toString(16).toUpperCase()}`
    );
    res.setHeader("Content-Type", evidence.mimeType);
    res.setHeader("Content-Length", evidence.sizeBytes);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${asciiFilename}"; filename*=UTF-8''${encodedFilename}`,
    );
    res.setHeader("X-Content-Type-Options", "nosniff");
    stream.on("error", next);
    stream.pipe(res);
  } catch (error) {
    handleError(error, res, next);
  }
};

import { createHash, randomUUID } from "node:crypto";
import { access, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Request, RequestHandler } from "express";
import mongoose, { Types } from "mongoose";
import { Evidence } from "../models/evidence";
import { Expense } from "../models/expense";
import {
  getVerifiedExtension,
  removeStoredFile,
} from "../services/evidenceFile";

const allowedCategories = [
  "receipt",
  "invoice",
  "bank_statement",
  "deliverable",
  "agreement",
  "other",
] as const;

type EvidenceCategory = (typeof allowedCategories)[number];

class EvidenceRequestError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
  ) {
    super(message);
    this.name = "EvidenceRequestError";
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasErrorCode(error: unknown, code: string): boolean {
  return isObject(error) && error.code === code;
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === 11000
  );
}

function getStartupId(req: Request): string | undefined {
  const startupId = req.startupAccess?.startupId;

  if (!startupId || !Types.ObjectId.isValid(startupId)) {
    return undefined;
  }

  return startupId;
}

function isEvidenceCategory(value: unknown): value is EvidenceCategory {
  return (
    typeof value === "string" &&
    allowedCategories.some((category) => category === value)
  );
}

export const uploadExpenseEvidence: RequestHandler = async (
  req,
  res,
  next,
) => {
  const startupId = getStartupId(req);
  const userId = req.auth?.userId;
  const expenseId = req.params.expenseId;
  const file = req.file;

  if (!startupId || !userId) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }

  if (!expenseId || !Types.ObjectId.isValid(expenseId)) {
    res.status(400).json({ error: "Invalid expense ID" });
    return;
  }

  if (!file) {
    res.status(400).json({
      error: "Attach a file using the form-data field named 'file'",
    });
    return;
  }

  const extension = getVerifiedExtension(file);

  if (!extension) {
    res.status(400).json({
      error: "The file content must match a PDF, PNG, or JPEG file",
    });
    return;
  }

  const rawCategory = isObject(req.body) ? req.body.category : undefined;
  const category = rawCategory === undefined ? "receipt" : rawCategory;

  if (!isEvidenceCategory(category)) {
    res.status(400).json({ error: "Invalid evidence category" });
    return;
  }

  const sha256 = createHash("sha256")
    .update(file.buffer)
    .digest("hex");

  try {
    const existingEvidence = await Evidence.findOne({
      startup: startupId,
      sha256,
    })
      .select("_id")
      .lean();

    if (existingEvidence) {
      res.status(409).json({
        error: "This file has already been uploaded for this startup",
        existingEvidenceId: existingEvidence._id.toString(),
      });
      return;
    }
  } catch (error) {
    next(error);
    return;
  }

  const originalFilename = file.originalname
    .replace(/[\\/\u0000-\u001f\u007f]/g, "_")
    .slice(0, 255);

  const storageDirectory = path.resolve(
    process.cwd(),
    "private_uploads",
    startupId,
  );
  const storageKey = `${randomUUID()}${extension}`;
  const storedFilePath = path.join(storageDirectory, storageKey);

  let session: mongoose.ClientSession | undefined;
  let createdEvidenceId: Types.ObjectId | undefined;

  try {
    await mkdir(storageDirectory, { recursive: true });
    await writeFile(storedFilePath, file.buffer, { flag: "wx" });

    session = await mongoose.startSession();

    await session.withTransaction(async () => {
      const expense = await Expense.findOne({
        _id: expenseId,
        startup: startupId,
      }).session(session);

      if (!expense) {
        throw new EvidenceRequestError(
          "Expense not found for this startup",
          404,
        );
      }

      const [evidence] = await Evidence.create(
        [
          {
            startup: startupId,
            uploadedBy: userId,
            category,
            originalFilename: originalFilename || "uploaded-file",
            storageKey,
            sha256,
            mimeType: file.mimetype,
            sizeBytes: file.size,
          },
        ],
        { session },
      );

      const update = await Expense.updateOne(
        { _id: expenseId, startup: startupId },
        { $addToSet: { evidence: evidence._id } },
        { session },
      );

      if (update.matchedCount !== 1) {
        throw new EvidenceRequestError(
          "Could not link the file to the expense",
          404,
        );
      }

      createdEvidenceId = evidence._id;
    });

    if (!createdEvidenceId) {
      throw new Error("Evidence upload did not complete");
    }

    res.status(201).json({
      evidence: {
        id: createdEvidenceId.toString(),
        expenseId,
        category,
        originalFilename: originalFilename || "uploaded-file",
        mimeType: file.mimetype,
        sizeBytes: file.size,
      },
    });
  } catch (error) {
    try {
      await removeStoredFile(storedFilePath);
    } catch (cleanupError) {
      next(
        new AggregateError(
          [error, cleanupError],
          "Evidence upload failed and the stored file could not be cleaned up",
        ),
      );
      return;
    }

    if (error instanceof EvidenceRequestError) {
      res.status(error.statusCode).json({ error: error.message });
      return;
    }

    if (isDuplicateKeyError(error)) {
      res.status(409).json({
        error: "This file has already been uploaded for this startup",
      });
      return;
    }

    next(error);
  } finally {
    if (session) {
      await session.endSession();
    }
  }
};

export const downloadExpenseEvidence: RequestHandler = async (
  req,
  res,
  next,
) => {
  const startupId = getStartupId(req);
  const expenseId = req.params.expenseId;
  const evidenceId = req.params.evidenceId;

  if (!startupId) {
    res.status(400).json({ error: "Invalid startup ID" });
    return;
  }

  if (
    !expenseId ||
    !Types.ObjectId.isValid(expenseId) ||
    !evidenceId ||
    !Types.ObjectId.isValid(evidenceId)
  ) {
    res.status(400).json({ error: "Invalid expense or evidence ID" });
    return;
  }

  try {
    const expense = await Expense.findOne({
      _id: expenseId,
      startup: startupId,
    })
      .select("evidence")
      .lean();

    if (!expense) {
      res.status(404).json({ error: "Expense not found" });
      return;
    }

    const isLinked = expense.evidence.some(
      (id) => id.toString() === evidenceId,
    );

    if (!isLinked) {
      res.status(404).json({ error: "Evidence not found for this expense" });
      return;
    }

    const evidence = await Evidence.findOne({
      _id: evidenceId,
      startup: startupId,
    }).lean();

    if (!evidence) {
      res.status(404).json({ error: "Evidence not found" });
      return;
    }

    if (!/^[0-9a-f-]{36}\.(pdf|png|jpg)$/i.test(evidence.storageKey)) {
      res.status(404).json({ error: "Stored file was not found" });
      return;
    }

    const filePath = path.resolve(
      process.cwd(),
      "private_uploads",
      startupId,
      evidence.storageKey,
    );

    try {
      await access(filePath);
    } catch (error) {
      if (hasErrorCode(error, "ENOENT")) {
        res.status(404).json({ error: "Stored file was not found" });
        return;
      }

      next(error);
      return;
    }

    res.type(evidence.mimeType);
    res.download(filePath, evidence.originalFilename, (error) => {
      if (error) {
        next(error);
      }
    });
  } catch (error) {
    next(error);
  }
};
import { createHash } from "node:crypto";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { GridFSBucket } from "mongodb";
import mongoose, { Types } from "mongoose";
import { AuditEvent } from "../models/auditEvent";
import { Evidence } from "../models/evidence";
import { GrantAward } from "../models/grantAwards";

const EVIDENCE_BUCKET = "grantEvidence";
const MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(["application/pdf", "image/jpeg", "image/png"]);

export class EvidenceStorageServiceError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
  ) {
    super(message);
    this.name = "EvidenceStorageServiceError";
  }
}

function matchesFileSignature(mimeType: string, bytes: Buffer): boolean {
  if (mimeType === "application/pdf") {
    return bytes.subarray(0, 5).toString("ascii") === "%PDF-";
  }
  if (mimeType === "image/png") {
    return bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  }
  return mimeType === "image/jpeg" && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

function getBucket(): GridFSBucket {
  const db = mongoose.connection.db;
  if (!db) {
    throw new EvidenceStorageServiceError("File storage is unavailable", 503);
  }
  return new GridFSBucket(db, { bucketName: EVIDENCE_BUCKET });
}

export async function uploadStartupEvidence(input: {
  startupId: string;
  actorId: string;
  grantAwardId?: string;
  category: "receipt" | "invoice" | "bank_statement" | "deliverable" | "agreement" | "other";
  filename: string;
  mimeType: string;
  bytes: Buffer;
}) {
  if (input.bytes.length < 1) {
    throw new EvidenceStorageServiceError("Evidence files cannot be empty", 400);
  }
  if (input.bytes.length > MAX_FILE_SIZE_BYTES) {
    throw new EvidenceStorageServiceError("Evidence files must be between 1 byte and 20 MB", 413);
  }
  if (!ALLOWED_MIME_TYPES.has(input.mimeType)) {
    throw new EvidenceStorageServiceError(
      "Only PDF, JPEG, and PNG evidence files are supported",
      415,
    );
  }
  if (!matchesFileSignature(input.mimeType, input.bytes)) {
    throw new EvidenceStorageServiceError(
      "File content does not match the declared evidence type",
      400,
    );
  }

  if (input.grantAwardId && !(await GrantAward.exists({
    _id: input.grantAwardId,
    startup: input.startupId,
  }))) {
    throw new EvidenceStorageServiceError("Grant award not found", 404);
  }

  const sha256 = createHash("sha256").update(input.bytes).digest("hex");
  const filename = input.filename.trim().slice(0, 180);
  const bucket = getBucket();
  const uploadStream = bucket.openUploadStream(filename, {
    metadata: {
      startupId: input.startupId,
      uploadedBy: input.actorId,
      grantAwardId: input.grantAwardId,
      category: input.category,
      sha256,
    },
  });

  let createdEvidenceId: Types.ObjectId | undefined;
  try {
    await pipeline(Readable.from([input.bytes]), uploadStream);
    const [evidence] = await Evidence.create([{
      startup: input.startupId,
      grantAward: input.grantAwardId,
      uploadedBy: input.actorId,
      category: input.category,
      originalFilename: filename,
      storageKey: uploadStream.id.toString(),
      sha256,
      mimeType: input.mimeType,
      sizeBytes: input.bytes.length,
    }]);
    createdEvidenceId = evidence._id;
    await AuditEvent.create({
      scopeType: "startup",
      scopeId: input.startupId,
      actor: input.actorId,
      action: "evidence.uploaded",
      entityType: "Evidence",
      entityId: evidence._id,
    });
    return evidence;
  } catch (error) {
    if (createdEvidenceId) {
      await Evidence.findByIdAndDelete(createdEvidenceId);
    }
    try {
      await bucket.delete(uploadStream.id as Types.ObjectId);
    } catch (cleanupError) {
      console.error("Failed to remove an incomplete evidence upload", cleanupError);
    }
    throw error;
  }
}

export async function listStartupEvidence(
  startupId: string,
  page: number,
  limit: number,
) {
  const filter = { startup: startupId };
  const [evidence, total] = await Promise.all([
    Evidence.find(filter)
      .select("grantAward uploadedBy category originalFilename sha256 mimeType sizeBytes createdAt")
      .populate("uploadedBy", "name email")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Evidence.countDocuments(filter),
  ]);
  return { evidence, pagination: { page, limit, total } };
}

export async function getStartupEvidenceFile(
  startupId: string,
  evidenceId: string,
) {
  const evidence = await Evidence.findOne({
    _id: evidenceId,
    startup: startupId,
  }).lean();
  if (!evidence) {
    throw new EvidenceStorageServiceError("Evidence not found", 404);
  }

  if (!Types.ObjectId.isValid(evidence.storageKey)) {
    throw new EvidenceStorageServiceError("Evidence file is unavailable", 404);
  }

  return {
    evidence,
    stream: getBucket().openDownloadStream(new Types.ObjectId(evidence.storageKey)),
  };
}

export const MAX_EVIDENCE_FILE_SIZE_BYTES = MAX_FILE_SIZE_BYTES;

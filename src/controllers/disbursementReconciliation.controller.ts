import { createHash, randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { RequestHandler } from "express";
import mongoose, { Types } from "mongoose";
import { Disbursement } from "../models/disbursement";
import { DisbursementSignoff } from "../models/disbursementSignoff";
import { Evidence } from "../models/evidence";
import { GrantAward } from "../models/grantAwards";
import { GrantProgram } from "../models/grantProgram";
import { Tranche } from "../models/tranche";
import { TrancheSubmission } from "../models/trancheSubmission";
import {
  getVerifiedExtension,
  removeStoredFile,
} from "../services/evidenceFile";
import { AuditEvent } from "../models/auditEvent";

class ReconciliationError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
  ) {
    super(message);
    this.name = "ReconciliationError";
  }
}

export const uploadDisbursementProof: RequestHandler = async (
  req,
  res,
  next,
) => {
  const institutionId = req.institutionAccess?.institutionId;
  const userId = req.auth?.userId;
  const disbursementId = req.params.disbursementId;
  const file = req.file;

  if (!institutionId || !userId) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }

  if (!Types.ObjectId.isValid(disbursementId)) {
    res.status(400).json({ error: "Invalid disbursement ID" });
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

  const sha256 = createHash("sha256").update(file.buffer).digest("hex");
  let storedFilePath: string | undefined;
  let session: mongoose.ClientSession | undefined;

  let result:
    | {
        disbursementId: string;
        proofEvidenceId: string;
        status: "reconciled";
        completedTrancheId: string;
        openedTrancheId: string;
      }
    | undefined;

  try {
    const disbursement = await Disbursement.findOne({
      _id: disbursementId,
      institution: institutionId,
    })
      .select("grantAward status proofEvidence")
      .lean();

    if (!disbursement) {
      throw new ReconciliationError("Disbursement not found", 404);
    }

    if (disbursement.status !== "paid" || disbursement.proofEvidence) {
      throw new ReconciliationError(
        "This disbursement is not waiting for proof",
        409,
      );
    }

    const award = await GrantAward.findById(disbursement.grantAward)
      .select("startup grantProgram")
      .lean();

    if (!award) {
      throw new ReconciliationError("Grant award not found", 404);
    }

    const program = await GrantProgram.findOne({
      _id: award.grantProgram,
      institution: institutionId,
    })
      .select("_id")
      .lean();

    if (!program) {
      throw new ReconciliationError("Disbursement not found", 404);
    }

    const duplicateProof = await Evidence.findOne({
      startup: award.startup,
      sha256,
    })
      .select("_id")
      .lean();

    if (duplicateProof) {
      throw new ReconciliationError(
        "This file has already been uploaded for this startup",
        409,
      );
    }

    const originalFilename = file.originalname
      .replace(/[\\/\u0000-\u001f\u007f]/g, "_")
      .slice(0, 255);

    const storageDirectory = path.resolve(
      process.cwd(),
      "private_uploads",
      award.startup.toString(),
    );
    const storageKey = `${randomUUID()}${extension}`;
    storedFilePath = path.join(storageDirectory, storageKey);

    await mkdir(storageDirectory, { recursive: true });
    await writeFile(storedFilePath, file.buffer, { flag: "wx" });

    session = await mongoose.startSession();

    await session.withTransaction(async () => {
      const currentDisbursement = await Disbursement.findOne({
        _id: disbursementId,
        institution: institutionId,
        status: "paid",
      }).session(session);

      if (!currentDisbursement || currentDisbursement.proofEvidence) {
        throw new ReconciliationError(
          "This disbursement is no longer waiting for proof",
          409,
        );
      }

      const submission = await TrancheSubmission.findOne({
        _id: currentDisbursement.submission,
        grantAward: currentDisbursement.grantAward,
        status: "approved",
      }).session(session);

      if (!submission) {
        throw new ReconciliationError(
          "The approved submission was not found",
          404,
        );
      }

      const currentTranche = await Tranche.findOne({
        _id: submission.tranche,
        grantAward: currentDisbursement.grantAward,
        status: "open",
      }).session(session);

      if (!currentTranche) {
        throw new ReconciliationError(
          "The reported tranche is not open",
          409,
        );
      }

      const paidTranche = await Tranche.findOne({
        _id: currentDisbursement.tranche,
        grantAward: currentDisbursement.grantAward,
        sequence: currentTranche.sequence + 1,
        status: "locked",
      }).session(session);

      if (!paidTranche) {
        throw new ReconciliationError(
          "The tranche being paid is not the next locked tranche",
          409,
        );
      }

      const signoffs = await DisbursementSignoff.find({
        submission: submission._id,
      })
        .session(session)
        .lean();

      if (
        signoffs.some((signoff) => signoff.decision === "rejected") ||
        signoffs.filter((signoff) => signoff.decision === "approved").length < 2
      ) {
        throw new ReconciliationError(
          "Two committee approvals and no rejection are required",
          409,
        );
      }

      const [evidence] = await Evidence.create(
        [
          {
            startup: award.startup,
            grantAward: currentDisbursement.grantAward,
            uploadedBy: userId,
            category: "bank_statement",
            originalFilename: originalFilename || "payment-proof",
            storageKey,
            sha256,
            mimeType: file.mimetype,
            sizeBytes: file.size,
          },
        ],
        { session },
      );

      currentDisbursement.proofEvidence = evidence._id;
      currentDisbursement.status = "reconciled";
      currentDisbursement.reconciledAt = new Date();
      await currentDisbursement.save({ session });

      currentTranche.status = "completed";
      await currentTranche.save({ session });

      paidTranche.status = "open";
      await paidTranche.save({ session });
await AuditEvent.create(
  [
    {
      scopeType: "institution",
      scopeId: institutionId,
      actor: userId,
      action: "disbursement.reconciled",
      entityType: "Disbursement",
      entityId: currentDisbursement._id,
      metadata: {
        proofEvidenceId: evidence._id.toString(),
        completedTrancheId: currentTranche._id.toString(),
        openedTrancheId: paidTranche._id.toString(),
      },
    },
  ],
  { session },
);
      result = {
        disbursementId: currentDisbursement._id.toString(),
        proofEvidenceId: evidence._id.toString(),
        status: "reconciled",
        completedTrancheId: currentTranche._id.toString(),
        openedTrancheId: paidTranche._id.toString(),
      };
    });
  } catch (error) {
    if (storedFilePath) {
      try {
        await removeStoredFile(storedFilePath);
      } catch (cleanupError) {
        next(
          new AggregateError(
            [error, cleanupError],
            "Reconciliation failed and the uploaded file could not be removed",
          ),
        );
        return;
      }
    }

    if (error instanceof ReconciliationError) {
      res.status(error.statusCode).json({ error: error.message });
      return;
    }

    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === 11000
    ) {
      res.status(409).json({
        error: "This payment proof has already been uploaded",
      });
      return;
    }

    next(error);
    return;
  } finally {
    if (session) {
      await session.endSession();
    }
  }

  if (!result) {
    next(new Error("Disbursement reconciliation did not complete"));
    return;
  }

  res.json({ reconciliation: result });
};
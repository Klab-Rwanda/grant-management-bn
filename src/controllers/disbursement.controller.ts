import type { RequestHandler } from "express";
import mongoose, { Types } from "mongoose";
import { Disbursement } from "../models/disbursement";
import { DisbursementSignoff } from "../models/disbursementSignoff";
import { GrantAward } from "../models/grantAwards";
import { GrantProgram } from "../models/grantProgram";
import { Tranche } from "../models/tranche";
import { TrancheSubmission } from "../models/trancheSubmission";
import { AuditEvent } from "../models/auditEvent";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

class DisbursementRequestError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
  ) {
    super(message);
    this.name = "DisbursementRequestError";
  }
}

export const recordDisbursement: RequestHandler = async (req, res, next) => {
  const institutionId = req.institutionAccess?.institutionId;
  const userId = req.auth?.userId;
  const submissionId = req.params.submissionId;
  const body: unknown = req.body;

  if (!institutionId || !userId) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }

  if (!Types.ObjectId.isValid(submissionId)) {
    res.status(400).json({ error: "Invalid submission ID" });
    return;
  }

  if (
    !isObject(body) ||
    typeof body.paymentReference !== "string" ||
    !body.paymentReference.trim() ||
    typeof body.paymentDate !== "string" ||
    typeof body.amountMinor !== "number" ||
    !Number.isSafeInteger(body.amountMinor) ||
    body.amountMinor <= 0 ||
    typeof body.currency !== "string" ||
    !/^[A-Za-z]{3}$/.test(body.currency.trim())
  ) {
    res.status(400).json({
      error:
        "Provide a payment reference, date, positive whole-number amount, and three-letter currency",
    });
    return;
  }

  const paymentDate = new Date(body.paymentDate);

  if (Number.isNaN(paymentDate.getTime())) {
    res.status(400).json({ error: "Invalid payment date" });
    return;
  }

  const paymentReference = body.paymentReference.trim();
  const amountMinor = body.amountMinor;
  const currency = body.currency.trim().toUpperCase();

  const session = await mongoose.startSession();

  let result:
    | {
        id: string;
        paymentReference: string;
        amountMinor: number;
        currency: string;
        paymentDate: Date;
        trancheId: string;
      }
    | undefined;

  try {
    await session.withTransaction(async () => {
      const submission = await TrancheSubmission.findById(submissionId)
        .session(session);

      if (!submission || submission.status !== "approved") {
        throw new DisbursementRequestError(
          "Only an institution-approved submission can be paid",
          409,
        );
      }

      const award = await GrantAward.findById(submission.grantAward)
        .select("grantProgram currency")
        .session(session);

      if (!award) {
        throw new DisbursementRequestError("Grant award not found", 404);
      }

      const program = await GrantProgram.findOne({
        _id: award.grantProgram,
        institution: institutionId,
      })
        .select("_id")
        .session(session);

      if (!program) {
        throw new DisbursementRequestError("Submission not found", 404);
      }

      if (currency !== award.currency) {
        throw new DisbursementRequestError(
          "Payment currency must match the grant currency",
          400,
        );
      }

      const tranche = await Tranche.findOne({
        _id: submission.tranche,
        grantAward: award._id,
        status: "open",
      }).session(session);

      if (!tranche) {
        throw new DisbursementRequestError(
          "The submission's tranche is not open",
          409,
        );
      }

      const nextTranche = await Tranche.findOne({
        grantAward: award._id,
        sequence: tranche.sequence + 1,
        status: "locked",
      }).session(session);

      if (!nextTranche) {
        throw new DisbursementRequestError(
          "There is no next locked tranche to disburse",
          409,
        );
      }

      const signoffs = await DisbursementSignoff.find({
        submission: submission._id,
      })
        .session(session)
        .lean();

      if (signoffs.some((signoff) => signoff.decision === "rejected")) {
        throw new DisbursementRequestError(
          "A committee rejection blocks payment",
          409,
        );
      }

      const approvals = signoffs.filter(
        (signoff) => signoff.decision === "approved",
      );

      if (approvals.length < 2) {
        throw new DisbursementRequestError(
          "Two committee approvals are required before payment",
          409,
        );
      }

      const existingDisbursement = await Disbursement.findOne({
        submission: submission._id,
      })
        .select("_id")
        .session(session);

      if (existingDisbursement) {
        throw new DisbursementRequestError(
          "A payment has already been recorded for this submission",
          409,
        );
      }

      const [disbursement] = await Disbursement.create(
        [
          {
            institution: institutionId,
            grantAward: award._id,
            submission: submission._id,
            tranche: nextTranche._id,
            signoffs: approvals.map((signoff) => signoff._id),
            amountMinor,
            currency,
            paymentReference,
            status: "paid",
            paymentDate,
            recordedBy: userId,
          },
        ],
        { session },
      );
await AuditEvent.create(
  [
    {
      scopeType: "institution",
      scopeId: institutionId,
      actor: userId,
      action: "disbursement.recorded",
      entityType: "Disbursement",
      entityId: disbursement._id,
      metadata: {
        submissionId: submission._id.toString(),
        trancheId: nextTranche._id.toString(),
        paymentReference,
        amountMinor,
        currency,
      },
    },
  ],
  { session },
);
      result = {
        id: disbursement._id.toString(),
        paymentReference,
        amountMinor,
        currency,
        paymentDate,
        trancheId: nextTranche._id.toString(),
      };
    });
  } catch (error) {
    if (error instanceof DisbursementRequestError) {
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
        error: "That payment reference has already been used",
      });
      return;
    }

    next(error);
    return;
  } finally {
    await session.endSession();
  }

  if (!result) {
    next(new Error("Disbursement recording did not complete"));
    return;
  }

  res.status(201).json({ disbursement: result });
};
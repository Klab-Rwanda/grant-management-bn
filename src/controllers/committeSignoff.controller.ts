import type { RequestHandler } from "express";
import mongoose, { Types } from "mongoose";
import { DisbursementSignoff } from "../models/disbursementSignoff";
import { GrantAward } from "../models/grantAwards";
import { GrantProgram } from "../models/grantProgram";
import { TrancheSubmission } from "../models/trancheSubmission";
import { AuditEvent } from "../models/auditEvent";
const REQUIRED_APPROVALS = 2;

type SignoffDecision = "approved" | "rejected";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isSignoffDecision(value: unknown): value is SignoffDecision {
  return value === "approved" || value === "rejected";
}

class SignoffRequestError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
  ) {
    super(message);
    this.name = "SignoffRequestError";
  }
}

export const createCommitteeSignoff: RequestHandler = async (
  req,
  res,
  next,
) => {
  const institutionId = req.institutionAccess?.institutionId;
  const approverId = req.auth?.userId;
  const submissionId = req.params.submissionId;
  const body: unknown = req.body;

  if (!institutionId || !approverId) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }

  if (!Types.ObjectId.isValid(submissionId)) {
    res.status(400).json({ error: "Invalid submission ID" });
    return;
  }

  if (!isObject(body) || !isSignoffDecision(body.decision)) {
    res.status(400).json({
      error: "Decision must be approved or rejected",
    });
    return;
  }

  const decision = body.decision;
  const comment = typeof body.comment === "string" ? body.comment.trim() : "";

  if (decision === "rejected" && !comment) {
    res.status(400).json({
      error: "A comment is required when rejecting a submission",
    });
    return;
  }

  const session = await mongoose.startSession();
  let result:
    | {
        id: string;
        decision: SignoffDecision;
        approvals: number;
        requiredApprovals: number;
        readyForDisbursement: boolean;
      }
    | undefined;

  try {
    await session.withTransaction(async () => {
      const submission = await TrancheSubmission.findById(submissionId)
        .session(session);

      if (!submission) {
        throw new SignoffRequestError("Submission not found", 404);
      }

      if (submission.status !== "approved") {
        throw new SignoffRequestError(
          "The financial reviewer must approve this submission first",
          409,
        );
      }

      const award = await GrantAward.findById(submission.grantAward)
        .select("grantProgram")
        .session(session);

      if (!award) {
        throw new SignoffRequestError("Grant award not found", 404);
      }

      const program = await GrantProgram.findOne({
        _id: award.grantProgram,
        institution: institutionId,
      })
        .select("_id")
        .session(session);

      if (!program) {
        throw new SignoffRequestError("Submission not found", 404);
      }

      const existingSignoffs = await DisbursementSignoff.find({
        submission: submission._id,
      })
        .select("approver decision")
        .session(session)
        .lean();

      if (existingSignoffs.some((signoff) => signoff.decision === "rejected")) {
        throw new SignoffRequestError(
          "A committee rejection has blocked this submission",
          409,
        );
      }

      if (
        existingSignoffs.some(
          (signoff) => signoff.approver.toString() === approverId,
        )
      ) {
        throw new SignoffRequestError(
          "You have already signed off on this submission",
          409,
        );
      }

      const approvalCount = existingSignoffs.filter(
        (signoff) => signoff.decision === "approved",
      ).length;

      if (approvalCount >= REQUIRED_APPROVALS) {
        throw new SignoffRequestError(
          "This submission already has the required approvals",
          409,
        );
      }

      const [signoff] = await DisbursementSignoff.create(
        [
          {
            submission: submission._id,
            approver: approverId,
            decision,
            comment: comment || undefined,
            decidedAt: new Date(),
          },
        ],
        { session },
      );

      const newApprovalCount =
        approvalCount + (decision === "approved" ? 1 : 0);
        await AuditEvent.create(
  [
    {
      scopeType: "institution",
      scopeId: institutionId,
      actor: approverId,
      action: "committee.signoff_recorded",
      entityType: "DisbursementSignoff",
      entityId: signoff._id,
      metadata: {
        submissionId: submission._id.toString(),
        decision,
        approvals: newApprovalCount,
        requiredApprovals: REQUIRED_APPROVALS,
      },
    },
  ],
  { session },
);

      result = {
        id: signoff._id.toString(),
        decision,
        approvals: newApprovalCount,
        requiredApprovals: REQUIRED_APPROVALS,
        readyForDisbursement:
          decision === "approved" &&
          newApprovalCount >= REQUIRED_APPROVALS,
      };
    });
  } catch (error) {
    if (error instanceof SignoffRequestError) {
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
        error: "You have already signed off on this submission",
      });
      return;
    }

    next(error);
    return;
  } finally {
    await session.endSession();
  }

  if (!result) {
    next(new Error("Committee sign-off did not complete"));
    return;
  }

  res.status(201).json({ signoff: result });
};
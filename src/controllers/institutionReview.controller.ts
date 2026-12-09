import type { RequestHandler } from "express";
import mongoose, { Types } from "mongoose";
import { AuditEvent } from "../models/auditEvent";
import { GrantAward } from "../models/grantAwards";
import { GrantProgram } from "../models/grantProgram";
import { ReviewDecision } from "../models/reviewDecision";
import { TrancheSubmission } from "../models/trancheSubmission";

type ReviewStatus = "approved" | "rejected" | "changes_requested";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isReviewStatus(value: unknown): value is ReviewStatus {
  return (
    value === "approved" ||
    value === "rejected" ||
    value === "changes_requested"
  );
}

class ReviewRequestError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
  ) {
    super(message);
    this.name = "ReviewRequestError";
  }
}

export const listInstitutionSubmissions: RequestHandler = async (
  req,
  res,
  next,
) => {
  const institutionId = req.institutionAccess?.institutionId;

  if (!institutionId) {
    res.status(403).json({ error: "Institution access required" });
    return;
  }

  try {
    const programs = await GrantProgram.find({ institution: institutionId })
      .select("_id")
      .lean();

    const awards = await GrantAward.find({
      grantProgram: { $in: programs.map((program) => program._id) },
    })
      .select("_id")
      .lean();

    const submissions = await TrancheSubmission.find({
      grantAward: { $in: awards.map((award) => award._id) },
      status: { $in: ["submitted", "in_review"] },
    })
      .populate({
        path: "grantAward",
        select: "startup awardedAmountMinor currency",
      })
      .populate({
        path: "tranche",
        select: "sequence amountMinor milestone",
      })
      .populate({
        path: "expenses",
        select: "expenseDate amountMinor currency category description evidence",
        populate: {
          path: "evidence",
          select: "originalFilename category mimeType sizeBytes",
        },
      })
      .sort({ submittedAt: 1 })
      .limit(100)
      .lean();

    res.json({ submissions });
  } catch (error) {
    next(error);
  }
};

export const reviewInstitutionSubmission: RequestHandler = async (
  req,
  res,
  next,
) => {
  const institutionId = req.institutionAccess?.institutionId;
  const reviewerId = req.auth?.userId;
  const submissionId = req.params.submissionId;
  const body: unknown = req.body;

  if (!institutionId || !reviewerId) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }

  if (!Types.ObjectId.isValid(submissionId)) {
    res.status(400).json({ error: "Invalid submission ID" });
    return;
  }

  if (!isObject(body) || !isReviewStatus(body.decision)) {
    res.status(400).json({
      error: "Decision must be approved, rejected, or changes_requested",
    });
    return;
  }

  const decision = body.decision;
  const comment = typeof body.comment === "string" ? body.comment.trim() : "";

  if (decision !== "approved" && !comment) {
    res.status(400).json({
      error: "A comment is required when rejecting or requesting changes",
    });
    return;
  }

  const session = await mongoose.startSession();
  let result: { id: string; status: ReviewStatus } | undefined;

  try {
    await session.withTransaction(async () => {
      const submission = await TrancheSubmission.findById(submissionId)
        .session(session);

      if (!submission) {
        throw new ReviewRequestError("Submission not found", 404);
      }

      const award = await GrantAward.findById(submission.grantAward)
        .select("grantProgram")
        .session(session);

      if (!award) {
        throw new ReviewRequestError("Grant award not found", 404);
      }

      const program = await GrantProgram.findOne({
        _id: award.grantProgram,
        institution: institutionId,
      })
        .select("_id")
        .session(session);

      if (!program) {
        throw new ReviewRequestError("Submission not found", 404);
      }

      if (
        submission.status !== "submitted" &&
        submission.status !== "in_review"
      ) {
        throw new ReviewRequestError(
          "This submission is no longer waiting for review",
          409,
        );
      }

      const previousStatus = submission.status;
      submission.status = decision;
      await submission.save({ session });

      await ReviewDecision.create(
        [
          {
            grantAward: submission.grantAward,
            submission: submission._id,
            reviewer: reviewerId,
            targetModel: "TrancheSubmission",
            targetId: submission._id,
            decision,
            comment: comment || undefined,
          },
        ],
        { session },
      );

      await AuditEvent.create(
        [
          {
            scopeType: "institution",
            scopeId: institutionId,
            actor: reviewerId,
            action: "submission.reviewed",
            entityType: "TrancheSubmission",
            entityId: submission._id,
            metadata: {
              previousStatus,
              decision,
              comment: comment || undefined,
            },
          },
        ],
        { session },
      );

      result = {
        id: submission._id.toString(),
        status: decision,
      };
    });
  } catch (error) {
    if (error instanceof ReviewRequestError) {
      res.status(error.statusCode).json({ error: error.message });
      return;
    }

    next(error);
    return;
  } finally {
    await session.endSession();
  }

  if (!result) {
    next(new Error("Submission review did not complete"));
    return;
  }

  res.json({ submission: result });
};
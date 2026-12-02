import mongoose, { Types } from "mongoose";
import { AuditEvent } from "../models/auditEvent";
import { Disbursement } from "../models/disbursement";
import { DisbursementSignoff } from "../models/disbursementSignoff";
import { Expense } from "../models/expense";
import { GrantAward } from "../models/grantAwards";
import { GrantProgram } from "../models/grantProgram";
import { MilestoneDeliverable } from "../models/milestoneDeliverable";
import { ReviewDecision } from "../models/reviewDecision";
import { Tranche } from "../models/tranche";
import { TrancheSubmission } from "../models/trancheSubmission";

type ReviewTargetModel = "TrancheSubmission" | "Expense" | "MilestoneDeliverable";
type ReviewDecisionType = "approved" | "rejected" | "changes_requested";

export class SubmissionWorkflowServiceError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
  ) {
    super(message);
    this.name = "SubmissionWorkflowServiceError";
  }
}

async function writeAudit(
  scopeType: "startup" | "institution",
  scopeId: string,
  actorId: string,
  action: string,
  entityType: string,
  entityId: Types.ObjectId,
  session: mongoose.ClientSession,
): Promise<void> {
  await AuditEvent.create(
    [{
      scopeType,
      scopeId,
      actor: actorId,
      action,
      entityType,
      entityId,
    }],
    { session },
  );
}

export async function submitTranchePackage(input: {
  startupId: string;
  actorId: string;
  grantAwardId: string;
  trancheId: string;
  expenseIds: string[];
  deliverableIds: string[];
}) {
  const session = await mongoose.startSession();
  let submission: InstanceType<typeof TrancheSubmission> | undefined;

  try {
    await session.withTransaction(async () => {
      const award = await GrantAward.findOne({
        _id: input.grantAwardId,
        startup: input.startupId,
        status: "active",
      }).session(session);
      if (!award) {
        throw new SubmissionWorkflowServiceError(
          "Active grant award not found",
          404,
        );
      }

      const tranche = await Tranche.findOne({
        _id: input.trancheId,
        grantAward: award._id,
        status: "open",
      }).session(session);
      if (!tranche) {
        throw new SubmissionWorkflowServiceError(
          "Only an open tranche can be submitted",
          409,
        );
      }

      const activeSubmission = await TrancheSubmission.exists({
        grantAward: award._id,
        tranche: tranche._id,
        status: { $in: ["submitted", "in_review", "approved"] },
      }).session(session);
      if (activeSubmission) {
        throw new SubmissionWorkflowServiceError(
          "This tranche already has an active submission",
          409,
        );
      }

      if (input.expenseIds.length === 0 && input.deliverableIds.length === 0) {
        throw new SubmissionWorkflowServiceError(
          "A submission must include expenses or milestone deliverables",
          400,
        );
      }

      const expenses = input.expenseIds.length
        ? await Expense.find({
            _id: { $in: input.expenseIds },
            startup: input.startupId,
            grantAward: award._id,
          })
            .session(session)
            .lean()
        : [];
      if (expenses.length !== input.expenseIds.length) {
        throw new SubmissionWorkflowServiceError(
          "Every expense must belong to this startup and grant",
          400,
        );
      }
      if (expenses.some((expense) => expense.evidence.length === 0)) {
        throw new SubmissionWorkflowServiceError(
          "Attach evidence to every expense before submission",
          400,
        );
      }

      const deliverables = input.deliverableIds.length
        ? await MilestoneDeliverable.find({
            _id: { $in: input.deliverableIds },
            startup: input.startupId,
            grantAward: award._id,
            tranche: tranche._id,
            status: "submitted",
          })
            .session(session)
            .lean()
        : [];
      if (deliverables.length !== input.deliverableIds.length) {
        throw new SubmissionWorkflowServiceError(
          "Every deliverable must be submitted for this tranche",
          400,
        );
      }

      const previouslyClaimed = input.expenseIds.length
        ? await TrancheSubmission.findOne({
            grantAward: award._id,
            expenses: { $in: input.expenseIds },
            status: { $in: ["submitted", "in_review", "approved"] },
          })
            .select("_id")
            .session(session)
            .lean()
        : null;
      if (previouslyClaimed) {
        throw new SubmissionWorkflowServiceError(
          "An expense in this request is already in an active or approved submission",
          409,
        );
      }

      const previous = await TrancheSubmission.findOne({
        grantAward: award._id,
        tranche: tranche._id,
      })
        .sort({ version: -1 })
        .select("version")
        .session(session)
        .lean();
      const [created] = await TrancheSubmission.create(
        [{
          grantAward: award._id,
          tranche: tranche._id,
          version: (previous?.version ?? 0) + 1,
          expenses: expenses.map((expense) => expense._id),
          expenseSnapshots: expenses.map((expense) => ({
            expense: expense._id,
            expenseDate: expense.expenseDate,
            amountMinor: expense.amountMinor,
            currency: expense.currency,
            category: expense.category,
            description: expense.description,
            evidence: expense.evidence,
          })),
          deliverables: deliverables.map((item) => item._id),
          submittedBy: input.actorId,
          submittedAt: new Date(),
          status: "submitted",
        }],
        { session },
      );
      await writeAudit(
        "startup",
        input.startupId,
        input.actorId,
        "tranche_submission.created",
        "TrancheSubmission",
        created._id,
        session,
      );
      submission = created;
    });
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === 11000
    ) {
      throw new SubmissionWorkflowServiceError(
        "A submission version was created concurrently; retry the request",
        409,
      );
    }
    throw error;
  } finally {
    await session.endSession();
  }

  if (!submission) throw new Error("Tranche submission did not complete");
  return submission;
}

export async function listStartupSubmissions(
  startupId: string,
  grantAwardId: string,
  page: number,
  limit: number,
) {
  const awardExists = await GrantAward.exists({
    _id: grantAwardId,
    startup: startupId,
  });
  if (!awardExists) {
    throw new SubmissionWorkflowServiceError("Grant award not found", 404);
  }

  const filter = { grantAward: grantAwardId };
  const [submissions, total] = await Promise.all([
    TrancheSubmission.find(filter)
      .populate("tranche", "sequence amountMinor milestone status")
      .populate("expenses", "expenseDate amountMinor currency category description evidence")
      .populate("deliverables", "title status submittedAt")
      .sort({ version: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    TrancheSubmission.countDocuments(filter),
  ]);
  return { submissions, pagination: { page, limit, total } };
}

export async function listInstitutionReviewQueue(
  institutionId: string,
  page: number,
  limit: number,
) {
  const programs = await GrantProgram.find({ institution: institutionId })
    .select("_id")
    .lean();
  const awards = await GrantAward.find({
    grantProgram: { $in: programs.map((program) => program._id) },
  })
    .select("_id")
    .lean();
  const reviewableStatuses: Array<
    "submitted" | "in_review" | "changes_requested" | "approved"
  > = ["submitted", "in_review", "changes_requested", "approved"];
  const filter = {
    grantAward: { $in: awards.map((award) => award._id) },
    status: { $in: reviewableStatuses },
  };
  const [submissions, total] = await Promise.all([
    TrancheSubmission.find(filter)
      .populate("grantAward", "startup awardedAmountMinor currency")
      .populate({
        path: "grantAward",
        populate: [
          { path: "startup", select: "name slug" },
          { path: "grantProgram", select: "name code" },
        ],
      })
      .populate("tranche", "sequence amountMinor milestone status")
      .populate("expenses", "expenseDate amountMinor currency category description evidence")
      .populate("deliverables", "title description status evidence submittedAt")
      .sort({ submittedAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    TrancheSubmission.countDocuments(filter),
  ]);
  return { submissions, pagination: { page, limit, total } };
}

export async function reviewSubmission(input: {
  institutionId: string;
  actorId: string;
  submissionId: string;
  targetModel: ReviewTargetModel;
  targetId: string;
  decision: ReviewDecisionType;
  comment?: string;
}) {
  const session = await mongoose.startSession();
  let submission: InstanceType<typeof TrancheSubmission> | null = null;
  try {
    await session.withTransaction(async () => {
      const programs = await GrantProgram.find({ institution: input.institutionId })
        .select("_id")
        .session(session)
        .lean();
      const awards = await GrantAward.find({
        grantProgram: { $in: programs.map((program) => program._id) },
      })
        .select("_id")
        .session(session)
        .lean();
      submission = await TrancheSubmission.findOne({
        _id: input.submissionId,
        grantAward: { $in: awards.map((award) => award._id) },
      }).session(session);
      if (!submission) {
        throw new SubmissionWorkflowServiceError("Submission not found", 404);
      }
      if (!["submitted", "in_review", "changes_requested"].includes(submission.status)) {
        throw new SubmissionWorkflowServiceError(
          "This submission is no longer available for review",
          409,
        );
      }

      if (
        (input.targetModel === "TrancheSubmission" &&
          input.targetId !== submission._id.toString()) ||
        (input.targetModel === "Expense" &&
          !submission.expenses.some((id) => id.toString() === input.targetId)) ||
        (input.targetModel === "MilestoneDeliverable" &&
          !submission.deliverables.some((id) => id.toString() === input.targetId))
      ) {
        throw new SubmissionWorkflowServiceError(
          "The review target is not part of this submission",
          400,
        );
      }

      const [decision] = await ReviewDecision.create(
        [{
          grantAward: submission.grantAward,
          submission: submission._id,
          reviewer: input.actorId,
          targetModel: input.targetModel,
          targetId: input.targetId,
          decision: input.decision,
          comment: input.comment?.trim(),
        }],
        { session },
      );

      if (input.targetModel === "TrancheSubmission") {
        submission.status = input.decision;
      } else {
        const priorDecisions = await ReviewDecision.find({
          submission: submission._id,
          targetModel: { $in: ["Expense", "MilestoneDeliverable"] },
        })
          .sort({ createdAt: 1 })
          .session(session)
          .lean();
        const latest = new Map<string, ReviewDecisionType>();
        for (const item of priorDecisions) {
          latest.set(`${item.targetModel}:${item.targetId.toString()}`, item.decision);
        }

        const allTargets = [
          ...submission.expenses.map((id) => `Expense:${id.toString()}`),
          ...submission.deliverables.map((id) => `MilestoneDeliverable:${id.toString()}`),
        ];
        const decisions = allTargets.map((key) => latest.get(key));
        if (decisions.length > 0 && decisions.every((value) => value === "approved")) {
          submission.status = "approved";
        } else if (
          decisions.some((value) => value === "rejected" || value === "changes_requested")
        ) {
          submission.status = "changes_requested";
        } else {
          submission.status = "in_review";
        }
      }

      await submission.save({ session });
      await writeAudit(
        "institution",
        input.institutionId,
        input.actorId,
        "submission.reviewed",
        "ReviewDecision",
        decision._id,
        session,
      );
    });
  } finally {
    await session.endSession();
  }
  if (!submission) throw new SubmissionWorkflowServiceError("Submission not found", 404);
  return submission;
}

export async function createDisbursementSignoff(input: {
  institutionId: string;
  actorId: string;
  submissionId: string;
  decision: "approved" | "rejected";
  comment?: string;
}) {
  const session = await mongoose.startSession();
  let signoff: InstanceType<typeof DisbursementSignoff> | undefined;
  try {
    await session.withTransaction(async () => {
      const programs = await GrantProgram.find({ institution: input.institutionId })
        .select("_id")
        .session(session)
        .lean();
      const awards = await GrantAward.find({
        grantProgram: { $in: programs.map((program) => program._id) },
      })
        .select("_id")
        .session(session)
        .lean();
      const submission = await TrancheSubmission.findOne({
        _id: input.submissionId,
        grantAward: { $in: awards.map((award) => award._id) },
      }).session(session);
      if (!submission) {
        throw new SubmissionWorkflowServiceError("Submission not found", 404);
      }
      if (submission.status !== "approved") {
        throw new SubmissionWorkflowServiceError(
          "Only an approved submission can receive a disbursement signoff",
          409,
        );
      }

      const reviewerDecision = await ReviewDecision.exists({
        submission: submission._id,
        reviewer: input.actorId,
      }).session(session);
      if (reviewerDecision) {
        throw new SubmissionWorkflowServiceError(
          "A reviewer cannot sign off their own review",
          403,
        );
      }

      const [created] = await DisbursementSignoff.create(
        [{
          submission: submission._id,
          approver: input.actorId,
          decision: input.decision,
          comment: input.comment?.trim(),
          decidedAt: new Date(),
        }],
        { session },
      );
      if (input.decision === "rejected") {
        submission.status = "rejected";
        await submission.save({ session });
      }
      await writeAudit(
        "institution",
        input.institutionId,
        input.actorId,
        `disbursement_signoff.${input.decision}`,
        "DisbursementSignoff",
        created._id,
        session,
      );
      signoff = created;
    });
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === 11000
    ) {
      throw new SubmissionWorkflowServiceError(
        "You have already signed off this submission",
        409,
      );
    }
    throw error;
  } finally {
    await session.endSession();
  }
  if (!signoff) throw new Error("Disbursement signoff did not complete");
  return signoff;
}

export async function reconcileDisbursement(input: {
  institutionId: string;
  actorId: string;
  submissionId: string;
  amountMinor: number;
  currency: string;
  paymentReference: string;
  paymentDate: Date;
}) {
  const session = await mongoose.startSession();
  let disbursement: InstanceType<typeof Disbursement> | undefined;
  try {
    await session.withTransaction(async () => {
      const programs = await GrantProgram.find({ institution: input.institutionId })
        .select("_id")
        .session(session)
        .lean();
      const awards = await GrantAward.find({
        grantProgram: { $in: programs.map((program) => program._id) },
      })
        .select("_id startup currency")
        .session(session)
        .lean();
      const awardById = new Map(awards.map((award) => [award._id.toString(), award]));
      const submission = await TrancheSubmission.findOne({
        _id: input.submissionId,
        grantAward: { $in: awards.map((award) => award._id) },
        status: "approved",
      }).session(session);
      if (!submission) {
        throw new SubmissionWorkflowServiceError(
          "Approved submission not found",
          404,
        );
      }

      const award = awardById.get(submission.grantAward.toString());
      const tranche = await Tranche.findOne({
        _id: submission.tranche,
        grantAward: submission.grantAward,
        status: "open",
      }).session(session);
      if (!award || !tranche) {
        throw new SubmissionWorkflowServiceError(
          "The approved submission has no open tranche",
          409,
        );
      }
      if (
        input.amountMinor !== tranche.amountMinor ||
        input.currency.trim().toUpperCase() !== award.currency
      ) {
        throw new SubmissionWorkflowServiceError(
          "Reconciled amount and currency must match the tranche award",
          400,
        );
      }

      const signoff = await DisbursementSignoff.findOne({
        submission: submission._id,
        decision: "approved",
      }).session(session);
      if (!signoff) {
        throw new SubmissionWorkflowServiceError(
          "An approved committee signoff is required before reconciliation",
          409,
        );
      }
      if (await Disbursement.exists({ submission: submission._id }).session(session)) {
        throw new SubmissionWorkflowServiceError(
          "This submission has already been reconciled",
          409,
        );
      }

      const [created] = await Disbursement.create(
        [{
          institution: input.institutionId,
          grantAward: submission.grantAward,
          submission: submission._id,
          signoff: signoff._id,
          amountMinor: input.amountMinor,
          currency: award.currency,
          paymentReference: input.paymentReference.trim(),
          status: "paid",
          paymentDate: input.paymentDate,
          recordedBy: input.actorId,
        }],
        { session },
      );

      tranche.status = "completed";
      await tranche.save({ session });

      const nextTranche = await Tranche.findOne({
        grantAward: submission.grantAward,
        sequence: { $gt: tranche.sequence },
        status: "scheduled",
      })
        .sort({ sequence: 1 })
        .session(session);
      if (nextTranche) {
        nextTranche.status = "open";
        await nextTranche.save({ session });
      } else {
        const remaining = await Tranche.exists({
          grantAward: submission.grantAward,
          status: { $in: ["open", "scheduled"] },
        }).session(session);
        if (!remaining) {
          await GrantAward.updateOne(
            { _id: submission.grantAward },
            { $set: { status: "completed" } },
            { session },
          );
        }
      }

      await writeAudit(
        "institution",
        input.institutionId,
        input.actorId,
        "disbursement.reconciled",
        "Disbursement",
        created._id,
        session,
      );
      disbursement = created;
    });
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === 11000
    ) {
      throw new SubmissionWorkflowServiceError(
        "Payment reference or submission has already been reconciled",
        409,
      );
    }
    throw error;
  } finally {
    await session.endSession();
  }

  if (!disbursement) throw new Error("Disbursement reconciliation did not complete");
  return disbursement;
}

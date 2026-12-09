import type { RequestHandler } from "express";
import mongoose from "mongoose";
import { GrantAward } from "../models/grantAwards";
import { Tranche } from "../models/tranche";

export const acceptGrantAward: RequestHandler = async (req, res, next) => {
  const userId = req.auth?.userId;
  const startupId = req.startupAccess?.startupId;
  const awardId = req.params.awardId;

  if (!userId || !startupId) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }

  if (!awardId || !mongoose.Types.ObjectId.isValid(awardId)) {
    res.status(400).json({ error: "Invalid grant award ID" });
    return;
  }

  try {
    const award = await GrantAward.findOne({
      _id: awardId,
      startup: startupId,
    }).select("_id status");

    if (!award) {
      res.status(404).json({ error: "Grant award not found for this startup" });
      return;
    }

    if (award.status !== "offered") {
      res.status(409).json({ error: "This grant offer is not awaiting acceptance" });
      return;
    }

    const firstTranche = await Tranche.exists({
      grantAward: award._id,
      sequence: 1,
      status: "open",
    });

    if (!firstTranche) {
      res.status(409).json({
        error: "The grant must have an open first tranche before acceptance",
      });
      return;
    }

    const acceptedAward = await GrantAward.findOneAndUpdate(
      {
        _id: award._id,
        startup: startupId,
        status: "offered",
      },
      {
        $set: {
          status: "active",
          acceptedBy: userId,
          acceptedAt: new Date(),
        },
      },
      { new: true, runValidators: true },
    )
      .select("_id status acceptedAt")
      .lean();

    if (!acceptedAward) {
      res.status(409).json({ error: "The grant offer has already been accepted" });
      return;
    }

    res.json({
      message: "Grant offer accepted",
      grantAward: {
        id: acceptedAward._id.toString(),
        status: acceptedAward.status,
        acceptedAt: acceptedAward.acceptedAt,
      },
    });
  } catch (error) {
    next(error);
  }
};
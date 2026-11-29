import type { RequestHandler } from "express";
import jwt, { type JwtPayload } from "jsonwebtoken";
import { authConfig } from "../config/authenticate";
import { User } from "../models/user";

export const authenticate: RequestHandler = async (req, res, next) => {
  const authorization = req.get("authorization");
  const match = authorization?.match(/^Bearer\s+(\S+)$/i);

  if (!match) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }

  let payload: string | JwtPayload;

  try {
    payload = jwt.verify(match[1], authConfig.accessTokenSecret, {
      algorithms: ["HS256"],
      issuer: authConfig.issuer,
      audience: authConfig.audience,
    });
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) {
      res.status(401).json({ error: "Invalid or expired token" });
      return;
    }

    return next(error);
  }

  if (typeof payload === "string" || typeof payload.sub !== "string") {
    res.status(401).json({ error: "Invalid token" });
    return;
  }

  const user = await User.findById(payload.sub).select("_id status");

  if (!user || user.status !== "active") {
    res.status(401).json({ error: "Invalid or inactive account" });
    return;
  }

  req.auth = { userId: user._id.toString() };
  next();
};
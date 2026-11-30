import type { NextFunction, RequestHandler, Response } from "express";
import { User } from "../models/user";
import {
  AuthServiceError,
  login as loginUser,loginPlatformAdmin as loginPlatformAdminUser,
  register as registerUser,
} from "../services/authenticate.service";




export const profile: RequestHandler = async (req, res, next) => {
  const userId = req.auth?.userId;

  if (!userId) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }

  try {
    const user = await User.findById(userId).select("name email status");

    if (!user || user.status !== "active") {
      res.status(401).json({ error: "Account not found or inactive" });
      return;
    }

    res.json({
      user: {
        id: user._id.toString(),
        name: user.name,
        email: user.email,
      },
    });
  } catch (error) {
    next(error);
  }
};

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function handleAuthError(
  error: unknown,
  res: Response,
  next: NextFunction,
): void {
  if (error instanceof AuthServiceError) {
    res.status(error.statusCode).json({ error: error.message });
    return;
  }

  next(error);
}

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const register: RequestHandler = async (req, res, next) => {
  const body: unknown = req.body;

  if (
    !isObject(body) ||
    typeof body.name !== "string" ||
    !body.name.trim() ||
    typeof body.email !== "string" ||
    !emailPattern.test(body.email) ||
    typeof body.password !== "string" ||
    body.password.length < 8 ||
    Buffer.byteLength(body.password, "utf8") > 72
  ) {
    res.status(400).json({ error: "Please provide a valid name, email, and password" });
    return;
  }

  try {
    const result = await registerUser({
      name: body.name,
      email: body.email,
      password: body.password,
    });

    res.status(201).json(result);
  } catch (error) {
    handleAuthError(error, res, next);
  }
};

export const login: RequestHandler = async (req, res, next) => {
  const body: unknown = req.body;

  if (
    !isObject(body) ||
    typeof body.email !== "string" ||
    !emailPattern.test(body.email) ||
    typeof body.password !== "string" ||
    !body.password
  ) {
    res.status(400).json({ error: "Please provide a valid email and password" });
    return;
  }

  try {
    const result = await loginUser({
      email: body.email,
      password: body.password,
    });

    res.json(result);
  } catch (error) {
    handleAuthError(error, res, next);
  }
};

export const platformAdminLogin: RequestHandler = async (req, res, next) => {
  const body: unknown = req.body;

  if (
    !isObject(body) ||
    typeof body.email !== "string" ||
    !emailPattern.test(body.email) ||
    typeof body.password !== "string" ||
    !body.password
  ) {
    res.status(400).json({ error: "Please provide a valid email and password" });
    return;
  }

  try {
    const result = await loginPlatformAdminUser({
      email: body.email,
      password: body.password,
    });

    res.json(result);
  } catch (error) {
    handleAuthError(error, res, next);
  }
};
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { authConfig } from "../config/authenticate";
import { User } from "../models/user";

export class AuthServiceError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
  ) {
    super(message);
    this.name = "AuthServiceError";
  }
}

type RegisterInput = {
  name: string;
  email: string;
  password: string;
};

type LoginInput = {
  email: string;
  password: string;
};

function createAccessToken(
  userId: string,
  audience: string = authConfig.audience,
): string {
  return jwt.sign({}, authConfig.accessTokenSecret, {
    algorithm: "HS256",
    subject: userId,
    expiresIn: authConfig.accessTokenExpiresInSeconds,
    issuer: authConfig.issuer,
    audience,
  });
}

function createAuthResult(
  user: {
    _id: unknown;
    name: string;
    email: string;
  },
  audience: string = authConfig.audience,
) {
  return {
    user: {
      id: String(user._id),
      name: user.name,
      email: user.email,
    },
    accessToken: createAccessToken(String(user._id), audience),
  };
}


function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === 11000
  );
}

export async function register(input: RegisterInput) {
  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();

  if (await User.exists({ email })) {
    throw new AuthServiceError("An account with this email already exists", 409);
  }

  const passwordHash = await bcrypt.hash(input.password, 12);

  try {
    const user = await User.create({ name, email, passwordHash });
    return createAuthResult(user);
  } catch (error) {
    // The unique email index also protects against simultaneous registrations.
    if (isDuplicateKeyError(error)) {
      throw new AuthServiceError(
        "An account with this email already exists",
        409,
      );
    }

    throw error;
  }
}

export async function login(input: LoginInput) {
  const email = input.email.trim().toLowerCase();

  const user = await User.findOne({ email }).select("+passwordHash");
  const passwordMatches = user
    ? await bcrypt.compare(input.password, user.passwordHash)
    : false;

  if (
  !user ||
  user.status !== "active" ||
  !passwordMatches ||
  user.platformRole === "ecosystem_admin"
) {
  throw new AuthServiceError("Invalid email or password", 401);
}

  return createAuthResult(user);
}

export async function loginPlatformAdmin(input: LoginInput) {
  const email = input.email.trim().toLowerCase();

  const user = await User.findOne({ email }).select("+passwordHash");
  const passwordMatches = user
    ? await bcrypt.compare(input.password, user.passwordHash)
    : false;

  if (
    !user ||
    user.status !== "active" ||
    user.platformRole !== "ecosystem_admin" ||
    !passwordMatches
  ) {
    throw new AuthServiceError("Invalid email or password", 401);
  }

  return createAuthResult(user, authConfig.platformAdminAudience);
}
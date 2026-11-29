import mongoose from "mongoose";
import { Startup } from "../models/startup";
import { StartupMembership } from "../models/startupMembers";

export type CreateStartupInput = {
  name: string;
  legalName: string;
  slug: string;
  country: string;
  registrationNumber?: string;
  sector?: string;
};

export class StartupServiceError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
  ) {
    super(message);
    this.name = "StartupServiceError";
  }
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === 11000
  );
}

export async function createStartupWorkspace(
  userId: string,
  input: CreateStartupInput,
) {
  const session = await mongoose.startSession();

  let result:
    | {
        startup: { id: string; name: string; slug: string };
        membership: { role: "founder_ceo" };
      }
    | undefined;

  try {
    await session.withTransaction(async () => {
      const [startup] = await Startup.create(
        [
          {
            ...input,
            slug: input.slug.trim().toLowerCase(),
            createdBy: userId,
          },
        ],
        { session },
      );

      await StartupMembership.create(
        [
          {
            startup: startup._id,
            user: userId,
            role: "founder_ceo",
            status: "active",
          },
        ],
        { session },
      );

      result = {
        startup: {
          id: startup._id.toString(),
          name: startup.name,
          slug: startup.slug,
        },
        membership: { role: "founder_ceo" },
      };
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw new StartupServiceError("That startup slug is already in use", 409);
    }

    throw error;
  } finally {
    await session.endSession();
  }

  if (!result) {
    throw new Error("Startup creation did not complete");
  }

  return result;
}
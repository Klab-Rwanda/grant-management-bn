import bcrypt from "bcryptjs";
import "dotenv/config";
import mongoose from "mongoose";
import { User } from "../models/user.js";

async function seedPlatformAdmin(): Promise<void> {
  const uri = process.env.MONGO_URI ?? process.env.MONGODB_URI;
  const name = process.env.PLATFORM_ADMIN_NAME?.trim();
  const email = process.env.PLATFORM_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.PLATFORM_ADMIN_PASSWORD;

  if (!uri || !name || !email || !password) {
    throw new Error(
      "MONGO_URI or MONGODB_URI, PLATFORM_ADMIN_NAME, PLATFORM_ADMIN_EMAIL, and PLATFORM_ADMIN_PASSWORD must be set",
    );
  }

  const databaseUrl = new URL(uri);
  const isLocalDatabase = ["localhost", "127.0.0.1", "::1"].includes(
    databaseUrl.hostname,
  );
  const isGrantManagementDatabase =
    decodeURIComponent(databaseUrl.pathname.slice(1)) === "grant_management";
  const allowRemoteSeed = process.argv.includes("--allow-remote");

  if (!isGrantManagementDatabase || (!isLocalDatabase && !allowRemoteSeed)) {
    throw new Error(
      "Refusing to seed this database. Use local grant_management, or pass --allow-remote to explicitly seed a remote grant_management database",
    );
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("PLATFORM_ADMIN_EMAIL must be a valid email address");
  }
  if (Buffer.byteLength(password, "utf8") < 12 || Buffer.byteLength(password, "utf8") > 72) {
    throw new Error("PLATFORM_ADMIN_PASSWORD must be 12 to 72 bytes long");
  }

  await mongoose.connect(uri);
  try {
    const existingUser = await User.findOne({ email }).select("platformRole");
    if (existingUser) {
      if (existingUser.platformRole !== "ecosystem_admin") {
        throw new Error(
          "A non-admin account already uses this email; no changes were made",
        );
      }

      console.log("Platform admin already exists; no changes made");
      return;
    }

    const passwordHash = await bcrypt.hash(password, 12);
    await User.create({
      name,
      email,
      passwordHash,
      status: "active",
      platformRole: "ecosystem_admin",
    });

    console.log("Created platform admin");
  } finally {
    await mongoose.disconnect();
  }
}

seedPlatformAdmin().catch((error: unknown) => {
  console.error("Failed to seed platform admin:", error);
  process.exitCode = 1;
});

const accessTokenSecret = process.env.JWT_ACCESS_SECRET;

if (
  !accessTokenSecret ||
  Buffer.byteLength(accessTokenSecret, "utf8") < 32
) {
  throw new Error(
    "JWT_ACCESS_SECRET must be set and at least 32 bytes long",
  );
}
export const authConfig = {
  accessTokenSecret,
  accessTokenExpiresInSeconds: 15 * 60,
  issuer: "grant-management-api",
  audience: "grant-management-api-client",
  platformAdminAudience: "grant-management-platform-admin",
};


import { unlink } from "node:fs/promises";

export function getVerifiedExtension(
  file: Express.Multer.File,
): string | undefined {
  const bytes = file.buffer;

  if (
    file.mimetype === "application/pdf" &&
    bytes.subarray(0, 5).toString() === "%PDF-"
  ) {
    return ".pdf";
  }

  const pngSignature = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  ]);

  if (
    file.mimetype === "image/png" &&
    bytes.length >= pngSignature.length &&
    bytes.subarray(0, pngSignature.length).equals(pngSignature)
  ) {
    return ".png";
  }

  if (
    file.mimetype === "image/jpeg" &&
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return ".jpg";
  }

  return undefined;
}

export async function removeStoredFile(filePath: string): Promise<void> {
  try {
    await unlink(filePath);
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "ENOENT"
    ) {
      return;
    }

    throw error;
  }
}
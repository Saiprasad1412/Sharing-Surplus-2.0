import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from "@nestjs/common";
import { createHash } from "node:crypto";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import sharp from "sharp";
import { db } from "./db";
const dir = resolve(__dirname, "../../../.local/uploads");
export async function storePhoto(
  data: string | null | undefined,
): Promise<string | null | undefined> {
  if (data === undefined || data === null) return data;
  if (
    data.length > 900000 ||
    !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(data)
  )
    throw new BadRequestException(
      "Use a JPEG, PNG or WebP image under 650 KB after resize.",
    );
  try {
    const buf = Buffer.from(data.split(",")[1], "base64");
    const image = sharp(buf, { limitInputPixels: 16000000, failOn: "error" });
    const metadata = await image.metadata();
    if (
      !["jpeg", "png", "webp"].includes(metadata.format ?? "") ||
      (metadata.pages ?? 1) !== 1
    )
      throw Error("Unsupported format");
    const bytes = await image
      .rotate()
      .resize({
        width: 1000,
        height: 1000,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: 80 })
      .toBuffer();
    const key = createHash("sha256").update(bytes).digest("hex");
    if (process.env.PHOTO_STORAGE === "database") {
      await db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(2180311)::text`;
        if (
          await tx.photoAsset.findUnique({
            where: { key },
            select: { key: true },
          })
        )
          return;
        const used = await tx.photoAsset.aggregate({ _sum: { size: true } });
        if ((used._sum.size ?? 0) + bytes.length > 64 * 1024 * 1024)
          throw new ConflictException(
            "Demo photo capacity reached. You can donate without a photo.",
          );
        await tx.photoAsset.create({
          data: { key, bytes: Uint8Array.from(bytes), size: bytes.length },
        });
      });
    } else {
      await mkdir(dir, { recursive: true });
      await writeFile(resolve(dir, key + ".webp"), bytes, { flag: "w" });
    }
    return key;
  } catch (e) {
    if (e instanceof ConflictException) throw e;
    throw new BadRequestException(
      "This image could not be decoded safely. Choose another photo.",
    );
  }
}
export async function photo(id: string, userId?: string, admin = false) {
  const d = await db.donation.findUnique({
    where: { id },
    select: {
      photoKey: true,
      status: true,
      pickupUntil: true,
      consumeBy: true,
      donorId: true,
    },
  });
  if (
    !d?.photoKey ||
    !/^[a-f0-9]{64}$/.test(d.photoKey) ||
    ((d.status !== "PUBLISHED" ||
      d.pickupUntil <= new Date() ||
      d.consumeBy <= new Date()) &&
      userId !== d.donorId &&
      !admin)
  )
    throw new NotFoundException("Photo unavailable.");
  try {
    const stored = await db.photoAsset.findUnique({
      where: { key: d.photoKey },
      select: { bytes: true },
    });
    if (stored) return Buffer.from(stored.bytes);
    const bytes = await readFile(resolve(dir, d.photoKey + ".webp"));
    return bytes;
  } catch {
    throw new NotFoundException("Photo unavailable.");
  }
}

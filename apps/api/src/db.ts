import { PrismaClient } from "@prisma/client";
import { resolve } from "node:path";
import { existsSync } from "node:fs";
const envPath = resolve(__dirname, "../../../.env");
if (existsSync(envPath)) process.loadEnvFile(envPath);
export const db = new PrismaClient();
export const demo = process.env.DEMO_MODE === "true";
export const publicDemo = demo && process.env.PUBLIC_DEMO === "true";

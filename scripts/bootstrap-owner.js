"use strict";

require("reflect-metadata");
const path = require("node:path");
require("dotenv").config({ path: process.env.HOS_CONFIG_PATH || path.resolve(process.cwd(), ".env") });

const { PrismaClient, UserRole } = require("@prisma/client");
const bcrypt = require("bcryptjs");

async function bootstrapOwner() {
  const name = process.env.BOOTSTRAP_OWNER_NAME?.trim();
  const email = process.env.BOOTSTRAP_OWNER_EMAIL?.trim().toLowerCase();
  const password = process.env.BOOTSTRAP_OWNER_PASSWORD;

  if (!name || !email || !password) {
    throw new Error(
      "Set BOOTSTRAP_OWNER_NAME, BOOTSTRAP_OWNER_EMAIL and BOOTSTRAP_OWNER_PASSWORD before running this command.",
    );
  }
  if (password.length < 12) {
    throw new Error("The bootstrap owner password must be at least 12 characters.");
  }

  const prisma = new PrismaClient();
  try {
    const ownerExists = await prisma.user.findFirst({
      where: { role: UserRole.OWNER },
      select: { id: true },
    });
    if (ownerExists) {
      throw new Error("An owner account already exists. Bootstrap is disabled.");
    }

    const existingEmail = await prisma.user.findUnique({ where: { email } });
    if (existingEmail) {
      throw new Error("This email is already assigned to another account.");
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const owner = await prisma.user.create({
      data: { name, email, passwordHash, role: UserRole.OWNER },
      select: { id: true, name: true, email: true, role: true },
    });

    const businessName = process.env.BOOTSTRAP_BUSINESS_NAME?.trim();
    if (businessName) {
      await prisma.shopSettings.upsert({
        where: { id: "main" },
        update: { shopName: businessName },
        create: { id: "main", shopName: businessName },
      });
    }

    process.stdout.write("Owner account created: " + owner.email + "\n");
  } finally {
    await prisma.$disconnect();
  }
}

bootstrapOwner().catch((error) => {
  const message = error instanceof Error ? error.message : "Unknown bootstrap error";
  process.stderr.write("Owner bootstrap failed: " + message + "\n");
  process.exitCode = 1;
});

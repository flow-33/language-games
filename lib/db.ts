import { PrismaClient } from "@prisma/client";

// Create a single PrismaClient instance so it can be reused across the app.
// This helps reduce the number of connections created to the database.
export const prisma = new PrismaClient();
import { prisma } from "@/lib/db";

/** Latest opname session, or the id from argv / explicit arg. */
export async function resolveSession(argId = process.argv[2]) {
  const session =
    (argId ? await prisma.opnameSession.findUnique({ where: { id: argId } }) : null) ??
    (await prisma.opnameSession.findFirst({ orderBy: { createdAt: "desc" } }));
  if (!session) {
    throw new Error("Tidak ada sesi.");
  }
  return session;
}

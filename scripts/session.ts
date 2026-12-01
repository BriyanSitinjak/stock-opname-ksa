import type { OpnameSession } from "@prisma/client";
import { prisma } from "@/lib/db";
import { loadEnv } from "./load-env";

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

/** Shared bootstrap for ops scripts (env + disconnect). */
export function runScript(main: () => Promise<void>) {
  loadEnv();
  main()
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}

/** Shared bootstrap for trial/ops scripts that act on one session. */
export function runSessionScript(main: (session: OpnameSession) => Promise<void>) {
  runScript(async () => main(await resolveSession()));
}

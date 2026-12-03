/**
 * Write the session workbook to ./out (interim OK while counting).
 *
 *   npx tsx scripts/export-session-xlsx.ts
 *   npx tsx scripts/export-session-xlsx.ts ses-3
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { buildWorkbook } from "@/lib/export-workbook";
import { runSessionScript } from "./session";

runSessionScript(async (session) => {
  const file = await buildWorkbook(session.id);
  if (!file) {
    throw new Error(`Workbook failed for ${session.id}`);
  }
  const dir = path.join(process.cwd(), "out");
  await mkdir(dir, { recursive: true });
  const target = path.join(dir, file.filename);
  await writeFile(target, file.buffer);
  console.log(`wrote ${target}`);
  console.log(`interim=${file.interim} total_selisih_nilai=${file.total}`);
});

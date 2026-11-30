"use client";

import { useSiapQuery } from "@/app/siap/query";
import { ReportRow, ReportTable, Td } from "@/app/siap/report-table";

export function KartuBoard({ id }: { id: string }) {
  const clashes = useSiapQuery<Array<{ nomor_kartu: string; pemakaian: number }>>(`/api/sessions/${id}/kartu-bentrok`);
  const rows = clashes.data ?? [];

  return (
    <>
      {rows.length === 0 ? <p className="mt-6 text-sm">Belum ada nomor yang bentrok.</p> : null}
      {rows.length > 0 ? (
        <ReportTable title="Bentrok" headers={["Nomor kartu", "HP yang memakai"]}>
          {rows.map((row) => (
            <ReportRow key={row.nomor_kartu}>
              <Td className="font-medium">{row.nomor_kartu}</Td>
              <Td>{row.pemakaian}</Td>
            </ReportRow>
          ))}
        </ReportTable>
      ) : null}
    </>
  );
}

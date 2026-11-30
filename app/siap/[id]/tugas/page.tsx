import { SiapSubpage } from "@/app/siap/pantau-shell";
import { SessionIdPage } from "@/app/siap/session-id";
import { TugasBoard } from "./board";

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <SessionIdPage params={params}>
      {(id) => (
        <SiapSubpage
          backHref={`/siap/${id}`}
          title="Bagi tugas"
          subtitle="Bagikan petugas per tag untuk hitung ke-1 dan hitung ke-2. Tag contoh yang masih ada tetap di daftar. Tugas hanya bisa diubah selama sesi masih draft."
        >
          <TugasBoard id={id} />
        </SiapSubpage>
      )}
    </SessionIdPage>
  );
}

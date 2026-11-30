import { SiapSubpage } from "@/app/siap/pantau-shell";
import { SessionIdPage } from "@/app/siap/session-id";
import { KartuBoard } from "./board";

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <SessionIdPage params={params}>
      {(id) => (
        <SiapSubpage
          backHref={`/siap/${id}/lorong`}
          title="Nomor kartu bentrok"
          subtitle="Nomor yang sama pada dua HP, atau pada hitung ke-1 dan hitung ke-2, tetap tersimpan. Daftar ini hanya menunjukkannya."
        >
          <KartuBoard id={id} />
        </SiapSubpage>
      )}
    </SessionIdPage>
  );
}

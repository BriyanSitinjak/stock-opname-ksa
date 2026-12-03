import { SiapSubpage } from "@/app/siap/pantau-shell";
import { SessionIdPage } from "@/app/siap/session-id";
import { LorongBoard } from "./board";

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <SessionIdPage params={params}>
      {(id) => (
        <SiapSubpage
          backHref={`/siap/${id}`}
          title="Bagi lorong"
          subtitle="Setiap lorong punya hitung ke-1 dan hitung ke-2, orangnya boleh berganti di lorong berikutnya. Gudang 16 hanya wajib Hitung ke-1; Hitung ke-2 di situ opsional. Lorong yang ditandai kosong tidak dibagikan. Bisa diubah selama sesi draft atau counting; petugas harus unduh ulang setelah perubahan."
        >
          <LorongBoard id={id} />
        </SiapSubpage>
      )}
    </SessionIdPage>
  );
}

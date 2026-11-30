"use client";

import { useSiapQuery } from "@/app/siap/query";
import { petugasOnly, type CounterCatalog, type CounterOption } from "@/app/siap/pass-select";

export function usePetugasCounters(): CounterOption[] {
  const catalog = useSiapQuery<CounterCatalog>("/api/setup/catalog");
  return petugasOnly(catalog.data?.counters ?? []);
}

export function PetugasLine({ counters }: { counters: Pick<CounterOption, "nama">[] }) {
  return (
    <p className="mt-3 text-sm">
      Petugas: {counters.length === 0 ? "belum ada." : counters.map((person) => person.nama).join(", ")}
    </p>
  );
}

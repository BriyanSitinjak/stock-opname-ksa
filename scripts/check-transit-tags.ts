import { prisma } from "@/lib/db";
import { floorAisles, isFloorPlace } from "@/lib/floor-plan";
import { runScript } from "./session";

runScript(async () => {
  const transit = await prisma.tag.findMany({
    where: {
      OR: [{ nomor: { startsWith: "Transit" } }, { nomor: { startsWith: "TRANSIT" } }],
      retiredAt: null,
    },
    select: { id: true, nomor: true },
    orderBy: { nomor: "asc" },
  });
  const floor = floorAisles()
    .flatMap((aisle) => aisle.placeLabels)
    .filter((label) => label.startsWith("Transit"));
  console.log("db", transit.map((row) => `${row.nomor} floor=${isFloorPlace(row.nomor)}`));
  console.log("floor", floor);
});

import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { resetDb, seed } from "../helpers";
import { listPeople } from "@/lib/people/service";
import { togetherPeople } from "@/lib/outfits/together";

const byName = (name: string) => db.person.findFirstOrThrow({ where: { name } });

describe("people keep one fixed order", () => {
  beforeEach(async () => { await resetDb(); await seed(); });

  it("two people who joined in the same moment stay in name order, whichever row the database stored last", async () => {
    const [avery, blake, casey] = await Promise.all([byName("Avery"), byName("Blake"), byName("Casey")]);
    // Same role, same joining moment: creation time alone cannot tell them apart.
    const moment = new Date("2026-01-01T12:00:00.000Z");
    await db.person.update({ where: { id: blake.id }, data: { createdAt: moment } });
    await db.person.update({ where: { id: avery.id }, data: { createdAt: moment } });
    // Touch the first one again so its row is the one the database stored last (an update writes a new row version).
    await db.person.update({ where: { id: avery.id }, data: { name: avery.name } });

    for (let round = 0; round < 5; round++) {
      expect((await listPeople()).map((p) => p.name).slice(0, 2)).toEqual(["Avery", "Blake"]);
      expect((await togetherPeople(casey)).map((p) => p.name)).toEqual(["Avery", "Blake", "Casey"]);
    }
  });
});

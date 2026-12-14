import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { resetDb, seed } from "../helpers";
import { FIXTURE_ADMIN_EMAIL } from "../fixtures/people-data";
import { saveSelfie } from "@/lib/checkins/service";

vi.mock("server-only", () => ({}));
// Claude is a spy here: the point is that everyone's selfie reaches the reader the same way.
const structured = vi.fn(async () => ({}));
vi.mock("@/lib/ai/claude", async (orig) => ({ ...(await orig<object>()), structured: (...a: unknown[]) => structured(...(a as [])), isMockAi: () => false }));

describe("check-in selfies are read the same for everyone (the owner's decision, 13 Dec 2026)", () => {
  beforeEach(async () => { await resetDb(); await seed(); process.env.MOCK_S3 = "true"; structured.mockClear(); });

  it("a minor's selfie is stored for the family and read by the AI exactly like an adult's", async () => {
    const sharp = (await import("sharp")).default;
    const photo = { data: await sharp({ create: { width: 16, height: 16, channels: 3, background: "#caa" } }).jpeg().toBuffer(), contentType: "image/jpeg" as const };
    const parent = await db.person.findUniqueOrThrow({ where: { email: FIXTURE_ADMIN_EMAIL } });
    const minor = await db.person.findFirstOrThrow({ where: { role: "minor" } });
    const viewer = { id: parent.id, role: parent.role } as never;
    const view = await saveSelfie(viewer, minor.id, "2026-12-13", photo);
    expect(view.selfieKey).toBeTruthy();
    expect(structured).toHaveBeenCalledTimes(1);
    await saveSelfie(viewer, parent.id, "2026-12-13", photo);
    expect(structured).toHaveBeenCalledTimes(2);
  });
});

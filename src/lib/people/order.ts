import type { Prisma } from "@/generated/prisma/client";

/**
 * The household in one fixed order, everywhere it is listed: by the moment each person joined, then by name, then by id.
 * Creation time alone is not enough: two people who joined in the same millisecond (the seed, an admin adding the family in
 * one go) have no defined order in the database and could swap places between two visits. The gates caught it on 14 Dec 2026.
 */
export const PEOPLE_ORDER: Prisma.PersonOrderByWithRelationInput[] = [{ createdAt: "asc" }, { name: "asc" }, { id: "asc" }];

/** The same order with the admins first, for the places that show the parents ahead of the rest. */
export const PEOPLE_ORDER_ADMINS_FIRST: Prisma.PersonOrderByWithRelationInput[] = [{ role: "asc" }, ...PEOPLE_ORDER];

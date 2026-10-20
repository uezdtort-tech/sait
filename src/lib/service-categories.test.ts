/**
 * Gate 19 (Batch 2): согласованность словаря категорий услуг.
 * SERVICE_CATEGORIES — источник чипов фильтров /services-shop; если slug
 * из справочника не входит в TS-тип ServiceCategory (или наоборот) —
 * фильтры и бейджи карточек расходятся с данными БД (баг витрины).
 */
import { describe, it, expect } from "vitest";
import { SERVICE_CATEGORIES, SERVICE_GROUPS } from "./mock-data-services";
import type { ServiceCategory } from "./types";

describe("SERVICE_CATEGORIES (Gate 19)", () => {
  it("каждый slug принадлежит типу ServiceCategory", () => {
    const typeSlugs: readonly string[] = [
      "fireworks_indoor", "fireworks_outdoor", "fireworks_stage",
      "balloons_helium", "balloons_composition", "balloons_arch", "balloons_release",
      "animator_clown", "animator_hero", "animator_show", "animator_facepaint", "animator_quest",
      "photographer", "videographer", "photobooth", "music", "host",
      "print_gingerbread", "print_sugar_paper", "print_rice_paper", "print_wafer_paper",
      "print_chocolate", "print_icing_sheet", "print_custom_cookie", "print_edible_stickers", "print_design",
      "masterclass", "trampoline", "kids_room",
      "florist_bouquets", "florist_wedding", "florist_table", "florist_photozone", "florist_arch", "florist_corporate",
      "catering", "catering_mobile_bar", "equipment_rental",
      "organization", "recreation", "wholesale",
      "other",
    ];
    for (const c of SERVICE_CATEGORIES) {
      expect(typeSlugs, `slug ${c.slug} отсутствует в типе ServiceCategory`).toContain(c.slug);
    }
  });

  it("slug уникальны, группы непустые и входят в SERVICE_GROUPS", () => {
    const slugs = SERVICE_CATEGORIES.map((c) => c.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const c of SERVICE_CATEGORIES) {
      expect(c.group.length).toBeGreaterThan(0);
      expect(SERVICE_GROUPS, `группа «${c.group}» (${c.slug}) не объявлена в SERVICE_GROUPS`).toContain(c.group);
    }
  });

  it("новые направления Gate 19 присутствуют (флористика, кейтеринг, event-услуги)", () => {
    const slugs = SERVICE_CATEGORIES.map((c) => c.slug);
    for (const s of [
      "florist_bouquets", "florist_wedding", "florist_table", "florist_photozone", "florist_arch", "florist_corporate",
      "catering", "catering_mobile_bar", "equipment_rental", "organization", "recreation", "wholesale", "photobooth",
    ]) {
      expect(slugs, `отсутствует slug ${s}`).toContain(s);
    }
    expect(SERVICE_GROUPS).toContain("Флористика");
    expect(SERVICE_GROUPS).toContain("Кейтеринг");
    expect(SERVICE_GROUPS).toContain("Event-услуги");
  });
});

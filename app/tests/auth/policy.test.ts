import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resolveCaller } from "@/auth/context";
import {
  assertCanAccessSession,
  assertCanAccessStudent,
  assertFaqAccess,
  canAccessStudent,
  canSeeInternalFaqs,
  filterFaqsForCaller,
  requireAuthorizedStudent,
} from "@/auth/policy";
import { createTempStore, type TempStoreFixture } from "../helpers/temp-store";

let fixture: TempStoreFixture;

beforeEach(async () => {
  fixture = await createTempStore();
});

afterEach(async () => {
  await fixture.cleanup();
});

describe("student access (BOLA)", () => {
  it("allows a teen to access only themselves", async () => {
    const ctx = await resolveCaller(fixture.store, "ST001", "teen");

    expect(canAccessStudent(ctx, "ST001")).toBe(true);
    expect(canAccessStudent(ctx, "ST002")).toBe(false);
  });

  it("allows a parent to access linked children only", async () => {
    const ctx = await resolveCaller(fixture.store, "P001", "parent");

    expect(canAccessStudent(ctx, "ST001")).toBe(true);
    expect(canAccessStudent(ctx, "ST002")).toBe(false);
  });

  it("allows a multi-child parent to access both linked children", async () => {
    const ctx = await resolveCaller(fixture.store, "P004", "parent");

    expect(canAccessStudent(ctx, "ST005")).toBe(true);
    expect(canAccessStudent(ctx, "ST006")).toBe(true);
    expect(canAccessStudent(ctx, "ST001")).toBe(false);
  });

  it("allows either parent of a shared student", async () => {
    const p006 = await resolveCaller(fixture.store, "P006", "parent");
    const p007 = await resolveCaller(fixture.store, "P007", "parent");

    expect(canAccessStudent(p006, "ST008")).toBe(true);
    expect(canAccessStudent(p007, "ST008")).toBe(true);
  });

  it("allows a coach to access assigned students only", async () => {
    const ctx = await resolveCaller(fixture.store, "C01", "coach");

    expect(canAccessStudent(ctx, "ST001")).toBe(true);
    expect(canAccessStudent(ctx, "ST003")).toBe(false);
  });

  it("is case-insensitive for student IDs", async () => {
    const ctx = await resolveCaller(fixture.store, "C02", "coach");

    expect(canAccessStudent(ctx, "st003")).toBe(true);
  });

  it("throws forbidden for an unauthorized existing student", async () => {
    const ctx = await resolveCaller(fixture.store, "P001", "parent");

    expect(() => assertCanAccessStudent(ctx, "ST002")).toThrowError(
      expect.objectContaining({
        code: "forbidden",
        message: "You are not allowed to access this student.",
      }),
    );
  });
});

describe("requireAuthorizedStudent", () => {
  it("returns the student when caller is authorized", async () => {
    const ctx = await resolveCaller(fixture.store, "ST001", "teen");
    const students = await fixture.store.getStudents();

    const student = requireAuthorizedStudent(ctx, students, "ST001");

    expect(student.student_id).toBe("ST001");
  });

  it("returns not_found for a missing student", async () => {
    const ctx = await resolveCaller(fixture.store, "P001", "parent");
    const students = await fixture.store.getStudents();

    expect(() => requireAuthorizedStudent(ctx, students, "ST999")).toThrowError(
      expect.objectContaining({ code: "not_found", message: "Student not found." }),
    );
  });

  it("returns forbidden (not not_found) for an existing but unauthorized student", async () => {
    const ctx = await resolveCaller(fixture.store, "P001", "parent");
    const students = await fixture.store.getStudents();

    expect(() => requireAuthorizedStudent(ctx, students, "ST002")).toThrowError(
      expect.objectContaining({ code: "forbidden" }),
    );
  });

  it("matches IDs case-insensitively", async () => {
    const ctx = await resolveCaller(fixture.store, "P003", "parent");
    const students = await fixture.store.getStudents();

    expect(requireAuthorizedStudent(ctx, students, "st003").student_id).toBe("ST003");
  });
});

describe("session access", () => {
  it("allows the owning student's parent to access a session", async () => {
    const ctx = await resolveCaller(fixture.store, "P014", "parent");
    const session = (await fixture.store.getSessions()).find((s) => s.session_id === "S005");

    expect(() => assertCanAccessSession(ctx, session!)).not.toThrow();
  });

  it("forbids another parent from accessing the session (BOLA)", async () => {
    const ctx = await resolveCaller(fixture.store, "P001", "parent");
    const session = (await fixture.store.getSessions()).find((s) => s.session_id === "S005");

    expect(() => assertCanAccessSession(ctx, session!)).toThrowError(
      expect.objectContaining({ code: "forbidden" }),
    );
  });

  it("forbids a teen from accessing another teen's session", async () => {
    const ctx = await resolveCaller(fixture.store, "ST001", "teen");
    const session = (await fixture.store.getSessions()).find((s) => s.session_id === "S005");

    expect(() => assertCanAccessSession(ctx, session!)).toThrowError(
      expect.objectContaining({ code: "forbidden" }),
    );
  });

  it("allows the assigned coach to access a session", async () => {
    const ctx = await resolveCaller(fixture.store, "C02", "coach");
    const session = (await fixture.store.getSessions()).find((s) => s.session_id === "S005");

    expect(() => assertCanAccessSession(ctx, session!)).not.toThrow();
  });
});

describe("FAQ audience filtering (field-level / data leakage)", () => {
  it("hides internal FAQs from teens", async () => {
    const ctx = await resolveCaller(fixture.store, "ST001", "teen");
    const faqs = await fixture.store.getFaqs();
    const visible = filterFaqsForCaller(ctx, faqs);

    expect(visible.some((faq) => faq.audience === "internal")).toBe(false);
    expect(visible.some((faq) => faq.faq_id === "F020")).toBe(false);
    expect(visible.some((faq) => faq.faq_id === "F021")).toBe(false);
  });

  it("hides internal FAQs from parents", async () => {
    const ctx = await resolveCaller(fixture.store, "P001", "parent");
    const faqs = await fixture.store.getFaqs();

    expect(filterFaqsForCaller(ctx, faqs).some((faq) => faq.audience === "internal")).toBe(
      false,
    );
  });

  it("allows coaches to see internal FAQs", async () => {
    const ctx = await resolveCaller(fixture.store, "C01", "coach");
    const faqs = await fixture.store.getFaqs();
    const visible = filterFaqsForCaller(ctx, faqs);

    expect(canSeeInternalFaqs(ctx)).toBe(true);
    expect(visible.some((faq) => faq.faq_id === "F020")).toBe(true);
    expect(visible.some((faq) => faq.faq_id === "F021")).toBe(true);
  });

  it("still includes all-audience FAQs for coaches", async () => {
    const ctx = await resolveCaller(fixture.store, "C01", "coach");
    const visible = filterFaqsForCaller(ctx, await fixture.store.getFaqs());

    expect(visible.some((faq) => faq.faq_id === "F004")).toBe(true);
  });

  it("allows explicit access to an audience-visible FAQ", async () => {
    const coach = await resolveCaller(fixture.store, "C01", "coach");
    const teen = await resolveCaller(fixture.store, "ST001", "teen");
    const faqs = await fixture.store.getFaqs();
    const publicFaq = faqs.find((faq) => faq.audience === "all");
    const internalFaq = faqs.find((faq) => faq.audience === "internal");
    if (!publicFaq || !internalFaq) {
      throw new Error("expected both FAQ audiences in fixtures");
    }

    expect(() => assertFaqAccess(teen, publicFaq)).not.toThrow();
    expect(() => assertFaqAccess(coach, internalFaq)).not.toThrow();
  });

  it("drops unknown audience values for coaches and teens", async () => {
    const coach = await resolveCaller(fixture.store, "C01", "coach");
    const teen = await resolveCaller(fixture.store, "ST001", "teen");
    const faqs = await fixture.store.getFaqs();
    const unknown = { ...faqs[0], audience: "restricted" as never };

    expect(filterFaqsForCaller(coach, [...faqs, unknown])).not.toContainEqual(
      unknown,
    );
    expect(filterFaqsForCaller(teen, [...faqs, unknown])).not.toContainEqual(
      unknown,
    );
    expect(() => assertFaqAccess(coach, unknown)).toThrowError(
      expect.objectContaining({
        code: "forbidden",
        message: "You are not allowed to access this FAQ.",
      }),
    );
    expect(() => assertFaqAccess(teen, unknown)).toThrowError(
      expect.objectContaining({ code: "forbidden" }),
    );
  });
});

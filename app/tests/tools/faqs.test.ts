import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resolveCaller } from "@/auth/context";
import type { Role, ToolName } from "@/domain/types";
import { parseArgs } from "@/schemas/parse";
import { rankFaqs } from "@/tools/handlers/faqs";
import { getTool } from "@/tools/registry";
import { sampleCall } from "../fixtures/sample-calls";
import { createTempStore, type TempStoreFixture } from "../helpers/temp-store";

let fixture: TempStoreFixture;

beforeEach(async () => {
  fixture = await createTempStore();
});

afterEach(async () => {
  await fixture.cleanup();
});

async function callTool(
  tool: ToolName,
  callerId: string,
  role: Role,
  args: Record<string, unknown>,
): Promise<{ results: Record<string, unknown>[] }> {
  const auth = await resolveCaller(fixture.store, callerId, role);
  const definition = getTool(tool);
  const parsed = parseArgs(definition.argsSchema, args);
  return (await definition.handler(parsed as never, {
    store: fixture.store,
    auth,
  })) as { results: Record<string, unknown>[] };
}

function ids(results: { results: Record<string, unknown>[] }): string[] {
  return results.results.map((result) => result.faq_id as string);
}

describe("search_faqs relevance", () => {
  it("returns F004 first for the canonical sample query", async () => {
    const call = sampleCall("search_faqs");
    const result = await callTool(
      call.tool,
      call.request.caller_id,
      call.request.role,
      call.request.args,
    );

    expect(result.results[0]).toEqual(
      (call.response.data as { results: unknown[] }).results[0],
    );
  });

  it("ranks F017 above the conflicting older F002", async () => {
    const result = await callTool("search_faqs", "ST004", "teen", {
      query: "how do i reschedule a session",
    });
    const ranked = ids(result);

    expect(ranked).toContain("F017");
    expect(ranked).toContain("F002");
    expect(ranked.indexOf("F017")).toBeLessThan(ranked.indexOf("F002"));
  });

  it("ranks F018 above the conflicting older F003", async () => {
    const result = await callTool("search_faqs", "P001", "parent", {
      query: "what is the refund policy",
    });
    const ranked = ids(result);

    expect(ranked.indexOf("F018")).toBeLessThan(ranked.indexOf("F003"));
  });

  it("returns an empty list when no FAQ is relevant", async () => {
    const result = await callTool("search_faqs", "ST004", "teen", {
      query: "quantum cryptography certification",
    });

    expect(result.results).toEqual([]);
  });

  it("does not let stopword-only queries return guessed answers", async () => {
    const result = await callTool("search_faqs", "ST004", "teen", {
      query: "how what is the",
    });

    expect(result.results).toEqual([]);
  });

  it("is deterministic across repeated calls", async () => {
    const args = { query: "mentor session" };
    const first = await callTool("search_faqs", "ST004", "teen", args);
    const second = await callTool("search_faqs", "ST004", "teen", args);

    expect(second).toEqual(first);
  });
});

describe("search_faqs audience isolation", () => {
  it("hides internal FAQs from teens", async () => {
    const result = await callTool("search_faqs", "ST004", "teen", {
      query: "retention discount escalation sla",
    });

    expect(ids(result)).not.toContain("F020");
    expect(ids(result)).not.toContain("F021");
  });

  it("hides internal FAQs from parents", async () => {
    const result = await callTool("search_faqs", "P001", "parent", {
      query: "retention discount escalation sla",
    });

    expect(ids(result)).not.toContain("F020");
    expect(ids(result)).not.toContain("F021");
  });

  it("allows coaches to see internal FAQs when relevant", async () => {
    const result = await callTool("search_faqs", "C01", "coach", {
      query: "retention discount escalation sla",
    });

    expect(ids(result)).toContain("F020");
    expect(ids(result)).toContain("F021");
  });

  it("projects only contract fields (no category or audience)", async () => {
    const result = await callTool("search_faqs", "C01", "coach", {
      query: "escalation sla",
    });

    for (const entry of result.results) {
      expect(Object.keys(entry).sort()).toEqual([
        "answer",
        "faq_id",
        "question",
        "updated_at",
      ]);
    }
  });

  it("rejects an empty query and an unknown caller as invalid_request", async () => {
    await expect(
      callTool("search_faqs", "ST004", "teen", { query: "   " }),
    ).rejects.toMatchObject({ code: "invalid_request" });
    await expect(
      callTool("search_faqs", "ST999", "teen", { query: "refund" }),
    ).rejects.toMatchObject({ code: "invalid_request" });
  });
});

describe("rankFaqs ordering rules", () => {
  it("breaks equal scores by updated_at descending, then faq_id ascending", async () => {
    const faqs = await fixture.store.getFaqs();
    const ranked = rankFaqs(faqs, "refund policy");

    expect(ranked[0].faq.faq_id).toBe("F018");
    expect(ranked[1].faq.faq_id).toBe("F003");
    expect(ranked[0].score).toBe(ranked[1].score);
  });

  it("sorts higher relevance ahead of newer but less relevant entries", async () => {
    const faqs = await fixture.store.getFaqs();
    const ranked = rankFaqs(faqs, "how long is a mentor session");

    expect(ranked[0].faq.faq_id).toBe("F004");
    expect(ranked[0].score).toBeGreaterThan(ranked[1].score);
  });
});

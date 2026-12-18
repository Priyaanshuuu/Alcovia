import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resolveCaller } from "@/auth/context";
import type { Faq, Role, ToolName } from "@/domain/types";
import { parseArgs } from "@/schemas/parse";
import { rankFaqs, STOP_WORDS, tokenize } from "@/tools/handlers/faqs";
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

    expect(result).toEqual(call.response.data);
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
    const retention = await callTool("search_faqs", "C01", "coach", {
      query: "retention discount",
    });
    const escalation = await callTool("search_faqs", "C01", "coach", {
      query: "escalation sla",
    });

    expect(ids(retention)).toContain("F020");
    expect(ids(escalation)).toContain("F021");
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
    const faqs = [
      {
        faq_id: "NEW_WEAK",
        question: "mentor session policy",
        answer: "Session length is 45 minutes.",
        category: "sessions",
        updated_at: "2026-12-01",
        audience: "all" as const,
      },
      {
        faq_id: "OLD_STRONG",
        question: "mentor session length",
        answer: "45 minutes.",
        category: "sessions",
        updated_at: "2026-01-01",
        audience: "all" as const,
      },
    ];
    const ranked = rankFaqs(faqs, "mentor session length");

    expect(ranked.map((entry) => entry.faq.faq_id)).toEqual(["OLD_STRONG", "NEW_WEAK"]);
    expect(ranked[0].score).toBeGreaterThan(ranked[1].score);
  });
});

describe("rankFaqs scoring rules", () => {
  function makeFaq(
    faqId: string,
    question: string,
    answer: string,
    category = "general",
  ): Faq {
    return {
      faq_id: faqId,
      question,
      answer,
      category,
      updated_at: "2026-01-01",
      audience: "all",
    };
  }

  it("does not count stop words toward the match threshold", () => {
    const ranked = rankFaqs([makeFaq("HIT", "alpha only", "")], "the alpha");

    expect(ranked.map((entry) => entry.faq.faq_id)).toEqual(["HIT"]);
  });

  it("uses an exact stop-word allowlist", () => {
    expect([...STOP_WORDS].sort()).toEqual(
      [
        "a", "an", "the", "is", "are", "was", "were", "do", "does", "did",
        "how", "what", "when", "where", "why", "who", "i", "my", "we", "our",
        "to", "of", "for", "in", "on", "at", "and", "or", "can", "be",
      ].sort(),
    );
  });

  it("returns no tokens for input without alphanumerics", () => {
    expect(tokenize("!!! ...")).toEqual([]);
    expect(rankFaqs([makeFaq("ANY", "anything", "")], "!!! ...")).toEqual([]);
  });

  it("requires every meaningful query term", () => {
    const ranked = rankFaqs(
      [
        makeFaq("PARTIAL", "alpha only", ""),
        makeFaq("MAJORITY", "alpha beta", ""),
        makeFaq("FULL", "alpha beta gamma", ""),
      ],
      "alpha beta gamma",
    );

    expect(ranked.map((entry) => entry.faq.faq_id)).toEqual(["FULL"]);
  });

  it("scores token coverage, exact phrase, and question hits explicitly", () => {
    const ranked = rankFaqs(
      [
        makeFaq("PHRASE", "alpha beta", "unrelated"),
        makeFaq("TOKENS", "beta alpha", "gamma"),
      ],
      "alpha beta",
    );
    const byId = new Map(ranked.map((entry) => [entry.faq.faq_id, entry.score]));

    expect(byId.get("PHRASE")).toBe(27);
    expect(byId.get("TOKENS")).toBe(22);
  });

  it("does not boost a phrase that is only present out of order", () => {
    const ranked = rankFaqs([makeFaq("TOKENS", "beta alpha", "gamma")], "alpha beta");

    expect(ranked[0].score).toBe(22);
  });

  it("does not award question-hit points to answer-only matches", () => {
    const ranked = rankFaqs(
      [makeFaq("ANSWER", "unrelated", "alpha beta")],
      "alpha beta",
    );

    expect(ranked[0].score).toBe(25);
  });
});

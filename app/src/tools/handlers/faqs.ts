import type { z } from "zod";
import { filterFaqsForCaller } from "@/auth/policy";
import type { Faq } from "@/domain/types";
import { normalizeText } from "@/services/ids";
import { projectFaq } from "@/services/projection";
import type { searchFaqsArgs } from "@/schemas/tools";
import type { ToolExecutionContext } from "../types";

/** Common question words carry no search signal and must not dominate ranking. */
const STOP_WORDS = new Set([
  "a", "an", "the", "is", "are", "was", "were", "do", "does", "did",
  "how", "what", "when", "where", "why", "who", "i", "my", "we", "our",
  "to", "of", "for", "in", "on", "at", "and", "or", "can", "be",
]);

function tokenize(value: string): string[] {
  return value.toLowerCase().match(/[a-z0-9]+/g) ?? [];
}

interface RankedFaq {
  faq: Faq;
  score: number;
}

/** Deterministic relevance: token coverage, exact-phrase boost, then recency/ID. */
export function rankFaqs(faqs: Faq[], query: string): RankedFaq[] {
  const meaningful = tokenize(query).filter((token) => !STOP_WORDS.has(token));
  if (meaningful.length === 0) {
    return [];
  }

  // Require at least half of the meaningful terms so generic single-word
  // overlaps cannot flood results. At least one term is always required.
  const threshold = Math.max(1, Math.ceil(meaningful.length / 2));
  const phrase = normalizeText(query);

  const ranked: RankedFaq[] = [];
  for (const faq of faqs) {
    const question = tokenize(faq.question);
    const answer = tokenize(faq.answer);
    const category = tokenize(faq.category);

    let matched = 0;
    let inQuestion = 0;
    for (const token of meaningful) {
      const questionHit = question.includes(token);
      const anyHit =
        questionHit || answer.includes(token) || category.includes(token);
      if (questionHit) inQuestion += 1;
      if (anyHit) matched += 1;
    }
    if (matched < threshold) continue;

    const haystack = normalizeText(
      `${faq.question} ${faq.answer} ${faq.category}`,
    );
    const score = matched * 10 + (haystack.includes(phrase) ? 5 : 0) + inQuestion;
    ranked.push({ faq, score });
  }

  return ranked.sort(
    (a, b) =>
      b.score - a.score ||
      b.faq.updated_at.localeCompare(a.faq.updated_at) ||
      a.faq.faq_id.localeCompare(b.faq.faq_id),
  );
}

/** Audience filtering happens first, so internal FAQs can never be scored or returned. */
export async function searchFaqsHandler(
  args: z.output<typeof searchFaqsArgs>,
  { auth, store }: ToolExecutionContext,
): Promise<{ results: ReturnType<typeof projectFaq>[] }> {
  const visible = filterFaqsForCaller(auth, await store.getFaqs());
  const results = rankFaqs(visible, args.query).map(({ faq }) => projectFaq(faq));
  return { results };
}

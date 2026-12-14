import { Router } from "express";
import { requireAuth } from "../auth.js";
import type { SessionUser } from "../auth.js";
import { FAQS } from "../faqs.js";
import type { Faq } from "../faqs.js";

const router = Router();
router.use(requireAuth);

interface ChatMsg {
  role: "user" | "assistant";
  content: string;
}

const NO_MATCH =
  'I\'m not sure about that one. You can browse the Help Center, or tap "Message an admin" below so a person can reply to you.';

const STOPWORDS = new Set([
  "how", "the", "can", "you", "your", "what", "why", "does", "for", "and",
  "are", "with", "this", "that", "from", "have", "get", "will", "yet",
]);

const FAQ_TEXT = FAQS.map((f) => `Q: ${f.question}\nA: ${f.answer}`).join("\n\n");

const SYSTEM_PROMPT = `You are the customer service assistant for ISMS (Isulan Student Marketplace and Second-Hand Hub), a student marketplace for students in Isulan, Sultan Kudarat, Philippines.

Rules:
- Answer using only the facts below. Never invent features, prices, dates, or policies.
- Be brief: 2 to 4 short sentences, friendly and in plain language. If the student writes in Filipino or Taglish, reply the same way.
- If you do not know the answer, or the question is about one specific account, order, or seller, say you cannot check that and tell them to use Account > Message an admin.
- Never ask for passwords, card numbers, or other private details.
- Features marked as still being rolled out may not be available yet.

Facts:
${FAQ_TEXT}`;

/* ---------- Simple per-user rate limit (20 messages per 10 minutes) ---------- */

const WINDOW_MS = 10 * 60 * 1000;
const MAX_MESSAGES = 20;
const recent = new Map<number, number[]>();

function allowChat(userId: number): boolean {
  const now = Date.now();
  const list = (recent.get(userId) ?? []).filter((t) => now - t < WINDOW_MS);
  if (list.length >= MAX_MESSAGES) {
    recent.set(userId, list);
    return false;
  }
  list.push(now);
  recent.set(userId, list);
  return true;
}

/* ---------- Input checking ---------- */

function cleanMessages(input: unknown): ChatMsg[] | null {
  if (!Array.isArray(input)) return null;
  const out: ChatMsg[] = [];
  for (const item of input.slice(-10)) {
    const m = (item ?? {}) as { role?: unknown; content?: unknown };
    const role = m.role;
    if ((role !== "user" && role !== "assistant") || typeof m.content !== "string") return null;
    const content = m.content.trim().slice(0, 1000);
    if (!content) return null;
    out.push({ role, content });
  }
  while (out.length > 0 && out[0]?.role !== "user") out.shift();
  if (out.length === 0 || out[out.length - 1]?.role !== "user") return null;
  return out;
}

/* ---------- Answer without AI: match the question to the FAQs ---------- */

function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOPWORDS.has(w));
}

function bestFaq(question: string): Faq | null {
  const asked = new Set(words(question));
  const lower = question.toLowerCase();
  let best: Faq | null = null;
  let bestScore = 0;
  for (const faq of FAQS) {
    let score = 0;
    for (const k of faq.keywords) if (lower.includes(k)) score += 2;
    for (const w of words(faq.question)) if (asked.has(w)) score += 1;
    if (score > bestScore) {
      best = faq;
      bestScore = score;
    }
  }
  return bestScore >= 2 ? best : null;
}

function faqReply(question: string): string {
  if (/^(hi|hello|hey|kumusta|good (morning|afternoon|evening))\b/i.test(question.trim())) {
    return "Hi! How can I help you today?";
  }
  return bestFaq(question)?.answer ?? NO_MATCH;
}

/* ---------- Answer with Claude (only when ANTHROPIC_API_KEY is set) ---------- */

async function askClaude(messages: ChatMsg[]): Promise<string | null> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      signal: controller.signal,
      headers: {
        "content-type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: process.env.ANTHROPIC_MODEL ?? "claude-haiku-5-5",
        max_tokens: 400,
        system: SYSTEM_PROMPT,
        messages,
      }),
    });
    if (!r.ok) {
      console.error("Claude API error", r.status, await r.text().catch(() => ""));
      return null;
    }
    const data = (await r.json()) as { content?: { type: string; text?: string }[] };
    const text = (data.content ?? [])
      .filter((b) => b.type === "text")
      .map((b) => b.text ?? "")
      .join("")
      .trim();
    return text || null;
  } catch (err) {
    console.error("Claude request failed:", err instanceof Error ? err.message : err);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/* ---------- Routes ---------- */

router.get("/faqs", (_req, res) => {
  res.json(
    FAQS.map(({ id, category, question, answer }) => ({ id, category, question, answer }))
  );
});

router.post("/chat", async (req, res) => {
  const user = res.locals.user as SessionUser;
  const body = (req.body ?? {}) as { messages?: unknown };

  const messages = cleanMessages(body.messages);
  if (!messages) {
    res.status(400).json({ message: "Please type a message." });
    return;
  }
  if (!allowChat(user.id)) {
    res.status(429).json({ message: "You are sending messages too fast. Please wait a few minutes." });
    return;
  }

  const lastQuestion = messages[messages.length - 1]?.content ?? "";
  const aiReply = await askClaude(messages);
  res.json({ reply: aiReply ?? faqReply(lastQuestion), source: aiReply ? "ai" : "faq" });
});

export default router;
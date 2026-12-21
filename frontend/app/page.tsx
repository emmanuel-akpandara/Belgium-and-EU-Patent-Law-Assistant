"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/* ---------------------------------------------------------------
   Config
---------------------------------------------------------------- */
const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:8000";

const SUGGESTIONS = [
  "What are the requirements for patentability under the EPC?",
  "How long does a European patent last?",
  "What cannot be patented under Article 53 EPC?",
  "How is a patent enforced in Belgium under Book XI?",
];

// Friendly names for the documents the backend returns
const DOCUMENT_LABELS: Record<string, string> = {
  EPO_Guidelines: "EPO Guidelines",
  EPC: "European Patent Convention",
  Book_XI_Patents: "Belgian Code – Book XI",
};

/* ---------------------------------------------------------------
   Types
---------------------------------------------------------------- */
type Source = { document: string; page: number };

type Message =
  | { id: string; role: "user"; text: string }
  | {
      id: string;
      role: "assistant";
      text: string;
      sources: Source[];
      error?: boolean;
    };

/* ---------------------------------------------------------------
   Page
---------------------------------------------------------------- */
export default function Home() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  async function ask(question: string) {
    const q = question.trim();
    if (!q || loading) return;

    setMessages((m) => [...m, { id: crypto.randomUUID(), role: "user", text: q }]);
    setInput("");
    setLoading(true);

    try {
      const res = await fetch(`${API_URL}/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setMessages((m) => [
        ...m,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          text: data.answer || "No answer was returned.",
          sources: data.sources || [],
        },
      ]);
    } catch (err) {
      console.error(err);
      setMessages((m) => [
        ...m,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          text: "I couldn't reach the assistant. Check that the backend is running on " + API_URL + ".",
          sources: [],
          error: true,
        },
      ]);
    } finally {
      setLoading(false);
      inputRef.current?.focus();
    }
  }

  const empty = messages.length === 0;

  return (
    <div className="eu-backdrop flex min-h-screen flex-col">
      <Header onClear={() => setMessages([])} canClear={!empty && !loading} />

      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 sm:px-6">
        {empty ? (
          <Welcome onPick={ask} />
        ) : (
          <div className="flex flex-col gap-6 py-8">
            {messages.map((m) =>
              m.role === "user" ? (
                <UserBubble key={m.id} text={m.text} />
              ) : (
                <AssistantCard key={m.id} message={m} />
              )
            )}
            {loading && <Thinking />}
            <div ref={bottomRef} />
          </div>
        )}
      </main>

      <Composer
        value={input}
        onChange={setInput}
        onSubmit={() => ask(input)}
        loading={loading}
        inputRef={inputRef}
      />
    </div>
  );
}

/* ---------------------------------------------------------------
   Header
---------------------------------------------------------------- */
function Header({ onClear, canClear }: { onClear: () => void; canClear: boolean }) {
  return (
    <header className="sticky top-0 z-20 border-b border-border bg-surface/85 backdrop-blur">
      {/* EU flag stripe */}
      <div className="h-1 w-full bg-gradient-to-r from-eu-blue via-eu-blue to-eu-yellow" />
      <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3 sm:px-6">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.svg" alt="" className="h-10 w-10" />
        <div className="leading-tight">
          <div className="text-base font-semibold tracking-tight">Patent Law Assistant</div>
          <div className="text-xs text-muted">Belgium &amp; European Union</div>
        </div>

        <div className="ml-auto flex items-center gap-2">
          {canClear && (
            <button
              onClick={onClear}
              className="rounded-lg border border-border px-3 py-1.5 text-sm text-muted transition hover:bg-surface-muted hover:text-foreground"
            >
              New chat
            </button>
          )}
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}

function ThemeToggle() {
  // The current theme lives on <html class="dark">; CSS decides which icon shows.
  function toggle() {
    const next = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem("theme", next ? "dark" : "light");
    } catch {}
  }

  return (
    <button
      onClick={toggle}
      aria-label="Toggle light and dark theme"
      title="Toggle theme"
      className="grid h-9 w-9 place-items-center rounded-lg border border-border text-muted transition hover:bg-surface-muted hover:text-foreground"
    >
      {/* Sun: shown in dark mode */}
      <svg viewBox="0 0 24 24" className="hidden h-5 w-5 dark:block" fill="none" stroke="currentColor" strokeWidth="1.8">
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" strokeLinecap="round" />
      </svg>
      {/* Moon: shown in light mode */}
      <svg viewBox="0 0 24 24" className="block h-5 w-5 dark:hidden" fill="none" stroke="currentColor" strokeWidth="1.8">
        <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" strokeLinejoin="round" />
      </svg>
    </button>
  );
}

/* ---------------------------------------------------------------
   Empty state
---------------------------------------------------------------- */
function Welcome({ onPick }: { onPick: (q: string) => void }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center py-12 text-center fade-up">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo.svg" alt="" className="mb-6 h-20 w-20 drop-shadow-md" />
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
        Your guide to European patent law
      </h1>
      <p className="mt-3 max-w-xl text-muted">
        Ask about the European Patent Convention, the EPO Guidelines for Examination
        and Book XI of the Belgian Code of Economic Law. Every answer cites its sources.
      </p>

      <div className="mt-6 flex flex-wrap justify-center gap-2 text-xs">
        {Object.values(DOCUMENT_LABELS).map((d) => (
          <span key={d} className="rounded-full border border-border bg-surface px-3 py-1 text-muted">
            {d}
          </span>
        ))}
      </div>

      <div className="mt-10 grid w-full gap-3 sm:grid-cols-2">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            onClick={() => onPick(s)}
            className="group rounded-xl border border-border bg-surface p-4 text-left text-sm shadow-sm transition hover:-translate-y-0.5 hover:border-eu-blue hover:shadow-md dark:hover:border-eu-yellow"
          >
            <span className="text-foreground">{s}</span>
            <span className="mt-2 block text-xs text-muted group-hover:text-accent">Ask this →</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------
   Messages
---------------------------------------------------------------- */
function UserBubble({ text }: { text: string }) {
  return (
    <div className="flex justify-end fade-up">
      <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-user-bubble px-4 py-3 text-user-bubble-foreground shadow-sm">
        {text}
      </div>
    </div>
  );
}

function AssistantCard({
  message,
}: {
  message: Extract<Message, { role: "assistant" }>;
}) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(message.text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {}
  }

  return (
    <div className="flex gap-3 fade-up">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo.svg" alt="" className="mt-1 h-8 w-8 shrink-0" />
      <div
        className={`min-w-0 flex-1 rounded-2xl rounded-tl-md border bg-surface p-5 shadow-sm ${
          message.error ? "border-red-300 dark:border-red-900" : "border-border"
        }`}
      >
        <div className={message.error ? "text-red-700 dark:text-red-300" : ""}>
          <FormattedAnswer text={message.text} />
        </div>

        {message.sources.length > 0 && <SourceList sources={message.sources} />}

        {!message.error && (
          <div className="mt-4 flex justify-end">
            <button onClick={copy} className="text-xs text-muted transition hover:text-foreground">
              {copied ? "Copied ✓" : "Copy answer"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function Thinking() {
  return (
    <div className="flex gap-3 fade-up">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo.svg" alt="" className="mt-1 h-8 w-8 shrink-0" />
      <div className="flex items-center gap-3 rounded-2xl rounded-tl-md border border-border bg-surface px-5 py-4 shadow-sm">
        <div className="flex gap-1">
          <span className="typing-dot h-2 w-2 rounded-full bg-eu-blue dark:bg-eu-yellow" />
          <span className="typing-dot h-2 w-2 rounded-full bg-eu-blue dark:bg-eu-yellow" />
          <span className="typing-dot h-2 w-2 rounded-full bg-eu-blue dark:bg-eu-yellow" />
        </div>
        <span className="text-sm text-muted">Searching the legal texts…</span>
      </div>
    </div>
  );
}

/* Groups sources by document, removes duplicates, sorts pages */
function SourceList({ sources }: { sources: Source[] }) {
  const grouped = new Map<string, number[]>();
  for (const s of sources) {
    const pages = grouped.get(s.document) ?? [];
    if (!pages.includes(s.page)) pages.push(s.page);
    grouped.set(s.document, pages);
  }

  return (
    <div className="mt-5 border-t border-border pt-4">
      <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">Sources</div>
      <div className="flex flex-col gap-2">
        {[...grouped.entries()].map(([doc, pages]) => (
          <div key={doc} className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-sm font-medium">
              <svg viewBox="0 0 24 24" className="h-4 w-4 text-eu-blue dark:text-eu-yellow" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M6 3h9l4 4v14H6z" strokeLinejoin="round" />
                <path d="M15 3v4h4M9 12h7M9 16h7" strokeLinecap="round" />
              </svg>
              {DOCUMENT_LABELS[doc] ?? doc.replaceAll("_", " ")}
            </span>
            {pages
              .sort((a, b) => a - b)
              .map((p) => (
                <span
                  key={p}
                  className="rounded-md bg-surface-muted px-2 py-0.5 font-mono text-xs text-muted"
                >
                  p. {p}
                </span>
              ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------
   Light formatting of the model's answer:
   paragraphs, numbered lists, bullet lists, **bold**, headings
---------------------------------------------------------------- */
function FormattedAnswer({ text }: { text: string }) {
  const lines = text.split("\n");
  const blocks: ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;

  const flush = () => {
    if (!list) return;
    const items = list.items.map((it, i) => <li key={i}>{inline(it)}</li>);
    blocks.push(
      list.ordered ? (
        <ol key={blocks.length} className="my-2 list-decimal space-y-1 pl-6 marker:font-semibold marker:text-eu-blue dark:marker:text-eu-yellow">
          {items}
        </ol>
      ) : (
        <ul key={blocks.length} className="my-2 list-disc space-y-1 pl-6 marker:text-eu-blue dark:marker:text-eu-yellow">
          {items}
        </ul>
      )
    );
    list = null;
  };

  for (const raw of lines) {
    const line = raw.trim();
    const ordered = line.match(/^\d+[.)]\s+(.*)/);
    const bullet = line.match(/^[-*•]\s+(.*)/);
    const heading = line.match(/^#{1,4}\s+(.*)/);

    if (ordered || bullet) {
      const isOrdered = !!ordered;
      if (!list || list.ordered !== isOrdered) {
        flush();
        list = { ordered: isOrdered, items: [] };
      }
      list.items.push((ordered ?? bullet)![1]);
      continue;
    }

    flush();
    if (!line) continue;
    if (heading) {
      blocks.push(
        <h3 key={blocks.length} className="mt-3 mb-1 font-semibold">
          {inline(heading[1])}
        </h3>
      );
    } else {
      blocks.push(
        <p key={blocks.length} className="my-2 leading-relaxed first:mt-0">
          {inline(line)}
        </p>
      );
    }
  }
  flush();

  return <div className="text-[15px] leading-relaxed">{blocks}</div>;
}

function inline(s: string): ReactNode[] {
  return s.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") ? (
      <strong key={i} className="font-semibold">
        {part.slice(2, -2)}
      </strong>
    ) : (
      part
    )
  );
}

/* ---------------------------------------------------------------
   Input
---------------------------------------------------------------- */
function Composer({
  value,
  onChange,
  onSubmit,
  loading,
  inputRef,
}: {
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  loading: boolean;
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
}) {
  return (
    <div className="sticky bottom-0 z-10 bg-gradient-to-t from-background via-background to-transparent pt-6">
      <div className="mx-auto max-w-3xl px-4 pb-4 sm:px-6">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit();
          }}
          className="flex items-end gap-2 rounded-2xl border border-border bg-surface p-2 shadow-lg transition focus-within:border-eu-blue dark:focus-within:border-eu-yellow"
        >
          <textarea
            ref={inputRef}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                onSubmit();
              }
            }}
            rows={1}
            placeholder="Ask about EU or Belgian patent law…"
            className="max-h-40 min-h-[44px] flex-1 resize-none bg-transparent px-3 py-2.5 text-[15px] outline-none placeholder:text-muted"
          />
          <button
            type="submit"
            disabled={loading || !value.trim()}
            aria-label="Send question"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-accent text-accent-foreground transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </form>
        <p className="mt-2 text-center text-[11px] text-muted">
          Answers are generated from the EPC, EPO Guidelines and Belgian Book XI. This is not legal advice.
        </p>
      </div>
    </div>
  );
}

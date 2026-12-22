"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";

/* ---------------------------------------------------------------
   Config
   Set NEXT_PUBLIC_API_URL in frontend/.env.local, e.g.
   NEXT_PUBLIC_API_URL=https://3mzzy-belgium-and-eu-patent-law-assistant.hf.space
   Without it the local backend is used.
---------------------------------------------------------------- */
const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:8000").replace(/\/+$/, "");
const KEY_STORAGE = "openai_key";
const MIN_LEN = 3;
const MAX_LEN = 600;

const SUGGESTIONS = [
  "What are the requirements for patentability under the EPC?",
  "How long does a European patent last?",
  "What cannot be patented under Article 53 EPC?",
  "How is a patent enforced in Belgium under Book XI?",
];

type DocId = "EPC" | "EPO_Guidelines" | "Book_XI_Patents";

const DOCUMENTS: { id: DocId; label: string; short: string }[] = [
  { id: "EPC", label: "European Patent Convention", short: "EPC" },
  { id: "EPO_Guidelines", label: "EPO Guidelines", short: "EPO Guidelines" },
  { id: "Book_XI_Patents", label: "Belgian Code – Book XI", short: "Book XI" },
];

const docLabel = (id: string) =>
  DOCUMENTS.find((d) => d.id === id)?.label ?? id.replaceAll("_", " ");

/* ---------------------------------------------------------------
   Types (match the API contract)
---------------------------------------------------------------- */
type Source = { document: string; page: number; score?: number; excerpt?: string };

type AssistantMessage = {
  id: string;
  role: "assistant";
  text: string;
  sources: Source[];
  model?: string;
  filter: DocId | null;
  status: "streaming" | "done" | "error";
};

type Message = { id: string; role: "user"; text: string } | AssistantMessage;

/* ---------------------------------------------------------------
   Helpers
---------------------------------------------------------------- */
async function errorMessage(res: Response): Promise<string> {
  if (res.status === 429)
    return "You've reached the free limit (8 questions per minute, 30 per day). Wait a moment, or add your own OpenAI key with the key button at the top.";
  if (res.status === 422) return `Questions must be between ${MIN_LEN} and ${MAX_LEN} characters.`;
  if (res.status === 404 || res.status === 405)
    return "The assistant's API isn't available at this address right now.";
  try {
    const body = await res.json();
    if (body?.detail && typeof body.detail === "string") return `Server error: ${body.detail}`;
  } catch {}
  return `The server returned an error (${res.status}).`;
}

/* ---------------------------------------------------------------
   Page
---------------------------------------------------------------- */
export default function Home() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [filter, setFilter] = useState<DocId | null>(null);
  const [loading, setLoading] = useState(false);
  const [apiKey, setApiKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Load the user's own key (kept only in this browser)
  useEffect(() => {
    try {
      const saved = localStorage.getItem(KEY_STORAGE);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (saved) setApiKey(saved);
    } catch {}
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  function saveKey(k: string) {
    setApiKey(k);
    try {
      if (k) localStorage.setItem(KEY_STORAGE, k);
      else localStorage.removeItem(KEY_STORAGE);
    } catch {}
  }

  function update(id: string, fn: (m: AssistantMessage) => AssistantMessage) {
    setMessages((all) => all.map((m) => (m.id === id && m.role === "assistant" ? fn(m) : m)));
  }

  async function ask(question: string) {
    const q = question.trim();
    if (q.length < MIN_LEN || q.length > MAX_LEN || loading) return;

    const answerId = crypto.randomUUID();
    setMessages((m) => [
      ...m,
      { id: crypto.randomUUID(), role: "user", text: q },
      { id: answerId, role: "assistant", text: "", sources: [], filter, status: "streaming" },
    ]);
    setInput("");
    setLoading(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (apiKey.trim()) headers["X-OpenAI-Key"] = apiKey.trim();

      const res = await fetch(`${API_URL}/ask/stream`, {
        method: "POST",
        headers,
        body: JSON.stringify({ question: q, document_filter: filter }),
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        const msg = await errorMessage(res);
        update(answerId, (m) => ({ ...m, text: msg, status: "error" }));
        return;
      }

      // Read Server-Sent Events: "data: {...}\n\n"
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let finished = false;

      while (!finished) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let sep;
        while ((sep = buffer.indexOf("\n\n")) !== -1) {
          const event = buffer.slice(0, sep);
          buffer = buffer.slice(sep + 2);

          for (const line of event.split("\n")) {
            if (!line.startsWith("data:")) continue;
            const data = line.slice(5).trim();
            if (data === "[DONE]") {
              finished = true;
              break;
            }
            let payload: { type?: string; content?: string; sources?: Source[]; model_used?: string };
            try {
              payload = JSON.parse(data);
            } catch {
              continue;
            }
            if (payload.type === "sources") {
              update(answerId, (m) => ({
                ...m,
                sources: payload.sources ?? [],
                model: payload.model_used,
              }));
            } else if (payload.type === "token" && payload.content) {
              update(answerId, (m) => ({ ...m, text: m.text + payload.content }));
            } else if (payload.type === "error") {
              update(answerId, (m) => ({
                ...m,
                text:
                  (m.text ? m.text + "\n\n" : "") +
                  "Something went wrong while generating the answer: " +
                  (payload.content ?? "unknown error"),
                status: "error",
              }));
            }
          }
        }
      }

      update(answerId, (m) =>
        m.status === "error"
          ? m
          : { ...m, status: "done", text: m.text || "No answer was returned." }
      );
    } catch (err) {
      if ((err as Error).name === "AbortError") {
        update(answerId, (m) => ({ ...m, status: "done", text: m.text || "Stopped." }));
      } else {
        console.error(err);
        update(answerId, (m) => ({
          ...m,
          text: `I couldn't reach the assistant at ${API_URL}. Check that the backend is running.`,
          status: "error",
        }));
      }
    } finally {
      abortRef.current = null;
      setLoading(false);
      inputRef.current?.focus();
    }
  }

  const empty = messages.length === 0;

  return (
    <div className="eu-backdrop flex min-h-screen flex-col">
      <Header
        onClear={() => setMessages([])}
        canClear={!empty && !loading}
        hasKey={!!apiKey}
        onKey={() => setShowKey(true)}
      />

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
            <div ref={bottomRef} className="scroll-mb-52" />
          </div>
        )}
      </main>

      <Composer
        value={input}
        onChange={setInput}
        onSubmit={() => ask(input)}
        onStop={() => abortRef.current?.abort()}
        loading={loading}
        inputRef={inputRef}
        filter={filter}
        onFilter={setFilter}
      />

      {showKey && <KeyDialog value={apiKey} onSave={saveKey} onClose={() => setShowKey(false)} />}
    </div>
  );
}

/* ---------------------------------------------------------------
   Logo, drawn inline so it never depends on a separate image request
---------------------------------------------------------------- */
function Logo({ className = "" }: { className?: string }) {
  const id = useId();
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1a47b8" />
          <stop offset="1" stopColor="#002277" />
        </linearGradient>
      </defs>
      <path d="M32 3 L56 11 V29 C56 44.5 46 55.5 32 61 C18 55.5 8 44.5 8 29 V11 Z" fill={`url(#${id})`} stroke="#FFCC00" strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M32.00,13.40 L32.50,14.81 L34.00,14.85 L32.81,15.76 L33.23,17.20 L32.00,16.35 L30.77,17.20 L31.19,15.76 L30.00,14.85 L31.50,14.81Z M39.75,15.48 L40.25,16.89 L41.75,16.93 L40.56,17.84 L40.98,19.28 L39.75,18.43 L38.52,19.28 L38.94,17.84 L37.75,16.93 L39.25,16.89Z M45.42,21.15 L45.92,22.56 L47.42,22.60 L46.23,23.51 L46.66,24.95 L45.42,24.10 L44.19,24.95 L44.61,23.51 L43.43,22.60 L44.92,22.56Z M47.50,28.90 L48.00,30.31 L49.50,30.35 L48.31,31.26 L48.73,32.70 L47.50,31.85 L46.27,32.70 L46.69,31.26 L45.50,30.35 L47.00,30.31Z M45.42,36.65 L45.92,38.06 L47.42,38.10 L46.23,39.01 L46.66,40.45 L45.42,39.60 L44.19,40.45 L44.61,39.01 L43.43,38.10 L44.92,38.06Z M39.75,42.32 L40.25,43.74 L41.75,43.77 L40.56,44.69 L40.98,46.12 L39.75,45.27 L38.52,46.12 L38.94,44.69 L37.75,43.77 L39.25,43.74Z M32.00,44.40 L32.50,45.81 L34.00,45.85 L32.81,46.76 L33.23,48.20 L32.00,47.35 L30.77,48.20 L31.19,46.76 L30.00,45.85 L31.50,45.81Z M24.25,42.32 L24.75,43.74 L26.25,43.77 L25.06,44.69 L25.48,46.12 L24.25,45.27 L23.02,46.12 L23.44,44.69 L22.25,43.77 L23.75,43.74Z M18.58,36.65 L19.08,38.06 L20.57,38.10 L19.39,39.01 L19.81,40.45 L18.58,39.60 L17.34,40.45 L17.77,39.01 L16.58,38.10 L18.08,38.06Z M16.50,28.90 L17.00,30.31 L18.50,30.35 L17.31,31.26 L17.73,32.70 L16.50,31.85 L15.27,32.70 L15.69,31.26 L14.50,30.35 L16.00,30.31Z M18.58,21.15 L19.08,22.56 L20.57,22.60 L19.39,23.51 L19.81,24.95 L18.58,24.10 L17.34,24.95 L17.77,23.51 L16.58,22.60 L18.08,22.56Z M24.25,15.48 L24.75,16.89 L26.25,16.93 L25.06,17.84 L25.48,19.28 L24.25,18.43 L23.02,19.28 L23.44,17.84 L22.25,16.93 L23.75,16.89Z" fill="#FFCC00" />
      <circle cx="32" cy="31" r="9.2" fill="none" stroke="#ffffff" strokeWidth="1.8" />
      <path d="M29 36.5 V25.5 H33.2 C35.6 25.5 37 26.9 37 29 C37 31.1 35.6 32.5 33.2 32.5 H29" fill="none" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/* ---------------------------------------------------------------
   Header
---------------------------------------------------------------- */
function Header({
  onClear,
  canClear,
  hasKey,
  onKey,
}: {
  onClear: () => void;
  canClear: boolean;
  hasKey: boolean;
  onKey: () => void;
}) {
  return (
    <header className="sticky top-0 z-20 border-b border-border bg-surface/85 backdrop-blur">
      <div className="h-1 w-full bg-gradient-to-r from-eu-blue via-eu-blue to-eu-yellow" />
      <div className="mx-auto flex max-w-5xl items-center gap-2 px-3 py-3 sm:gap-3 sm:px-6">
        <Logo className="h-9 w-9 shrink-0 sm:h-10 sm:w-10" />
        <div className="min-w-0 leading-tight">
          <div className="truncate text-base font-semibold tracking-tight">Patent Law Assistant</div>
          <div className="truncate text-xs text-muted">Belgium &amp; European Union</div>
        </div>

        <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
          {canClear && (
            <button
              onClick={onClear}
              className="whitespace-nowrap rounded-lg border border-border px-2.5 py-1.5 text-sm text-muted transition hover:bg-surface-muted hover:text-foreground sm:px-3"
            >
              New chat
            </button>
          )}
          <button
            onClick={onKey}
            aria-label="Your OpenAI key"
            title={hasKey ? "Using your OpenAI key" : "Use your own OpenAI key"}
            className={`relative grid h-9 w-9 place-items-center rounded-lg border transition hover:bg-surface-muted ${
              hasKey ? "border-eu-blue text-eu-blue dark:border-eu-yellow dark:text-eu-yellow" : "border-border text-muted hover:text-foreground"
            }`}
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8">
              <circle cx="8" cy="15" r="4" />
              <path d="M10.8 12.2 20 3m-3 3 3 3m-6 0 2 2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            {hasKey && <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-eu-yellow ring-2 ring-surface" />}
          </button>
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
      <svg viewBox="0 0 24 24" className="hidden h-5 w-5 dark:block" fill="none" stroke="currentColor" strokeWidth="1.8">
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" strokeLinecap="round" />
      </svg>
      <svg viewBox="0 0 24 24" className="block h-5 w-5 dark:hidden" fill="none" stroke="currentColor" strokeWidth="1.8">
        <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" strokeLinejoin="round" />
      </svg>
    </button>
  );
}

/* ---------------------------------------------------------------
   Own-key dialog (BYOK)
---------------------------------------------------------------- */
function KeyDialog({
  value,
  onSave,
  onClose,
}: {
  value: string;
  onSave: (k: string) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(value);

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 shadow-xl fade-up"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-lg font-semibold">Use your own OpenAI key</h2>
        <p className="mt-2 text-sm text-muted">
          Without a key, answers come from a free model with a limit of 30 questions a day. With your own
          key, answers use GPT-4o mini and there is no limit. The key is stored only in this browser and
          sent only to the assistant&apos;s API.
        </p>
        <input
          type="password"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="sk-..."
          autoComplete="off"
          className="mt-4 w-full rounded-lg border border-border bg-background px-3 py-2 font-mono text-sm outline-none focus:border-eu-blue dark:focus:border-eu-yellow"
        />
        <div className="mt-5 flex justify-between gap-2">
          <button
            onClick={() => {
              onSave("");
              onClose();
            }}
            disabled={!value}
            className="rounded-lg px-3 py-2 text-sm text-muted transition hover:text-foreground disabled:opacity-40"
          >
            Remove key
          </button>
          <div className="flex gap-2">
            <button
              onClick={onClose}
              className="rounded-lg border border-border px-4 py-2 text-sm transition hover:bg-surface-muted"
            >
              Cancel
            </button>
            <button
              onClick={() => {
                onSave(draft.trim());
                onClose();
              }}
              className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-foreground transition hover:opacity-90"
            >
              Save
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------
   Empty state
---------------------------------------------------------------- */
function Welcome({ onPick }: { onPick: (q: string) => void }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center py-12 text-center fade-up">
      <Logo className="mb-6 h-20 w-20 drop-shadow-md" />
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
        Your guide to European patent law
      </h1>
      <p className="mt-3 max-w-xl text-muted">
        Ask about the European Patent Convention, the EPO Guidelines for Examination
        and Book XI of the Belgian Code of Economic Law. Every answer cites its sources.
      </p>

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

function AssistantCard({ message }: { message: AssistantMessage }) {
  const [copied, setCopied] = useState(false);
  const waiting = message.status === "streaming" && !message.text;
  const isError = message.status === "error";

  async function copy() {
    try {
      await navigator.clipboard.writeText(message.text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {}
  }

  return (
    <div className="flex gap-3 fade-up">
      <Logo className="mt-1 h-8 w-8 shrink-0" />
      <div
        className={`min-w-0 flex-1 rounded-2xl rounded-tl-md border bg-surface p-5 shadow-sm ${
          isError ? "border-red-300 dark:border-red-900" : "border-border"
        }`}
      >
        {message.filter && (
          <div className="mb-3 inline-flex items-center gap-1 rounded-full bg-surface-muted px-2.5 py-0.5 text-xs text-muted">
            Searched only: {docLabel(message.filter)}
          </div>
        )}

        {waiting ? (
          <div className="flex items-center gap-3">
            <div className="flex gap-1">
              <span className="typing-dot h-2 w-2 rounded-full bg-eu-blue dark:bg-eu-yellow" />
              <span className="typing-dot h-2 w-2 rounded-full bg-eu-blue dark:bg-eu-yellow" />
              <span className="typing-dot h-2 w-2 rounded-full bg-eu-blue dark:bg-eu-yellow" />
            </div>
            <span className="text-sm text-muted">
              {message.sources.length ? "Writing the answer…" : "Searching the legal texts…"}
            </span>
          </div>
        ) : (
          <div className={isError ? "text-red-700 dark:text-red-300" : ""}>
            <FormattedAnswer text={message.text} />
            {message.status === "streaming" && (
              <span className="ml-0.5 inline-block h-4 w-1.5 animate-pulse rounded-sm bg-eu-blue align-middle dark:bg-eu-yellow" />
            )}
          </div>
        )}

        {message.sources.length > 0 && <SourceList sources={message.sources} />}

        {message.status === "done" && (
          <div className="mt-4 flex items-center justify-between gap-3">
            <span className="text-[11px] text-muted">
              {message.model && !message.model.startsWith("none") ? `Model: ${message.model}` : ""}
            </span>
            <button onClick={copy} className="text-xs text-muted transition hover:text-foreground">
              {copied ? "Copied ✓" : "Copy answer"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/* Sources grouped by document; click a page to read the excerpt */
function SourceList({ sources }: { sources: Source[] }) {
  const [open, setOpen] = useState<string | null>(null);

  const grouped = new Map<string, Source[]>();
  for (const s of sources) {
    const list = grouped.get(s.document) ?? [];
    if (!list.some((x) => x.page === s.page)) list.push(s);
    grouped.set(s.document, list);
  }
  const openSource = sources.find((s) => `${s.document}:${s.page}` === open);

  return (
    <div className="mt-5 border-t border-border pt-4">
      <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">
        Sources <span className="font-normal normal-case tracking-normal">· click a page to see the excerpt</span>
      </div>
      <div className="flex flex-col gap-2">
        {[...grouped.entries()].map(([doc, list]) => (
          <div key={doc} className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-sm font-medium">
              <svg viewBox="0 0 24 24" className="h-4 w-4 text-eu-blue dark:text-eu-yellow" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M6 3h9l4 4v14H6z" strokeLinejoin="round" />
                <path d="M15 3v4h4M9 12h7M9 16h7" strokeLinecap="round" />
              </svg>
              {docLabel(doc)}
            </span>
            {list
              .sort((a, b) => a.page - b.page)
              .map((s) => {
                const key = `${s.document}:${s.page}`;
                const active = open === key;
                return (
                  <button
                    key={key}
                    onClick={() => setOpen(active ? null : key)}
                    disabled={!s.excerpt}
                    className={`rounded-md px-2 py-0.5 font-mono text-xs transition ${
                      active
                        ? "bg-eu-blue text-white dark:bg-eu-yellow dark:text-eu-blue-deep"
                        : "bg-surface-muted text-muted hover:text-foreground"
                    } disabled:cursor-default`}
                  >
                    p. {s.page}
                  </button>
                );
              })}
          </div>
        ))}
      </div>

      {openSource?.excerpt && (
        <blockquote className="mt-3 rounded-lg border-l-4 border-eu-blue bg-surface-muted px-4 py-3 text-sm leading-relaxed text-foreground fade-up dark:border-eu-yellow">
          <div className="mb-1 text-xs font-medium text-muted">
            {docLabel(openSource.document)} · page {openSource.page}
          </div>
          “{openSource.excerpt}”
        </blockquote>
      )}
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
   Input with document filter
---------------------------------------------------------------- */
function Composer({
  value,
  onChange,
  onSubmit,
  onStop,
  loading,
  inputRef,
  filter,
  onFilter,
}: {
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  onStop: () => void;
  loading: boolean;
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  filter: DocId | null;
  onFilter: (f: DocId | null) => void;
}) {
  const len = value.trim().length;
  const tooShort = len > 0 && len < MIN_LEN;
  const nearLimit = value.length > MAX_LEN - 100;

  const chip = (active: boolean) =>
    `shrink-0 whitespace-nowrap rounded-full border px-3 py-1 text-xs transition ${
      active
        ? "border-eu-blue bg-eu-blue text-white dark:border-eu-yellow dark:bg-eu-yellow dark:text-eu-blue-deep"
        : "border-border bg-surface text-muted hover:text-foreground"
    }`;

  return (
    <div className="sticky bottom-0 z-10">
      <div className="pointer-events-none h-6 bg-gradient-to-t from-background to-transparent" />
      <div className="bg-background">
      <div className="mx-auto max-w-3xl px-4 pb-4 sm:px-6">
        <div className="-mx-4 mb-2 flex items-center gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
          <span className="mr-1 shrink-0 text-xs text-muted">Search in:</span>
          <button className={chip(filter === null)} onClick={() => onFilter(null)}>
            All
          </button>
          {DOCUMENTS.map((d) => (
            <button key={d.id} className={chip(filter === d.id)} onClick={() => onFilter(d.id)} title={d.label}>
              {d.short}
            </button>
          ))}
        </div>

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
            maxLength={MAX_LEN}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                onSubmit();
              }
            }}
            rows={1}
            placeholder="Ask a patent law question…"
            className="max-h-40 min-h-[44px] flex-1 resize-none bg-transparent px-3 py-2.5 text-[15px] outline-none placeholder:text-muted"
          />
          {loading ? (
            <button
              type="button"
              onClick={onStop}
              aria-label="Stop answer"
              title="Stop"
              className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-accent text-accent-foreground transition hover:opacity-90"
            >
              <span className="h-3.5 w-3.5 rounded-sm bg-current" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={len < MIN_LEN}
              aria-label="Send question"
              className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-accent text-accent-foreground transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          )}
        </form>
        <p className="mt-2 text-center text-[11px] text-muted">
          {tooShort ? (
            <>Questions need at least {MIN_LEN} characters.</>
          ) : nearLimit ? (
            <>
              {value.length} / {MAX_LEN} characters
            </>
          ) : (
            <>Answers are generated from the EPC, EPO Guidelines and Belgian Book XI. This is not legal advice.</>
          )}
        </p>
      </div>
      </div>
    </div>
  );
}

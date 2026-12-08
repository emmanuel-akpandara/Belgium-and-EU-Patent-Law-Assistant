"use client";

import { useState } from "react";

type Source = {
  document: string;
  page: number;
};

export default function Home() {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [sources, setSources] = useState<Source[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function askQuestion() {
    if (!question.trim()) return;

    setLoading(true);
    setError("");
    setAnswer("");
    setSources([]);

    try {
      const response = await fetch("http://127.0.0.1:8000/ask", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          question: question,
        }),
      });

      if (!response.ok) {
        throw new Error("Failed to get an answer.");
      }

      const data = await response.json();

      setAnswer(data.answer || "");
      setSources(data.sources || []);
    } catch (err) {
      setError("Something went wrong while contacting the API.");
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-gray-50 p-8">
      <div className="mx-auto max-w-4xl">
        <h1 className="mb-2 text-4xl font-bold">
          Belgium & EU Patent Law Assistant
        </h1>

        <p className="mb-8 text-gray-600">
          Ask questions about EPC, EPO Guidelines, and Belgian patent law.
        </p>

        <div className="rounded-lg bg-white p-6 shadow">
          <textarea
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Example: What are the requirements for patentability under the EPC?"
            className="min-h-[120px] w-full rounded border p-3 outline-none focus:ring-2 focus:ring-blue-500"
          />

          <button
            onClick={askQuestion}
            disabled={loading}
            className="mt-4 rounded bg-blue-600 px-6 py-3 font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-gray-400"
          >
            {loading ? "Generating..." : "Ask Question"}
          </button>
        </div>

        {error && (
          <div className="mt-6 rounded bg-red-100 p-4 text-red-700">
            {error}
          </div>
        )}

        {answer && (
          <div className="mt-8 rounded-lg bg-white p-6 shadow">
            <h2 className="mb-4 text-2xl font-semibold">Answer</h2>

            <div className="whitespace-pre-wrap text-gray-800">
              {answer}
            </div>
          </div>
        )}

        {sources.length > 0 && (
          <div className="mt-8 rounded-lg bg-white p-6 shadow">
            <h2 className="mb-4 text-2xl font-semibold">Sources</h2>

            <div className="space-y-3">
              {sources.map((source, index) => (
                <div
                  key={index}
                  className="rounded border p-3"
                >
                  <div>
                    <strong>Document:</strong> {source.document}
                  </div>

                  <div>
                    <strong>Page:</strong> {source.page}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
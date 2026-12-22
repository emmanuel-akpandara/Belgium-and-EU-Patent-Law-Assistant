import os
import json
from typing import Generator
from dotenv import load_dotenv
from openai import OpenAI

load_dotenv()

DEFAULT_GROQ_KEY = os.getenv("GROQ_API_KEY")

SYSTEM_PROMPT = """You are an expert European and Belgian Patent Law assistant.
Answer the user's question strictly using ONLY the provided legal context excerpts from:
- Book XI of the Belgian Code of Economic Law (Book_XI_Patents)
- The European Patent Convention (EPC)
- The Guidelines for Examination in the European Patent Office (EPO Guidelines)

Rules:
1. Cite specific Articles, Rules, or Guideline sections mentioned in the context when applicable.
2. If the provided context does not contain enough information to answer the question reliably, explicitly state: "The provided patent law documents do not contain sufficient information to answer this question."
3. Do not rely on outside legal assumptions or fabricate provisions.
4. Keep explanations clear, structured, and concise."""


def _get_llm_client(custom_openai_key: str | None = None) -> tuple[OpenAI, str]:
    if custom_openai_key and custom_openai_key.strip():
        client = OpenAI(api_key=custom_openai_key.strip())
        return client, "gpt-4o-mini"

    if not DEFAULT_GROQ_KEY:
        raise ValueError("GROQ_API_KEY not found in environment and no custom OpenAI key provided.")

    client = OpenAI(
        base_url="https://api.groq.com/openai/v1",
        api_key=DEFAULT_GROQ_KEY
    )
    return client, "llama-3.3-70b-versatile"



def format_sources(chunks: list[dict]) -> list[dict]:
    """
    Deduplicates citations by (document, page) and preserves the highest-scoring
    excerpt snippet for frontend preview cards.
    """
    seen = {}
    for chunk in chunks:
        doc = chunk["metadata"]["document"]
        page = chunk["metadata"]["page"]
        key = (doc, page)

        if key not in seen:
            snippet = chunk["text"].strip().replace("\n", " ")
            if len(snippet) > 220:
                snippet = snippet[:217] + "..."

            seen[key] = {
                "document": doc,
                "page": page,
                "score": round(chunk.get("score", 0.0), 3),
                "excerpt": snippet
            }

    return list(seen.values())


def _build_messages(question: str, chunks: list[dict]) -> list[dict]:
    formatted_context = []
    for chunk in chunks:
        doc = chunk["metadata"]["document"]
        page = chunk["metadata"]["page"]
        formatted_context.append(f"[Source: {doc}, Page {page}]\n{chunk['text']}")

    context_block = "\n\n---\n\n".join(formatted_context)

    return [
        {"role": "system", "content": SYSTEM_PROMPT},
        {
            "role": "user",
            "content": f"Context:\n{context_block}\n\nQuestion:\n{question}"
        }
    ]


def generate_answer(
    question: str,
    retrieval: dict,
    custom_openai_key: str | None = None
) -> dict:
    """Standard synchronous generation returning answer + deduplicated sources."""
    chunks = retrieval.get("chunks", [])
    is_confident = retrieval.get("confident", False)

    if not chunks or not is_confident:
        return {
            "answer": "I could not find relevant provisions in the Belgian or European patent law documents to answer this question reliably.",
            "sources": [],
            "model_used": "none (confidence guardrail triggered)"
        }

    client, model_name = _get_llm_client(custom_openai_key)
    messages = _build_messages(question, chunks)

    response = client.chat.completions.create(
        model=model_name,
        messages=messages,
        temperature=0.1,
        max_tokens=700
    )

    return {
        "answer": response.choices[0].message.content,
        "sources": format_sources(chunks),
        "model_used": model_name
    }


def stream_answer(
    question: str,
    retrieval: dict,
    custom_openai_key: str | None = None
) -> Generator[str, None, None]:
    """
    Server-Sent Events (SSE) generator for real-time token streaming to Next.js.
    First yields sources metadata, then streams text tokens, catches mid-stream
    errors cleanly, and always finishes with [DONE].
    """
    chunks = retrieval.get("chunks", [])
    is_confident = retrieval.get("confident", False)

    if not chunks or not is_confident:
        fallback = {
            "type": "sources",
            "sources": [],
            "model_used": "none (confidence guardrail triggered)"
        }
        yield f"data: {json.dumps(fallback)}\n\n"
        yield f"data: {json.dumps({'type': 'token', 'content': 'I could not find relevant provisions in the Belgian or European patent law documents to answer this question reliably.'})}\n\n"
        yield "data: [DONE]\n\n"
        return

    try:
        client, model_name = _get_llm_client(custom_openai_key)
        sources = format_sources(chunks)

        # 1. Send citations & model metadata immediately so UI renders source badges right away
        yield f"data: {json.dumps({'type': 'sources', 'sources': sources, 'model_used': model_name})}\n\n"

        # 2. Stream LLM tokens in real time
        messages = _build_messages(question, chunks)
        stream = client.chat.completions.create(
            model=model_name,
            messages=messages,
            temperature=0.1,
            max_tokens=700,
            stream=True
        )

        for chunk in stream:
            delta = chunk.choices[0].delta.content
            if delta:
                yield f"data: {json.dumps({'type': 'token', 'content': delta})}\n\n"

    except Exception as e:
        yield f"data: {json.dumps({'type': 'error', 'content': str(e)})}\n\n"

    finally:
        yield "data: [DONE]\n\n"

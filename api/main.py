import os
from typing import Literal
from fastapi import FastAPI, Request, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.util import get_remote_address
from slowapi.errors import RateLimitExceeded

from rag.retrieve import retrieve
from rag.generate import generate_answer, stream_answer

# 1. Rate Limiter Setup (Exempts users who supply their own OpenAI key)
def _rate_limit_key(request: Request) -> str:
    custom_key = request.headers.get("X-OpenAI-Key")
    if custom_key and custom_key.strip():
        return f"byok:{custom_key[:10]}"
    return get_remote_address(request)

def _is_byok(request: Request) -> bool:
    custom_key = request.headers.get("X-OpenAI-Key")
    return bool(custom_key and custom_key.strip())

limiter = Limiter(key_func=_rate_limit_key)

app = FastAPI(
    title="Belgian & European Patent Law RAG API",
    description="Hybrid BM25 + Vector Search with Cross-Encoder Reranking over Book XI, EPC, and EPO Guidelines.",
    version="2.0.0"
)

app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

# 2. CORS Configuration (Supports Localhost + Deployed Next.js Vercel URL)
FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:3000")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        FRONTEND_URL,
    ],
    allow_origin_regex=r"https://.*\.vercel\.app",  # Allows Vercel preview deployments
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# 3. Request Schema
class QuestionRequest(BaseModel):
    question: str = Field(..., min_length=3, max_length=600)
    document_filter: Literal["EPC", "EPO_Guidelines", "Book_XI_Patents"] | None = None


# 4. Health Check Endpoint (Required for Cloud Hosting & Monitoring)
@app.get("/health")
def health_check():
    return {"status": "healthy", "service": "patent-law-rag"}


# 5. Standard JSON Endpoint
@app.post("/ask")
@limiter.limit("8/minute;30/day", exempt_when=_is_byok)
def ask(
    request: Request,
    data: QuestionRequest,
    x_openai_key: str | None = Header(default=None)
):
    try:
        retrieval = retrieve(
            question=data.question,
            top_k=5,
            document_filter=data.document_filter
        )
        result = generate_answer(
            question=data.question,
            retrieval=retrieval,
            custom_openai_key=x_openai_key
        )
        return result
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# 6. Streaming Endpoint (SSE for Next.js Real-Time UI)
@app.post("/ask/stream")
@limiter.limit("8/minute;30/day", exempt_when=_is_byok)
def ask_stream(
    request: Request,
    data: QuestionRequest,
    x_openai_key: str | None = Header(default=None)
):
    try:
        retrieval = retrieve(
            question=data.question,
            top_k=5,
            document_filter=data.document_filter
        )
        return StreamingResponse(
            stream_answer(
                question=data.question,
                retrieval=retrieval,
                custom_openai_key=x_openai_key
            ),
            media_type="text/event-stream"
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

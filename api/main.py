from fastapi import FastAPI
from pydantic import BaseModel
from fastapi.middleware.cors import CORSMiddleware #Talking to front end
from rag.retrieve import retrieve
from rag.generate import generate_answer

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class Question(BaseModel):
    question: str

@app.post("/ask")
def ask(data: Question):

    docs = retrieve(data.question)

    answer = generate_answer(
        data.question,
        docs
    )

    sources = []

    for item in docs["metadatas"][0]:
        sources.append({
            "document": item["document"],
            "page": item["page"]
        })

    return {
        "answer": answer,
        "sources": sources
    }
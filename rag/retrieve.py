import chromadb
import re
from rank_bm25 import BM25Okapi
from sentence_transformers import SentenceTransformer, CrossEncoder

embed_model = SentenceTransformer("all-MiniLM-L6-v2")
reranker = CrossEncoder("cross-encoder/ms-marco-MiniLM-L-6-v2")

client = chromadb.PersistentClient(path="./vectorstore/db")
collection = client.get_collection("patent_law")

_all_data = collection.get(include=["documents","metadatas"])
ALL_DOCS = _all_data["docuemnts"]
ALL_METAS = _all_data["metadatas"]
ALL_IDS = _all_data["ids"]

def _tokenize(text: str) -> list[str]:
    return re.findall(r"\w+", text.lower())
bm25_index = BM25Okapi([_tokenize(doc) for doc in ALL_DOCS])

def retrieve(
    question: str,
    top_k: int = 5,
    document_filter: str | None = None,
    min_score: float = -2.0
    ) -> dict:
    """
    Two-stage retrieval:
    * Hybrid candidate search
    * Cross-Encoder neural reranking + confidence check

    """
    candidates = {}

    query_embedding = embed_model.encode(question).tolist()
    where_clause = {"document":document_filter} if document_filter else None

  
    vector_results = collection.query(
        query_embeddings=[query_embedding],
        n_results=15,
        where = where_clause
    )
    if vector_results["ids"] and vector_results["ids"][0]:
        for idx, doc_id in enumerate(vector_results["ids"][0]):
            candidates[doc_id] = {
                "id":doc_id,
                "text": vector_results["documents"][0][idx],
                "metadata": vector_results["metadatas"][0][idx],
            }


    tokenized_query = _tokenize(question)
    bm25_scores = bm25_index.get_scores(tokenized_query)

    top_bm25_indices = sorted(
        range(len(bm25_scores)),
        key=lambda i: bm25_scores[i],
        reverse=True
    )[:15]

    for i in top_bm25_indices:
        if bm25_scores[i] <=0:
            continue
        meta = ALL_METAS[i]
        if document_filter and meta.get("document") != document_filter:
            continue
        doc_id = ALL_IDS[i]
        if doc_id not in candidates:
            candidates[doc_id] = {
                "id":doc_id,
                "text":ALL_DOCS[i],
                "metadata":meta,
            }
    candidate_list = list(candidates.values())
    if not candidate_list:
        return {"chunks":[],"confident":False,"top_score":None}

    pairs = [[question, item["text"]] for item in candidate_list]
    scores = reranker.predict(pairs)

    for item, score in zip(candidate_list, scores):
        item["score"] = float(score)

    reranked = sorted(candidate_list, key=lambda x: x["score"], reverse=True)[:top_k]
    top_score = reranked[0]["score"]

    is_confident = top_score >= min_score

    return {
        "chunks": reranked,
        "confident": is_confident,
        "top_score": round(top_score,3)
    }
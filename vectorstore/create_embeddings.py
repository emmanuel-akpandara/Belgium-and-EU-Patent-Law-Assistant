import json
import chromadb
from sentence_transformers import SentenceTransformer

model = SentenceTransformer("all-MiniLM-L6-v2")

client = chromadb.PersistentClient(path="./vectorstore/db")

collection = client.get_or_create_collection(
    "patent_law"
)

with open("Data/chunks/chunks.json", "r", encoding="utf-8") as f:
    chunks = json.load(f)

for chunk in chunks:
    embedding = model.encode(chunk["text"]).tolist()

    collection.add(
        ids=[chunk["id"]],
        embeddings=[embedding],
        documents=[chunk["text"]],
        metadatas=[{
            "document": chunk["document"],
            "page": chunk["page"]
        }]
    )

print("Index created")
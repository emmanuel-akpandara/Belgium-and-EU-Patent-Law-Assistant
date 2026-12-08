import json
from pathlib import Path
from langchain_text_splitters import RecursiveCharacterTextSplitter

INPUT_FILE = Path("Data/Processed/documents.json")
OUTPUT_FILE = Path("Data/chunks/chunks.json")

with open(INPUT_FILE, "r", encoding="utf-8") as f:
    pages = json.load(f)

splitter = RecursiveCharacterTextSplitter(
    chunk_size=1000,
    chunk_overlap=200
)

chunks = []

for page in pages:
    texts = splitter.split_text(page["text"])

    for idx, chunk in enumerate(texts):
        chunks.append({
            "id": f"{page['document']}_{page['page']}_{idx}",
            "document": page["document"],
            "page": page["page"],
            "text": chunk
        })

with open(OUTPUT_FILE, "w", encoding="utf-8") as f:
    json.dump(chunks, f, indent=2, ensure_ascii=False)

print(f"Created {len(chunks)} chunks")
from pathlib import Path
from pypdf import PdfReader
import json

RAW_DIR = Path("Data/raw")
OUTPUT_DIR = Path("Data/Processed")

OUTPUT_DIR.mkdir(exist_ok=True)

documents = []

for pdf_file in RAW_DIR.glob("*.pdf"):
    reader = PdfReader(pdf_file)

    for page_num, page in enumerate(reader.pages):
        text = page.extract_text()

        documents.append({
            "document": pdf_file.stem,
            "page": page_num + 1,
            "text": text
        })

with open(OUTPUT_DIR / "documents.json", "w", encoding="utf-8") as f:
    json.dump(documents, f, indent=2, ensure_ascii=False)

print(f"Processed {len(documents)} pages")
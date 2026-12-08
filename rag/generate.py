import os
from dotenv import load_dotenv
from openai import OpenAI
load_dotenv()


api_key = os.getenv("OPENAI_API_KEY")

if not api_key:
    raise ValueError("OPENAI_API_KEY not found")

client = OpenAI(api_key=api_key)


def generate_answer(question, retrieval):

    context = "\n\n".join(
        retrieval["documents"][0]
    )

    prompt = f"""
You are a patent law assistant.

Only answer from the supplied context.

Context:
{context}

Question:
{question}
"""

    response = client.chat.completions.create(
        model="gpt-4o-mini",
        messages=[
            {"role":"user","content":prompt}
        ]
    )

    return response.choices[0].message.content
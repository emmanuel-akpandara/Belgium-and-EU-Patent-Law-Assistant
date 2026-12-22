import gradio as gr
from main import app as fastapi_app

# Optional mini status/test UI on the root URL so visitors see a clean landing page
with gr.Blocks(title="Patent Law RAG API") as demo:
    gr.Markdown("# Belgian & European Patent Law RAG API")
    gr.Markdown("API is live! Visit `/docs` for interactive Swagger endpoints or connect your Next.js frontend to `/ask` and `/ask/stream`.")

# Mount Gradio onto your existing FastAPI app
app = gr.mount_gradio_app(fastapi_app, demo, path="/")

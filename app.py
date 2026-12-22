import spaces
import gradio as gr
from api.main import app as fastapi_app

@spaces.GPU
def warmup():
    return "GPU ready"

with gr.Blocks(title="Patent Law RAG API") as demo:
    gr.Markdown("# Belgian & European Patent Law RAG API")
    gr.Markdown("API is live! Visit `/docs` for interactive Swagger endpoints or connect your Next.js frontend to `/ask` and `/ask/stream`.")

app = gr.mount_gradio_app(fastapi_app, demo, path="/")

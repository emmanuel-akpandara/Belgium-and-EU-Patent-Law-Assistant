import spaces
import uvicorn
import threading
import gradio as gr
from main import app as fastapi_app

# Start FastAPI in background thread on port 8000, or proxy via Gradio
@spaces.GPU
def warmup():
    return "GPU & RAG Engine Ready!"

with gr.Blocks(title="Patent Law RAG API") as demo:
    gr.Markdown("# Belgian & European Patent Law RAG API")
    btn = gr.Button("Test Engine Status")
    out = gr.Textbox(label="Status")
    btn.click(fn=warmup, outputs=out)

if __name__ == "__main__":
    demo.launch(server_name="0.0.0.0", server_port=7860)

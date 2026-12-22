import os
import spaces  # keep this before torch / main
import gradio as gr
import uvicorn
from main import app as fastapi_app

@spaces.GPU(duration=60)
def warmup():
    return "GPU & RAG Engine Ready!"

with gr.Blocks(title="Patent Law RAG API") as demo:
    gr.Markdown("# Belgian & European Patent Law RAG API")
    btn = gr.Button("Test Engine Status")
    out = gr.Textbox(label="Status")
    btn.click(fn=warmup, outputs=out)

demo.queue()
app = gr.mount_gradio_app(fastapi_app, demo, path="/", ssr_mode=False)

if __name__ == "__main__":
    if os.getenv("SPACES_ZERO_GPU"):
        from spaces import zero
        zero.startup()  # tells ZeroGPU about your @spaces.GPU function
    uvicorn.run(app, host="0.0.0.0", port=7860)
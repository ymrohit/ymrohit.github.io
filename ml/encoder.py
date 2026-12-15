"""Export frozen MiniLM blocks with int8 linears and blockwise 4-bit input embeddings."""

from pathlib import Path
import os
import numpy as np
import torch
from torch import nn
from transformers import AutoModel
from huggingface_hub import snapshot_download
from onnxruntime.quantization import quantize_dynamic, QuantType

REV = "1110a243fdf4706b3f48f1d95db1a4f5529b4d41"
OUT = Path("public/v3")
CACHE = Path(".training")


def table():
    bins = np.fromfile(OUT / "words.bin", np.uint8).reshape(-1, 18)
    scales = bins[:, 16:].copy().view("<f2").astype("f")
    return (
        (
            np.stack((bins[:, :16] & 15, bins[:, :16] >> 4), 2)
            .reshape(-1, 32)
            .astype("f")
            - 8
        )
        * scales
    ).reshape(-1, 384)


class Blocks(nn.Module):
    def __init__(self, model):
        super().__init__()
        self.model = model
        self.model.embeddings.word_embeddings = None

    def forward(self, words, mask):
        # Pass decoded token embeddings in directly, avoiding a 47 MB float lookup table.
        return self.model(inputs_embeds=words, attention_mask=mask).last_hidden_state


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True, parents=True)
    CACHE.mkdir(exist_ok=True)
    torch.set_num_threads(4)
    root = Path(
        snapshot_download(
            "sentence-transformers/all-MiniLM-L6-v2",
            revision=REV,
            allow_patterns=["config.json", "model.safetensors", "vocab.txt"],
            local_files_only=bool(os.getenv("HF_HUB_OFFLINE")),
        )
    )
    (OUT / "vocab.txt").write_bytes((root / "vocab.txt").read_bytes())
    net = AutoModel.from_pretrained(root, attn_implementation="eager")
    w = net.embeddings.word_embeddings.weight.detach().numpy().reshape(-1, 32)
    scale = np.maximum(abs(w).max(1, keepdims=True) / 7, 1.0e-7).astype("<f2")
    q = np.clip(np.rint(w / scale) + 8, 0, 15).astype(np.uint8)
    np.concatenate([q[:, 0::2] | (q[:, 1::2] << 4), scale.view(np.uint8)], 1).tofile(
        OUT / "words.bin"
    )
    print("word table", table().shape)
    with torch.inference_mode():
        torch.onnx.export(
            Blocks(net).eval(),
            (torch.randn(2, 16, 384), torch.ones(2, 16)),
            CACHE / "float.onnx",
            dynamo=False,
            opset_version=17,
            input_names=["words", "mask"],
            output_names=["hidden"],
            dynamic_axes={
                k: {0: "batch", 1: "length"} for k in ["words", "mask", "hidden"]
            },
        )
    quantize_dynamic(
        str(CACHE / "float.onnx"),
        str(OUT / "encoder.onnx"),
        op_types_to_quantize=["MatMul"],
        weight_type=QuantType.QInt8,
        per_channel=True,
        extra_options={"MatMulConstBOnly": True},
    )
    print("bytes", sum(f.stat().st_size for f in OUT.glob("*")))

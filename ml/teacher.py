"""Propose supervision offline. Review and filter before use. Avoid publishing the raw generations."""

import torch, json
from transformers import AutoTokenizer, AutoModelForCausalLM
from pathlib import Path
from corpus import read

path = next(
    Path.home().glob(
        ".cache/huggingface/hub/models--openbmb--MiniCPM5-2B-SFT/snapshots/*"
    )
)
t = AutoTokenizer.from_pretrained(path, padding_side="left")
m = (
    AutoModelForCausalLM.from_pretrained(
        path, dtype=torch.bfloat16, local_files_only=True
    )
    .to("cuda")
    .eval()
)
torch.manual_seed(77)
docs, _ = read()


def prompt(d):
    msg = (
        "Write five diverse, natural search questions a hiring manager or engineer would ask about Rohit, answered directly by this paragraph. Ask for specific facts, paraphrase heavily, do not reveal the answer in the question. Output just one short question per line. No commentary.\n\n"
        + d["text"]
    )
    return t.apply_chat_template(
        [{"role": "user", "content": msg}],
        tokenize=False,
        add_generation_prompt=True,
        enable_thinking=False,
    )


with open(".training/teacher.jsonl", "w") as f:
    for i in range(0, len(docs), 8):
        batch = docs[i : i + 8]
        x = t(
            [prompt(d) for d in batch],
            return_token_type_ids=False,
            padding=True,
            return_tensors="pt",
            add_special_tokens=False,
        ).to("cuda")
        with torch.inference_mode():
            y = m.generate(
                **x,
                max_new_tokens=180,
                do_sample=False,
                pad_token_id=t.pad_token_id,
                temperature=None,
                top_p=None,
                top_k=None,
            )
        for d, raw in zip(
            batch,
            t.batch_decode(y[:, x.input_ids.shape[1] :], skip_special_tokens=True),
        ):
            f.write(json.dumps([d["id"], raw]) + "\n")
        f.flush()
        print(i, batch[0]["id"], raw[:140])

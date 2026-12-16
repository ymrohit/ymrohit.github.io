"""Average next-pointer scores before choosing each next span. All members share MiniLM."""

import argparse
import torch
import numpy as np
import onnx
from onnx import numpy_helper, helper
from torch import nn
from model import Reasoner
from dataset import CACHE, prepare
from train import export


class Council(nn.Module):
    def __init__(self, members):
        super().__init__()
        self.models = nn.ModuleList(members)

    def forward(self, qv, valid, qt, dt, matches, dense, prior, live):
        reps = [m.encode(qv, valid, qt, dt, matches, dense, prior, live) for m in self.models]
        h = [r[0][:, 0] for r in reps]
        written = [torch.zeros_like(v) for v in h]
        available = live
        logits = []
        for i in range(3):
            outs = []
            reads = []
            for j, (m, (hidden, scores)) in enumerate(zip(self.models, reps)):
                out, read = m.predict(hidden[:, 1:], scores[:, -1], h[j], written[j], available, i)
                outs.append(out)
                reads.append(read)
            z = torch.stack(outs).mean(0)
            logits.append(z)
            if i < 2:
                index = z[:, :-1].argmax(1)
                one = (
                    torch.arange(live.shape[1], device=live.device)[None] == index[:, None]
                ).float()
                available = available * (1 - one)
                for j, (m, (hidden, _)) in enumerate(zip(self.models, reps)):
                    written[j] = written[j] + m.write((hidden[:, 1:] * one[:, :, None]).sum(1))
                    h[j] = h[j] + m.read(reads[j])
        return torch.stack(logits, 1), torch.stack([r[1] for r in reps]).mean(0)


def pack(path, *, linear_only=False):
    # Symmetric weight-only quantization. Reconstruct once at ONNX graph initialization.
    net = onnx.load(path)
    # Non-parameter matrices can include exact indices used by Equal. An
    # asymmetric index table such as 0..7 must never be rounded to an INT8 grid.
    linear = {node.input[1] for node in net.graph.node if node.op_type in ("MatMul","Gemm")}
    prefix = []
    for x in list(net.graph.initializer):
        if linear_only and x.name not in linear:
            continue
        if x.data_type != onnx.TensorProto.FLOAT or len(x.dims) != 2:
            continue
        values = numpy_helper.to_array(x)
        scale = np.array(max(abs(values).max() / 127, 1e-9), dtype="f")
        q = np.rint(values / scale).clip(-127, 127).astype("i1")
        names = [x.name + suffix for suffix in ["_q", "_scale", "_zero"]]
        arrays = [q, scale, np.array(0, dtype="i1")]
        prefix.append(helper.make_node("DequantizeLinear", names, [x.name]))
        net.graph.initializer.remove(x)
        net.graph.initializer.extend(
            [numpy_helper.from_array(v, name) for v, name in zip(arrays, names)]
        )
    current = list(net.graph.node)
    del net.graph.node[:]
    net.graph.node.extend(prefix + current)
    onnx.checker.check_model(net)
    onnx.save(net, path)
    print("packed", path.stat().st_size)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("names", nargs="+")
    p.add_argument("--output", default="council")
    args = p.parse_args()
    members = []
    for name in args.names:
        state = torch.load(CACHE / (name + ".pt"), map_location="cpu", weights_only=True)
        config = state["args"]
        net = Reasoner(
            config["depth"],
            not config["untied"],
            config.get("width", 96),
            config.get("contextual", False),
            config.get("projected", False),
            config.get("ordered", False),
        )
        net.load_state_dict(state["weights"])
        members.append(net)
    torch.set_num_threads(4)
    path = CACHE / (args.output + ".onnx")
    export(Council(members), prepare(), path)
    pack(path)

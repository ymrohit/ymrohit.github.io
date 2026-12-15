import argparse, random, time
import torch
from torch.nn import functional as F
from dataset import prepare, CACHE
from model import features, Reasoner, Browser


def export(net, data, path):
    q, qh, d, dh, n, history, _ = data
    inputs = (q[:1], qh[:1], d, dh, n, history[:1])
    axes = {
        "d": {0: "records"},
        "dh": {0: "records"},
        "n": {0: "records"},
        "prior": {1: "records"},
    }
    torch.onnx.export(
        Browser(net.cpu().eval()),
        inputs,
        path,
        dynamo=False,
        opset_version=17,
        input_names=["q", "qh", "d", "dh", "n", "prior"],
        output_names=["logits", "steps"],
        dynamic_axes=axes,
    )
    print("export", path, path.stat().st_size, "bytes")


def train(a):
    random.seed(a.seed)
    torch.manual_seed(a.seed)
    torch.set_num_threads(6)
    torch.backends.cuda.matmul.allow_tf32 = True
    cpu = prepare(balanced=not a.standard)
    q, qh, d, dh, n, history, y = [v.cuda() for v in cpu]
    b, s = y.shape
    print("rows", b, "records", s, "device", torch.cuda.get_device_name())
    chunks = [
        features(q[i : i + 32], qh[i : i + 32], d, dh, n) for i in range(0, b, 32)
    ]
    inputs = [
        torch.cat(col) if j != 3 else col[0] for j, col in enumerate(zip(*chunks))
    ]
    del chunks
    net = Reasoner(a.depth, not a.untied).cuda()
    print("trainable", sum(p.numel() for p in net.parameters()))
    opt = torch.optim.AdamW(net.parameters(), lr=0.002, weight_decay=0.04, fused=True)
    scheduler = torch.optim.lr_scheduler.OneCycleLR(
        opt, 0.002, total_steps=a.epochs * ((b + 63) // 64), pct_start=0.1
    )
    t = time.time()
    for epoch in range(a.epochs):
        net.train()
        meter = []
        for idx in torch.randperm(b, device="cuda").split(64):
            batch = [v[idx] if i != 3 else v for i, v in enumerate(inputs)]
            goal = y[idx]
            hist = history[idx]
            # Distracting previous turns and missing evidence. Masked records cannot be decoded.
            other = (torch.rand_like(hist) < 0.023).float()
            hist = torch.where(
                (hist.sum(1, True) == 0) & (torch.rand_like(hist[:, :1]) < 0.48),
                other,
                hist,
            )
            live = (torch.rand_like(goal) > 0.045).float()
            remove = torch.rand_like(goal[:, :1]) < 0.075
            live = live * (1 - remove.float() * goal)
            goal = goal * live
            num = goal.sum(-1, True)
            slots = torch.arange(3, device="cuda")[None]
            order = (goal + torch.rand_like(goal) * 0.2).topk(3, 1).indices
            labels = torch.where(slots < num, order, torch.where(slots == num, s, -100))
            logits, steps = net(*batch, hist, live, order)
            decode = F.cross_entropy(logits.flatten(0, 1), labels.flatten())
            aux = F.binary_cross_entropy_with_logits(
                steps, goal[:, None].expand_as(steps), pos_weight=y.new_tensor(12.0)
            )
            loss = decode + aux * 0.95
            opt.zero_grad(set_to_none=True)
            loss.backward()
            torch.nn.utils.clip_grad_norm_(net.parameters(), 1.0)
            opt.step()
            scheduler.step()
            meter.append(torch.stack([loss.detach(), decode.detach()]))
        if epoch % 3 == 0 or epoch == a.epochs - 1:
            print(
                epoch,
                torch.stack(meter).mean(0).tolist(),
                round(time.time() - t, 1),
                "seconds",
            )
    name = a.name
    torch.save({"weights": net.state_dict(), "args": vars(a)}, CACHE / (name + ".pt"))
    export(net, cpu, CACHE / (name + ".onnx"))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--depth", type=int, default=4)
    ap.add_argument("--epochs", type=int, default=21)
    ap.add_argument("--seed", type=int, default=470)
    ap.add_argument("--untied", action="store_true")
    ap.add_argument("--name", default="loop")
    ap.add_argument(
        "--standard", action="store_true", help="Omit counterbalanced exclusion pairs"
    )
    train(ap.parse_args())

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
        "q": {1: "question"},
        "qh": {1: "question"},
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
    cpu = prepare(
        balanced=not a.standard,
        screening=a.screening,
        strict=a.strict,
        ordered=a.ordered,
        short=a.short,
        varied=a.varied,
        dialogue=a.dialogue,
    )
    q, qh, d, dh, n, history, y = [v.cuda() for v in cpu]
    b, s = y.shape
    print("rows", b, "records", s, "device", torch.cuda.get_device_name())
    chunks = [features(q[i : i + 32], qh[i : i + 32], d, dh, n) for i in range(0, b, 32)]
    inputs = [torch.cat(col) if j != 3 else col[0] for j, col in enumerate(zip(*chunks))]
    del chunks
    net = Reasoner(a.depth, not a.untied, a.width, a.contextual, a.projected, a.ordered).cuda()
    net.masked_training = a.strict
    if a.projected:
        net.projection.load_state_dict(torch.load(CACHE / "related.pt", weights_only=True))
    print("trainable", sum(p.numel() for p in net.parameters() if p.requires_grad))
    params = list(net.parameters())
    # An optional auxiliary head teaches the recurrent state how many
    # references are needed. Only the pointer decoder is exported.
    if a.counted:
        cardinality = torch.nn.Linear(a.width, 4).cuda()
        params.extend(cardinality.parameters())
    opt = torch.optim.AdamW(params, lr=0.002, weight_decay=0.04, fused=True)
    scheduler = torch.optim.lr_scheduler.OneCycleLR(
        opt, 0.002, total_steps=a.epochs * ((b + 63) // 64), pct_start=0.1
    )
    start = 0
    checkpoint = CACHE / (a.name + ".resume.pt")
    if a.resume and checkpoint.exists():
        saved = torch.load(checkpoint, weights_only=True)
        assert saved["args"] == vars(a)
        net.load_state_dict(saved["weights"])
        if a.counted:
            cardinality.load_state_dict(saved["cardinality"])
        opt.load_state_dict(saved["optimizer"])
        scheduler.load_state_dict(saved["scheduler"])
        torch.set_rng_state(saved["random"])
        torch.cuda.set_rng_state(saved["cuda"])
        start = saved["next"]
        print("resuming from epoch", start)
    t = time.time()
    for epoch in range(start, a.epochs):
        net.train()
        meter = []
        for idx in torch.randperm(b, device="cuda").split(64):
            batch = [v[idx] if i != 3 else v for i, v in enumerate(inputs)]
            goal = y[idx]
            hist = history[idx]
            # Distracting previous turns and missing evidence. Masked records cannot be decoded.
            other = (torch.rand_like(hist) < 0.023).float()
            if a.ordered:
                # Unrelated context is still an ordered list of at most three records.
                order = ((torch.rand_like(other) + other) * other).topk(3, 1).indices
                positions = torch.zeros_like(other)
                positions.scatter_(
                    1, order, torch.arange(1, 4, device=other.device).float().expand(len(hist), -1)
                )
                other *= positions
            hist = torch.where(
                (hist.sum(1, True) == 0) & (torch.rand_like(hist[:, :1]) < 0.48),
                other,
                hist,
            )
            live = (torch.rand_like(goal) > 0.045).float()
            remove = torch.rand_like(goal[:, :1]) < 0.075
            live = live * (1 - remove.float() * goal)
            if a.lexical_dropout:
                # Train the planner to keep using semantic context when a query
                # does not supply reliable exact token overlap.
                keep = (torch.rand_like(goal[:, :1]) > 0.15).float()[:, :, None, None]
                match = batch[4]
                batch[4] = torch.cat(
                    (
                        match[..., :2],
                        match[..., 2:4] * keep,
                        match[..., 4:6],
                        match[..., 6:8] * keep,
                    ),
                    -1,
                )
            if a.strict:
                # Simulate truly missing evidence. Do not let a removed row
                # participate in max/mean centring or influence prior context.
                visible = live[:, :, None, None]
                raw = batch[4][..., :4]
                peak = (raw + (visible - 1) * 100).amax(1, keepdim=True)
                avg = (raw * visible).sum(1, keepdim=True) / visible.sum(1, keepdim=True).clamp(
                    min=1
                )
                batch[4] = torch.cat((raw, 2 * raw - peak - avg), -1)
                hist = hist * live
            goal = goal * live
            num = goal.sum(-1, True)
            slots = torch.arange(3, device="cuda")[None]
            order = (goal + torch.rand_like(goal) * 0.2).topk(3, 1).indices
            labels = torch.where(slots < num, order, torch.where(slots == num, s, -100))
            logits, steps, hidden = net(*batch, hist, live, order, return_state=True)
            decode = F.cross_entropy(logits.flatten(0, 1), labels.flatten())
            aux = F.binary_cross_entropy_with_logits(
                steps, goal[:, None].expand_as(steps), pos_weight=y.new_tensor(12.0)
            )
            loss = decode + aux * 0.95
            if a.counted:
                loss += 0.32 * F.cross_entropy(cardinality(hidden), num[:, 0].long())
            opt.zero_grad(set_to_none=True)
            loss.backward()
            torch.nn.utils.clip_grad_norm_(params, 1.0)
            opt.step()
            scheduler.step()
            meter.append(torch.stack([loss.detach(), decode.detach()]))
        if a.resume and (epoch + 1) % 4 == 0:
            partial = checkpoint.with_suffix(".part")
            torch.save(
                dict(
                    args=vars(a),
                    next=epoch + 1,
                    weights=net.state_dict(),
                    optimizer=opt.state_dict(),
                    scheduler=scheduler.state_dict(),
                    cardinality=cardinality.state_dict() if a.counted else None,
                    random=torch.get_rng_state(),
                    cuda=torch.cuda.get_rng_state(),
                ),
                partial,
            )
            partial.replace(checkpoint)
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
    ap.add_argument(
        "--resume", action="store_true", help="Save and resume checkpoints for this named run"
    )
    ap.add_argument("--counted", action="store_true")
    ap.add_argument("--dialogue", action="store_true")
    ap.add_argument("--varied", action="store_true")
    ap.add_argument("--lexical_dropout", action="store_true")
    ap.add_argument("--short", action="store_true")
    ap.add_argument("--ordered", action="store_true")
    ap.add_argument("--strict", action="store_true")
    ap.add_argument("--screening", action="store_true")
    ap.add_argument("--projected", action="store_true")
    ap.add_argument("--contextual", action="store_true")
    ap.add_argument("--width", type=int, default=96)
    ap.add_argument("--seed", type=int, default=470)
    ap.add_argument("--untied", action="store_true")
    ap.add_argument("--name", default="loop")
    ap.add_argument("--standard", action="store_true", help="Omit counterbalanced exclusion pairs")
    train(ap.parse_args())

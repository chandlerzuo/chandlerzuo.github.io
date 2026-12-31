"""Checks for causal indexing and the analytic inner gradient."""
import numpy as np
import torch

from titans_experiment import HistoryModel, batch_data


class FakeEvents:
    n_items = 500
    n_users = 2
    item = (np.arange(460) % 490 + 2).astype(np.int64)
    ustart = np.r_[np.zeros(230, dtype=np.int64), np.full(230, 230, dtype=np.int64)]


def test_inner_step_matches_autograd_and_padding_does_not_update():
    torch.manual_seed(3)
    model = HistoryModel(FakeEvents(), "titans", dim=4)
    w1 = torch.randn(2, 4, 4, requires_grad=True)
    w2 = torch.randn(2, 4, 4, requires_grad=True)
    k = torch.randn(2, 3, 4)
    v = torch.randn(2, 3, 4)
    mask = torch.tensor([[True, True, False], [False, False, False]])
    controls = torch.zeros(2, 3, 3)
    z1, z2 = torch.zeros_like(w1), torch.zeros_like(w2)
    result = model.memory_step((w1, w2, z1, z2), k, v, controls, mask)
    a = torch.tanh(torch.bmm(k[:1], w1[:1].transpose(1, 2)))
    out = torch.bmm(a, w2[:1].transpose(1, 2))
    loss = ((out - v[:1]).square() * mask[:1, :, None]).sum() / 2
    g1, g2 = torch.autograd.grad(loss, (w1, w2))
    eta = 0.1 * torch.sigmoid(torch.tensor(0.0))
    decay = 0.01 * torch.sigmoid(torch.tensor(0.0))
    torch.testing.assert_close(result[0][:1], (1 - decay) * w1[:1] - eta * g1[:1])
    torch.testing.assert_close(result[1][:1], (1 - decay) * w2[:1] - eta * g2[:1])
    torch.testing.assert_close(result[0][1], w1[1])
    torch.testing.assert_close(result[1][1], w2[1])


def test_batch_alignment_and_no_future_information():
    torch.manual_seed(2)
    ev = FakeEvents()
    model = HistoryModel(ev, "titans", history=200, chunk=10).eval()
    target = np.array([285])
    with torch.no_grad():
        single = model(*batch_data(ev, target, 200, "cpu", 10))[0]
        together = model(*batch_data(ev, np.array([285, 450]), 200, "cpu", 10))[0]
    torch.testing.assert_close(single, together, rtol=1e-5, atol=1e-5)
    inputs = batch_data(ev, target, 200, "cpu", 10)
    assert inputs[0][0].tolist() == ev.item[275:285].tolist()
    assert inputs[2][0][inputs[3][0]].tolist() == ev.item[230:275].tolist()
    original = ev.item.copy()
    try:
        ev.item[285:460] = 42
        with torch.no_grad():
            after = model(*batch_data(ev, target, 200, "cpu", 10))[0]
        torch.testing.assert_close(single, after)
    finally:
        ev.item[:] = original


def test_empty_memory_is_baseline_and_unrolled_updates_receive_gradients():
    torch.manual_seed(4)
    ev = FakeEvents()
    model = HistoryModel(ev, "titans", history=200, chunk=10, unroll=4)
    target = np.array([285, 450])
    model.eval()
    with torch.no_grad():
        inputs = batch_data(ev, target, 0, "cpu", 10)
        actual = model(*inputs)
        h, _ = model.rec.hidden(inputs[0], inputs[0], inputs[0], inputs[1], None)
        expected = model.rec.logits(h[:, -1])
    torch.testing.assert_close(actual, expected)
    model.train()
    scores = model(*batch_data(ev, target, 200, "cpu", 10))
    torch.nn.functional.cross_entropy(scores, torch.tensor([22, 23])).backward()
    for parameter in (model.key.weight, model.value.weight, model.query.weight,
                      model.gates.weight, model.m1, model.m2):
        assert parameter.grad is not None
        assert torch.isfinite(parameter.grad).all()
        assert parameter.grad.abs().sum() > 0

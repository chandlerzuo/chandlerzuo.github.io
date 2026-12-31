"""Causality, batching and inner-update checks for MAC, MAG and MAL."""
import numpy as np
import pytest
import torch

from test_titans_experiment import FakeEvents
from titans_experiment import batch_data
from titans_variants import TitansVariants


torch.set_num_threads(2)


@pytest.mark.parametrize("kernel", [1, 4])
def test_causal_projection_matches_across_chunk_boundaries(kernel):
    torch.manual_seed(6)
    model = TitansVariants(FakeEvents(), "mac", kernel=kernel)
    torch.nn.init.normal_(model.convs["key"].weight, std=0.2)
    x = torch.randn(2, 15, 64)
    entire, _ = model.project(x, "key")
    first, carry = model.project(x[:, :7], "key")
    rest, _ = model.project(x[:, 7:], "key", carry)
    torch.testing.assert_close(entire, torch.cat((first, rest), dim=1))


def test_token_update_matches_autograd():
    torch.manual_seed(9)
    model = TitansVariants(FakeEvents(), "mag", dim=4)
    w1 = torch.randn(2, 4, 4, requires_grad=True)
    w2 = torch.randn(2, 4, 4, requires_grad=True)
    k, v = torch.randn(2, 1, 4), torch.randn(2, 1, 4)
    mask = torch.tensor([[True], [False]])
    zero = torch.zeros_like(w1)
    state, _ = model.update_chunk((w1, w2, zero, zero), k, v, torch.zeros(2, 1, 3), mask)
    prediction = torch.bmm(torch.nn.functional.silu(torch.bmm(k[:1], w1[:1].transpose(1, 2))),
                           w2[:1].transpose(1, 2))
    g1, g2 = torch.autograd.grad((prediction - v[:1]).square().sum(), (w1, w2))
    eta, decay = 0.05, 0.005
    torch.testing.assert_close(state[0][:1], (1 - decay) * w1[:1] - eta * g1[:1])
    torch.testing.assert_close(state[1][:1], (1 - decay) * w2[:1] - eta * g2[:1])
    torch.testing.assert_close(state[0][1], w1[1])
    torch.testing.assert_close(state[1][1], w2[1])


def test_parallel_chunk_matches_sequential_recurrence_and_gradients():
    torch.manual_seed(10)
    model = TitansVariants(FakeEvents(), "mal", dim=4)
    w1 = torch.randn(2, 4, 4, requires_grad=True)
    w2 = torch.randn(2, 4, 4, requires_grad=True)
    s1, s2 = torch.randn(2, 4, 4), torch.randn(2, 4, 4)
    keys = torch.randn(2, 5, 4, requires_grad=True)
    values = torch.randn(2, 5, 4, requires_grad=True)
    controls = torch.randn(2, 5, 3, requires_grad=True)
    queries = torch.randn(2, 5, 4, requires_grad=True)
    valid = torch.tensor([[True, False, True, True, True], [False, True, True, False, True]])
    parallel, reads = model.update_chunk((w1, w2, s1, s2), keys, values, controls, valid, queries)
    final_only, _ = model.update_chunk((w1, w2, s1, s2), keys, values, controls, valid)
    pre = torch.bmm(keys, w1.transpose(1, 2))
    activation = torch.nn.functional.silu(pre)
    error = 2 * (torch.bmm(activation, w2.transpose(1, 2)) - values)
    grad2 = error.unsqueeze(-1) * activation.unsqueeze(-2)
    sig = torch.sigmoid(pre)
    back = torch.bmm(error, w2) * sig * (1 + pre * (1 - sig))
    grad1 = back.unsqueeze(-1) * keys.unsqueeze(-2)
    eta = 0.1 * torch.sigmoid(controls[..., 0])
    alpha = 0.01 * torch.sigmoid(controls[..., 1])
    rho = 0.99 * torch.sigmoid(controls[..., 2])
    a, b, u, v, ref_reads = w1, w2, s1, s2, []
    for i in range(5):
        mask = valid[:, i, None, None]
        du = rho[:, i, None, None] * u - eta[:, i, None, None] * grad1[:, i]
        dv = rho[:, i, None, None] * v - eta[:, i, None, None] * grad2[:, i]
        a = torch.where(mask, (1 - alpha[:, i, None, None]) * a + du, a)
        b = torch.where(mask, (1 - alpha[:, i, None, None]) * b + dv, b)
        u, v = torch.where(mask, du, u), torch.where(mask, dv, v)
        ref_reads.append(model.read((a, b), queries[:, i:i + 1]) * valid[:, i, None, None])
    for result, last, expected in zip(parallel, final_only, (a, b, u, v)):
        torch.testing.assert_close(result, expected, rtol=2e-5, atol=2e-5)
        torch.testing.assert_close(last, expected, rtol=2e-5, atol=2e-5)
    expected_reads = torch.cat(ref_reads, dim=1)
    torch.testing.assert_close(reads, expected_reads, rtol=2e-5, atol=2e-5)
    params = (w1, w2, keys, values, controls, queries)
    got = torch.autograd.grad(reads.square().sum(), params, retain_graph=True)
    expected = torch.autograd.grad(expected_reads.square().sum(), params)
    for a_grad, b_grad in zip(got, expected):
        torch.testing.assert_close(a_grad, b_grad, rtol=5e-5, atol=5e-5)


def test_recurrence_is_finite_with_extreme_token_gates():
    torch.manual_seed(12)
    model = TitansVariants(FakeEvents(), "mal", dim=4)
    keys, values = torch.randn(2, 10, 4), torch.randn(2, 10, 4)
    queries = torch.randn(2, 10, 4)
    controls = torch.full((2, 10, 3), -80.0, requires_grad=True)
    valid = torch.tensor([[True] * 10, [False, True] * 5])
    state, reads = model.update_chunk(model.init_memory(2), keys, values, controls, valid, queries)
    assert all(torch.isfinite(t).all() for t in (*state, reads))
    reads.square().sum().backward()
    assert torch.isfinite(controls.grad).all()


def test_mac_context_attention_cannot_see_future_tokens():
    torch.manual_seed(8)
    model = TitansVariants(FakeEvents(), "mac").eval()
    p, t = 4, 4
    x = torch.randn(1, p + 2 * t, 64)
    mask = torch.ones(1, p + 2 * t, dtype=torch.bool)
    with torch.no_grad():
        original = model.attend(x, mask, p, memory_tokens=True)
        changed = x.clone()
        changed[:, p + 2:p + t, 0] += 20  # memory reads for future events
        changed[:, p + t + 2:, 1] -= 20   # future event tokens
        other = model.attend(changed, mask, p, memory_tokens=True)
        earlier_memory = x.clone()
        earlier_memory[:, p, 0] += 20
        with_changed_memory = model.attend(earlier_memory, mask, p, memory_tokens=True)
    torch.testing.assert_close(original[:, p + t:p + t + 2], other[:, p + t:p + t + 2])
    assert not torch.allclose(original[:, -1], other[:, -1])
    assert not torch.allclose(original[:, -1], with_changed_memory[:, -1])


def test_mal_memory_reads_cannot_see_future_tokens_in_same_chunk():
    torch.manual_seed(7)
    model = TitansVariants(FakeEvents(), "mal").eval()
    for conv in model.convs.values():
        torch.nn.init.normal_(conv.weight, std=0.2)
    for mix in model.pointwise.values():
        torch.nn.init.normal_(mix.weight, std=0.2)
    x = torch.randn(2, 20, 64)
    valid = torch.ones(2, 20, dtype=torch.bool)
    with torch.no_grad():
        _, _, before = model.scan(x, valid, need_reads=True)
        changed = x.clone()
        changed[:, 6:, 0] += 10
        _, _, after = model.scan(changed, valid, need_reads=True)
    torch.testing.assert_close(before[:, :6], after[:, :6])
    assert not torch.allclose(before[:, -1], after[:, -1])


@pytest.mark.parametrize("mode", ["mac", "mag", "mal"])
def test_predictions_are_causal_and_batch_independent(mode):
    torch.manual_seed(5)
    ev = FakeEvents()
    model = TitansVariants(ev, mode).eval()
    for conv in model.convs.values():
        torch.nn.init.normal_(conv.weight, std=0.2)
    for mix in model.pointwise.values():
        torch.nn.init.normal_(mix.weight, std=0.2)
    target = np.array([235])
    with torch.no_grad():
        alone = model(*batch_data(ev, target, 200, "cpu", 10))[0]
        together = model(*batch_data(ev, np.array([235, 450]), 200, "cpu", 10))[0]
        medium = model(*batch_data(ev, np.array([285]), 200, "cpu", 10))[0]
        medium_together = model(*batch_data(ev, np.array([285, 450]), 200, "cpu", 10))[0]
    torch.testing.assert_close(alone, together, rtol=2e-5, atol=2e-5)
    torch.testing.assert_close(medium, medium_together, rtol=2e-5, atol=2e-5)
    original = ev.item.copy()
    try:
        ev.item[235:460] = 42
        with torch.no_grad():
            after = model(*batch_data(ev, target, 200, "cpu", 10))[0]
        torch.testing.assert_close(alone, after)
    finally:
        ev.item[:] = original


@pytest.mark.parametrize("mode", ["mac", "mag", "mal"])
def test_gradients_reach_memory_and_shared_backbone(mode):
    torch.manual_seed(11)
    ev = FakeEvents()
    model = TitansVariants(ev, mode, unroll=4).train()
    # The short history retains an initial-memory gradient; the long history
    # exercises the detached warm-up and the differentiable tail.
    scores = model(*batch_data(ev, np.array([235, 450]), 200, "cpu", 10))
    torch.nn.functional.cross_entropy(scores, torch.tensor([22, 23])).backward()
    for parameter in (model.key.weight, model.value.weight, model.query.weight,
                      model.convs["key"].weight, model.convs["value"].weight,
                      model.convs["query"].weight, model.pointwise["key"].weight,
                      model.pointwise["value"].weight, model.pointwise["query"].weight,
                      model.persistent, model.controls.weight,
                      model.m1, model.m2, model.rec.item.weight):
        assert parameter.grad is not None
        assert torch.isfinite(parameter.grad).all()
        assert parameter.grad.abs().sum() > 0

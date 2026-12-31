---
layout: post
title: Can a Recommender Learn a User's History at Test Time?
author: <a href="http://chandlerzuo.github.io/">Chandler</a>
topic: ml
---

*DRAFT. This is a follow-up to [Long User Histories in Recommenders](/blog/2026/12/long_history). The experiment and its interpretation are exploratory.*

In the long-history experiment, the best MovieLens model read only a user's last 10 events. A model trained to read 800 did use the older events, but it still lost to the short-history model. What if the recommender could turn that older history into a learned memory as it reads it? I tried four ways to combine that memory with a short-history model.

[Titans: Learning to Memorize at Test Time](https://arxiv.org/abs/2501.00663) proposes a neural memory whose weights change as a sequence arrives. Its update is learned during training, then applied to the current sequence at inference. [Nested Learning](https://arxiv.org/abs/2512.24695) extends the perspective to components that learn on different timescales. Neither paper tests the setup below: this is a Titans-inspired recommender experiment, not a reproduction of either paper.

**1. Four implementations**

Each implementation starts from the previous post's best SASRec checkpoint: no user ID, 64-dimensional item embeddings, and attention over the last 10 events. To predict a user's next movie, it can also read at most 200 events *before* those 10. For example:

```text
events 1–90       events 91–290       events 291–300       event 301
not used          older history       recent history       predict this
```

All four read only item identities; none receives ratings, time gaps, the target or later events. They differ in how memory and attention interact:

1. **Gated residual.** A neural memory processes the older history. SASRec separately reads the recent 10 events, then adds a gated memory read to its output. The two inputs are disjoint. This is my first Titans-inspired design, not a complete architecture from the paper.
2. **MAC: memory as context.** For each ten-event chunk, read memory *before* writing that chunk. Prepend the retrieved memory tokens and four learned, user-independent persistent tokens to the chunk, then apply causal attention. The attention outputs update memory, and the last attention output is also gated with a post-update memory read. The attention mask lets event $$i$$ see a memory token for event $$j$$ only when $$j\leq i$$.
3. **MAG: memory as a gate.** Neural memory processes the persistent tokens and observed events, including the recent 10. Short-window attention separately reads the persistent tokens and recent events. A nonlinear gate combines the final attention output with a memory read.
4. **MAL: memory as a layer.** Neural memory first processes the persistent tokens and observed events, including the recent 10. Each token's memory output, with a residual around the memory layer, becomes input to short-window attention. Each read uses only that token and earlier tokens.

MAC, MAG and MAL adapt the three paths in [Titans §4](https://arxiv.org/html/2501.00663v1#S4) to SASRec and its tied-item classifier. Their persistent tokens are shared model parameters, separate from the history-specific neural-memory weights. MAC and MAG combine an attention output $$h$$ and a memory read $$r$$ with a gated residual:

$$h_{\text{out}}=h+W_{\text{out}}\big(\operatorname{SiLU}(W_gh+b_g)\odot\operatorname{LN}(W_Mr)\big).$$

All three use a two-layer, 32-dimensional SiLU memory. Their query, key and value projections use causal width-four depthwise-separable convolutions and SiLU; queries and keys are normalized. For MAC, the keys and values used to write memory come from the chunk's attention outputs. For MAG and MAL, they come from the input token stream, including the persistent tokens. Their inner updates use token-dependent learning rates, momentum and decay. Each token's gradient is evaluated at the start of its ten-event chunk, while the update recurrence remains causal. These are small recommender adaptations, not reproductions of the paper's language-model experiments.

The equations below spell out the **gated-residual implementation**. It uses a tanh memory, no projection convolutions, and chunk-averaged update controls; the other three use the same associative-loss idea with the differences above.

*Where do the gated residual's keys and values come from?* Write the item in event $$i$$ as $$x_i$$, and its shared 64-dimensional SASRec embedding as $$e_{x_i}$$. For each older event, the model normalizes that embedding and applies two learned projections:

$$a_i=\operatorname{norm}(e_{x_i}), \qquad k_i=\operatorname{norm}(W_Ka_i), \qquad v_i=W_Va_i.$$

Here $$\operatorname{norm}(z)=z/\max(\lVert z\rVert_2,10^{-12})$$, and $$W_K$$ and $$W_V$$ are shared $$32\times64$$ matrices. The key is normalized again; the value is not. Both come from the **same observed item**. The value is not the next movie, the user's rating, or a label supplied by a person. The outer training loop learns the embedding table and both projections across users, so it learns which item representations are useful for the prediction task. For example, the same movie starts with the same embedding for every user, but its effect on a user's memory also depends on the user's earlier memory updates.

*The inner loop: write older events into memory.* The memory is a two-layer network,

$$M_\phi(q)=W_2\tanh(W_1q), \qquad \phi=(W_1,W_2),$$

where both $$W_1$$ and $$W_2$$ are $$32\times32$$ matrices. For each training or test example, make a fresh copy of a shared, learned initialization $$\phi_0$$ and set its momentum $$s_0=0$$. Process the example's older events in time order, in chunks of at most ten. For chunk $$C_c$$ of $$n_c$$ events, the inner loss asks the current memory to map each key to its corresponding value:

$$\ell_c(\phi_{c-1})=\frac{1}{n_c}\sum_{i\in C_c}\lVert M_{\phi_{c-1}}(k_i)-v_i\rVert_2^2.$$

Use the gradient of this loss to update the **example's copy** of the memory:

$$s_c=\rho_c s_{c-1}-\eta_c\nabla_{\phi_{c-1}}\ell_c, \qquad \phi_c=(1-\alpha_c)\phi_{c-1}+s_c.$$

The chunk's events are evaluated at the same pre-update weights; this is a mini-batch approximation to updating after every event. The learning rate $$\eta_c$$, decay $$\alpha_c$$ and momentum coefficient $$\rho_c$$ are shared learned functions of the chunk's items. In the implementation, a shared linear layer maps each $$a_i$$ to three numbers; their chunk averages are passed through sigmoids and scaled to give $$\eta_c\in(0,0.1)$$, $$\alpha_c\in(0,0.01)$$ and $$\rho_c\in(0,0.99)$$. Padding does not update memory.

This is *self-supervised*: the inner loop constructs its own key–value pairs from observed events. Its loss does not say which movie the user will watch next. It changes $$\phi_c$$ and $$s_c$$ for this example; it does not run Adam on the shared SASRec weights. After the last older chunk, call the resulting memory weights $$\phi_m$$.

*Read memory and score movies.* Let $$h_{\text{short}}\in\mathbb{R}^{64}$$ be SASRec's hidden state for the last 10 events. Project and normalize it to get a 32-dimensional memory query, then subtract the initial memory's response from the updated memory's response:

$$q=\operatorname{norm}(W_Qh_{\text{short}}), \qquad r=M_{\phi_m}(q)-M_{\phi_0}(q).$$

The final representation is the **sum of two components**: the short-history state and a gated, projected memory read:

$$g=\sigma(w_g^\top h_{\text{short}}+b_g), \qquad h_{\text{final}}=\underbrace{h_{\text{short}}}_{\text{recent 10 events}}+\underbrace{g\,W_Or}_{\text{older-history memory}}.$$

Here $$W_Q$$ is $$32\times64$$, $$W_O$$ is $$64\times32$$, and $$g$$ is a learned scalar between zero and one. If there are no older events, $$\phi_m=\phi_0$$, so $$r=0$$ and $$h_{\text{final}}=h_{\text{short}}$$ exactly. For a candidate movie $$j$$, the tied item embedding gives its logit and the full-catalogue softmax gives its training probability:

$$z_j=e_j^\top h_{\text{final}}, \qquad p(j)=\frac{\exp(z_j)}{\sum_{v\in\mathcal V}\exp(z_v)},$$

where $$\mathcal V$$ excludes padding and out-of-vocabulary IDs. At evaluation, previously rated movies are also excluded from the ranking.

Intuitively, if the query from the recent movies is related to an older event's key, the updated memory may return information influenced by that event's value. That is a learned behavior, not a guaranteed lookup: all the associations share the same small memory network, and later updates can change what it returns.

**2. Training and evaluation**

*The outer loop: learn the shared parameters.* For a target movie $$y$$, the outer loss is the ordinary next-item cross-entropy:

$$\mathcal L_{\text{outer}}=-\log p(y).$$

Write all shared parameters as $$\Theta$$: SASRec and its item embeddings, the key, value and query projections, the learned initial memory $$\phi_0$$, the update-control functions, and the read projection and gate. For a batch of examples, the model first runs a **separate inner loop for each history**, then averages their outer losses. Backpropagation uses those losses to adjust $$\Theta$$ with Adam. Thus the outer loop learns across users how to build keys and values, how to initialize and update memory, and how to use its read to predict the next item. The inner loop adapts one memory to one history; it has no next-item labels.

For one outer training step of the gated-residual model, the sequence is:

```text
For each example in the batch:
    Copy the shared initial memory; set its momentum to zero.
    For each chunk of older events:
        Make keys and values from the observed items.
        Update this example's memory using the inner loss.
    Combine the memory read with SASRec's recent-history state.
    Compute the outer loss against the actual next movie.
Average the examples' outer losses and update the shared parameters with Adam.
```

A low inner loss alone does not prove the memory helps recommendations: it only says the memory can fit its learned key–value pairs. The outer loss is what rewards keys, values and reads that improve next-item prediction.

The outer loss depends on the memory update itself, so training differentiates through the inner-loop computations. For all four designs, it processes earlier chunks as a **detached warm-up** and backpropagates through at most the last four chunks. This makes the outer gradient an approximation: it does not trace the influence of updates inside the detached warm-up. In the gated residual, the initial memory also appears directly in the subtracted read $$M_{\phi_0}(q)$$ and can receive a gradient through that path. Evaluation applies the same forward memory updates, but freezes $$\Theta$$; no next-item label is used to update the memory at serving time.

Each target reconstructs its memory from the shared initialization and its own history. This matters because training examples are shuffled: carrying memory from the previous batch could mix users or include events from the future. It also means that this experiment **replays history per request**. It does not measure the latency of a persistent user-memory service. The 200-event cap would need extra work in such a service: when an event ages out, its effects cannot simply be subtracted from a nonlinear memory.

The experiments have two controls: the short-history SASRec with **no memory**, and a gated, exponentially **weighted mean** of the up-to-200 older item embeddings, with a fixed decay of 0.99 per event. Both, like all four neural-memory implementations, start from the same already-trained SASRec checkpoint.

*Full-data comparison.* The no-memory control, weighted mean and gated residual use the 880,816 eligible next-item labels from the year before December 2022. The first two train for three epochs and the gated residual for two. A FLOP counter estimates that these schedules spend approximately the same additional training arithmetic.

*Matched-label pilot.* All six arms—the two controls and four neural-memory designs—fine-tune on two epochs of 65,536 sampled recent-year labels. Labels are sampled without replacement within each epoch and may recur across epochs. Each seed uses the same sampled label order for every arm. This matches label passes, not compute: MAC runs attention over every historical chunk, and the designs have different costs.

Each schedule has two random seeds for fine-tuning, but both seeds inherit the same pretrained checkpoint. December 2022 chooses each checkpoint. The test is the original 75,322 sampled 2023 events, ranked against the catalogue after excluding items already rated, using NDCG@10. Because the two comparisons use different training budgets, their scores should not be compared directly.

**3. Results**

*Full-data comparison.*

| arm | seed 0 test NDCG@10 | seed 1 test NDCG@10 |
|---|---:|---:|
| Original SASRec checkpoint | 0.10380 | same checkpoint |
| No memory, fine-tuned | 0.10576 | 0.10588 |
| Weighted mean | **0.10663** | **0.10680** |
| Gated residual | 0.10634 | 0.10617 |

The no-memory control matters: simply fine-tuning the short-history model improves it by about 0.002 on this test set. Against that control, the weighted mean gains +0.00087 and +0.00092 in the two seeds. The corresponding paired, user-bootstrap 95% intervals are [+0.00053, +0.00123] and [+0.00055, +0.00128].

The gated residual gains +0.00058 [−0.00001, +0.00115] and +0.00029 [−0.00027, +0.00087] against the no-memory control. The differences are small and their intervals include zero. Both memory arms started from the same original checkpoint as the control, and the two seeds share that checkpoint, so these intervals describe test-user variation conditional on the trained models. They do not measure the full uncertainty from training.

<img src="/codes/long_history/outputs/fig_titans_tt_full.png" width="740" style="display:block; margin:1.5em auto;" />

*Matched-label pilot.* These are separate runs from the full-data comparison above. Each arm sees the same number and order of sampled labels for its seed, but the arms do not use the same compute.

| arm | seed 0 test NDCG@10 | seed 1 test NDCG@10 |
|---|---:|---:|
| No memory | 0.10439 | 0.10406 |
| Weighted mean | **0.10442** | **0.10416** |
| Initial gated residual | 0.10439 | 0.10405 |
| MAC | 0.10328 | 0.10378 |
| MAG | 0.10362 | 0.10353 |
| MAL | 0.10396 | 0.10366 |

All three paper-style adaptations score below the no-memory control in both seeds. The paired differences, with 95% user-bootstrap intervals, are:

| arm minus no-memory control | seed 0 | seed 1 |
|---|---:|---:|
| MAC | −0.00111 [−0.00172, −0.00048] | −0.00028 [−0.00082, +0.00026] |
| MAG | −0.00077 [−0.00137, −0.00018] | −0.00053 [−0.00099, −0.00005] |
| MAL | −0.00043 [−0.00095, +0.00012] | −0.00040 [−0.00094, +0.00013] |

The MAG intervals fall below zero in both seeds; the MAC and MAL intervals do not consistently do so. These intervals resample test users while holding the trained models fixed. As before, the two fine-tuning seeds share one pretrained checkpoint, so the intervals do not capture the full variation from training.

<img src="/codes/long_history/outputs/fig_titans_variants.png" width="760" style="display:block; margin:1.5em auto;" />

**4. Is the model using the older history?**

For the full-data comparison, take each trained model and set its older-history input to empty at test time, without retraining it. The recent 10 events and all shared weights stay the same.

| arm | seed | with older history | without older history | with minus without |
|---|---:|---:|---:|---:|
| Weighted mean | 0 | 0.10663 | 0.10418 | +0.00245 [+0.00197, +0.00298] |
| Weighted mean | 1 | 0.10680 | 0.10458 | +0.00223 [+0.00171, +0.00271] |
| Gated residual | 0 | 0.10634 | 0.10818 | −0.00184 [−0.00236, −0.00132] |
| Gated residual | 1 | 0.10617 | 0.10820 | −0.00203 [−0.00252, −0.00153] |

The weighted-mean model uses older events in a way that helps this test. The gated-residual model also responds to them, but removing them improves its score. Zeroing an input is a distribution change for a model trained with that input, so this is an ablation of these trained models, not a comparison with models trained without history.

The gated-residual comparison has another revealing detail. For 5,884 test events, the user has no events older than the recent 10, so the memory branch is **exactly zero**. Even on those examples, the gated-residual arm scores +0.00588 [+0.00329, +0.00863] and +0.00403 [+0.00168, +0.00656] above the respective no-memory controls. These differences cannot come from an inference-time read of older history. The models have different shared weights after fine-tuning; their training also differs in architecture, random initialization and number of epochs. The aggregate gain over the control is therefore not evidence that the neural memory helps at serving time.

After seeing the test ablation, I also checked the retained checkpoints on validation with the older input removed. The gated-residual scores rise from 0.08203 to 0.08313 and from 0.08206 to 0.08345. Both validation difference intervals include zero, and this was a post-hoc check. A fresh test period would be needed before choosing to serve the ablated model on the strength of these results.

*MAC, MAG and MAL in the pilot.* I also removed the older-event prefix at test time, keeping the trained weights, persistent tokens and memory processing of the recent events. For MAC, the full history changes NDCG by −0.00076 [−0.00125, −0.00024] in seed 0 and +0.00007 [−0.00049, +0.00063] in seed 1. MAG changes by −0.00029 and −0.00040, and MAL by −0.00022 and −0.00017; their intervals mostly include zero. This ablation removes the older inputs as a whole. In MAC, those inputs can also affect the causal query convolution across a chunk boundary, so it is not an isolated intervention on the memory read.

**5. What does it cost?**

The gated-residual branch adds 10,500 shared parameters; the mean branch adds 4,161. Its two 32-by-32 weight matrices and their momentum tensors occupy 16 KiB per active history in float32, excluding other state. That is not necessarily compact: 200 32-bit item IDs occupy about 0.8 KiB. This experiment reconstructs the state for each target, rather than storing those 16 KiB for every user.

I estimated arithmetic with PyTorch's FLOP counter on a batch padded to 200 older events. It counts supported matrix operations but misses some elementwise and optimizer work, so these are approximations:

| arm | added fine-tuning FLOPs, full run | inference FLOPs per example |
|---|---:|---:|
| No memory | $$3.88\times10^{13}$$ | $$4.89\times10^6$$ |
| Weighted mean | $$3.89\times10^{13}$$ | $$4.90\times10^6$$ |
| Gated residual | $$4.01\times10^{13}$$ | $$8.67\times10^6$$ |

The gated-residual arm's full fine-tuning budget is about 3% higher by this count, and replaying 200 events costs about 1.8 times the counted inference arithmetic of the short model. In these batched GPU runs, evaluating all 75,322 test examples took about 3.3–3.4 seconds for the gated residual and 0.9 seconds for no memory. Those are batch timings on this machine, not per-request latency measurements; a cached serving system would have different costs.

*Matched-label pilot.* The following per-label and per-request counts use the same FLOP-counter approximation, with a batch padded to 200 older events. They are distinct from the total full-data training costs above.

| arm | training FLOPs per label | inference FLOPs per example |
|---|---:|---:|
| No memory | $$1.47\times10^7$$ | $$4.89\times10^6$$ |
| MAC | $$1.84\times10^8$$ | $$1.26\times10^8$$ |
| MAG | $$4.99\times10^7$$ | $$2.08\times10^7$$ |
| MAL | $$6.20\times10^7$$ | $$2.95\times10^7$$ |

For a full test-set pass on this machine, the no-memory arm took about one second in batches, MAC about 30 seconds, MAG 25 seconds and MAL 37–38 seconds. These are batched timings, not single-request latency measurements.

**6. What to take from this**

In the full-data comparison, the weighted mean is the more convincing use of older history: it beats the matched no-memory control in both seeds, and its own score falls when older events are removed. The gated-residual model's older-history branch hurts under that ablation. Its small advantage over the control persists for examples where the branch is exactly zero, so the comparison does not establish a serving-time benefit from its memory.

In the smaller matched-label pilot, MAC, MAG and MAL all score below their no-memory control in both seeds. MAC costs substantially more per label because it applies attention to every historical chunk. The pilot and full-data scores come from different budgets; they answer different comparisons.

These are limited tests. The four neural-memory designs are small adaptations with chunked updates and truncated gradients, not full reproductions of Titans. The paper-style variants add persistent tokens, convolutions and different gates as well as memory, so the comparison does not isolate any one component. They were fine-tuned from one SASRec checkpoint rather than trained from scratch; the pilot matches label passes rather than FLOPs. There are only two fine-tuning seeds, both sharing the same pretrained model. The user-bootstrap intervals exclude uncertainty from that checkpoint, hyperparameter choices and repeated use of this test set. MovieLens ratings are also a particular and noisy record of behaviour. A longer, compute-matched training run with more independent initializations would be needed to judge the paper-style paths here.

The implementations are in [titans_experiment.py](/codes/long_history/code/titans_experiment.py) and [titans_variants.py](/codes/long_history/code/titans_variants.py). Full tables for the [full-data comparison](/codes/long_history/outputs/results_titans.md) and [matched-label pilot](/codes/long_history/outputs/results_titans_variants.md), plus reproduction commands in the README, are in the repository.

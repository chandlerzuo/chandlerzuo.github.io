---
layout: post
title: Long User Histories in Recommenders - Memory in the Weights or Memory in the Input?
author: <a href="http://chandlerzuo.github.io/">Chandler</a>
topic: ml
---

A recommender that knows what you watched three years ago can do better than one that only knows what you watched last night. There are two common ways to give it that knowledge.

1. **Memory in the weights.** Train the model continually, month after month, on all historical data. Each training example carries only a short sequence of recent events, but each user also has an ID embedding, and years of gradient updates leave their mark on it.
2. **Memory in the input.** Train only on a recent window of data, say the last year, but give every example a long user-history feature: the last several hundred events, however old they are.

The raw information is the same in both cases. Every event the user ever produced is somewhere in the data. So which one works better?

The question resembles one from large language models, where longer context windows have helped. There is a difference, though. An LLM's context usually carries information the model never saw in training. In a recommender, a user's old events were already in the training data. If the model has trained on them, why should it also need to read them?

This post first works through what the theory says, then tests it on 32 million real ratings, with every arm given the same training compute. The short version: neither approach in the question wins. The best model on this data reads only the last 10 events, has no user ID, and is trained for many epochs on the most recent year of labels. It beats the memory-in-the-weights arm by 8% and the memory-in-the-input arm by 19%. Long histories, user IDs and long label windows each lose for their own reasons. A follow-up in section 9 asks whether a model trained the first way can simply be handed a long history at serving time. It cannot.

**1. Two places to keep a user's past**

Write user $$u$$'s history as a time-ordered sequence of events $$x_{u,1}, x_{u,2}, \dots$$, where each event is an item together with its rating and time. The task is to predict the next item $$y = x_{u,t+1}$$.

*Memory in the weights.* The model is

$$p_\theta\big(y \mid x_{u,t-k+1:t},\; \theta_u\big),$$

with a short window of $$k$$ recent events and a per-user vector $$\theta_u$$. Shared weights $$\theta$$ and user vectors $$\theta_u$$ are fit by one chronological pass of SGD over every label since the beginning. Anything older than $$k$$ events can influence the prediction only through $$\theta_u$$.

*Memory in the input.* The model is

$$p_\phi\big(y \mid x_{u,t-L+1:t}\big),$$

with a long window of $$L \gg k$$ events and no user parameters. The weights $$\phi$$ are fit only on labels from a recent window $$[T-W, T)$$, but the inputs to those labels reach back arbitrarily far.

**2. Why the theory favours memory in the input**

*A user vector is a statistic of the history.* After training, $$\theta_u$$ is a deterministic function of user $$u$$'s past events and the order SGD saw them in. A model that reads the history conditions on the events themselves. With unlimited capacity, the best predictor that sees the full history is at least as good as the best predictor that sees any statistic of it. This is the data processing inequality. The two are equal only if $$\theta_u$$ is a sufficient statistic, and a 64-dimensional vector shaped by a handful of gradient steps almost never is.

*Per-user estimation versus a shared encoder.* With memory in the weights, $$\theta_u$$ is a fixed effect estimated from user $$u$$'s own labels, so a user with 30 ratings gets a vector estimated from about 30 noisy gradient steps. With memory in the input, the map from history to preference is one function shared by everyone, so evidence pools across users. This is the argument that favours empirical Bayes over separate maximum-likelihood estimates. It also means the model works for a user it never saw in training, as long as their history is in the input.

*SGD forgets.* An event from 2019 contributed a few gradient steps to $$\theta_u$$ in 2019. Later steps then pulled the vector elsewhere. The optimiser's step sizes impose an implicit, uncontrolled decay on old events. A model that reads the history decides how much an old event matters through attention weights learned from data.

*Serving-time novelty exists in recommenders too.* Between the last training run and a request, users keep producing events. With memory in the weights, those reach the model only through the short window. With memory in the input, all of them are visible.

**3. Why memory in the weights can still win**

Those arguments concern each model's *approximation* error. There is also *estimation* error. The history encoder $$\phi$$ is learned only from labels inside its window, and a short window removes old labels from *every* part of the model: item embeddings and sequence patterns, not just long-term user memory. Roughly,

$$R_{\text{input}} \approx \varepsilon_{\text{approx}}(\text{full history}) + \varepsilon_{\text{est}}(n_W), \qquad R_{\text{weights}} \approx \varepsilon_{\text{approx}}(\theta_u) + \varepsilon_{\text{est}}(n_{\text{all}}).$$

What is $$n$$ here? Labels are not independent. A user's ratings within a session are highly correlated, so the data are clustered by user, and the effective sample size behaves more like the number of distinct users than the number of labels. This is the design effect familiar from survey sampling. A short window can be poor in labels, poor in users, or both. Old labels also come from an older distribution, which argues *for* a short window. Which effect wins is an empirical question.

**4. The LLM analogy, revisited**

The intuition that "the old events are already in the training data, so the model already knows them" is weaker than it sounds. In LLMs, facts that appear only a few times in pretraining are [learned poorly](https://arxiv.org/abs/2211.08411) even though they were seen, while the same document placed in context is used reliably. Each of a user's events is a long-tail fact of this kind: it appears once, as one label among billions. Having *seen* the data in training does not make it *retrievable* at prediction time. This is part of why long-sequence models such as [DIN](https://arxiv.org/abs/1706.06978), [SIM](https://arxiv.org/abs/2006.05639), [TWIN](https://arxiv.org/abs/2302.02352) and [HSTU](https://arxiv.org/abs/2402.17152) have reported gains in production systems that already trained continually with user IDs.

**5. An experiment on MovieLens-32M**

*Data.* [MovieLens-32M](https://grouplens.org/datasets/movielens/) has 32.0 million ratings by 200,948 users of 84,432 movies, from 1995 to October 2023. Each user is a time-ordered sequence of (movie, rating, time) events. Ties at the same second are broken randomly, because many users rate in bulk. The 22,448 movies with at least 20 ratings before the cutoff form the vocabulary.

*Protocol.* Training labels are all ratings before 1 December 2022, and December 2022 is validation. Every model is frozen and evaluated on 2023: up to 10 randomly chosen 2023 ratings per user, for 75,322 test events from 8,774 users. 3,419 of those users are new in 2023, and 54.6% of test events come from users with earlier history. At each test event the model reads the user's true history up to that moment and ranks all 22,448 movies, except those the user has already rated. The metric is NDCG@10. Confidence intervals come from a bootstrap that resamples users, and differences between arms are paired on the same test events. A second seed of the same arm moves the score by up to 0.003, more than the intervals imply, so they understate training noise.

*Model.* Every arm uses [SASRec](https://arxiv.org/abs/1808.09781), the standard self-attentive sequential recommender: item embeddings scaled by $$\sqrt{d}$$ plus learned absolute position embeddings, two causal self-attention layers of dimension 64 with one head, and a softmax over all items that reuses the item embeddings. The model reads at most the last $$L$$ events. As in SASRec, training cuts each user's sequence into chunks of $$L$$ events and predicts the next item at every position. One deviation from the original is the loss: all arms use the full-catalogue softmax instead of one sampled negative. Arms with a user ID add a per-user vector to the final hidden state. That vector starts at zero and is updated with row-wise Adagrad, so it moves only when the user has labels in a batch, as in production embedding tables. Its learning rate was tuned on validation for the first architecture tried (section 7) and reused here.

*Arms.* Every arm is named by four settings, written like `ID, 28y, 1 ep, L=10`:

- **user ID**: whether the model has a per-user vector (`ID` or `no ID`);
- **years of training labels**: the last 3 months (`3mo`), 1 year (`1y`) or 4 years (`4y`) before the cutoff, or all 28 years (`28y`);
- **epochs** (`ep`): how many times the model passes over its labels;
- **history length** $$L$$: how many past events the model reads, from 10 to 800.

The 28-year arms are trained the way recurring training works: one pass in time order, month by month, with each month's labels seen once (`28y, 1 ep`). That costs 31 million label passes. Each shorter-window arm is trained from scratch on its window in shuffled order, in two versions. One gets *the same* 31 million label passes, as many epochs as that budget buys: 151 for 3 months, 34 for 1 year, 6 for 4 years. The other gets a single epoch. Comparing the two separates the effect of the label window from the effect of repeating it. Multi-epoch arms keep the best of about 30 validation checks.

The two approaches in the question are `ID, 28y, 1 ep, L=10` (memory in the weights) and `no ID, 1y, 34 ep, L=800` (memory in the input). The other arms change one or two settings at a time.

*Compute.* Equal label passes are not equal FLOPs: a longer history costs more attention per label. Section 8 therefore also compares arms on two FLOP counts, computed analytically from each arm's exact training segments. *Training FLOPs* count the forward and backward pass over every label pass up to the kept checkpoint. *Serving FLOPs* count one forward pass over the last $$L$$ events plus one row of the softmax, which is the cost of answering one request.

**6. Results**

<img src="https://raw.githubusercontent.com/chandlerzuo/chandlerzuo.github.io/master/codes/long_history/outputs/fig2_arms.png" width="740" style="display:block; margin:1.5em auto;" />

*Memory in the weights beats memory in the input, and neither is best.* `ID, 28y, 1 ep, L=10` scores 0.0960, and `no ID, 1y, 34 ep, L=800` scores 0.0869 (0.0849 with a second seed). On the same test events, the difference is −0.0091 [−0.0106, −0.0076]. The best arm, `no ID, 1y, 34 ep, L=10`, scores 0.1038. That is +0.0078 [+0.0064, +0.0092] over the memory-in-the-weights arm, from a model that has neither a user ID nor a long history, trained on 3% of the labels. All three are far above recommending last month's most popular movies (0.0350).

**6.1 Epochs matter more than anything else**

<img src="https://raw.githubusercontent.com/chandlerzuo/chandlerzuo.github.io/master/codes/long_history/outputs/fig1_grid.png" width="760" style="display:block; margin:1.5em auto;" />

The right panel trains every window for one epoch. Then the ranking is simply by the number of labels. At $$L = 10$$, 28 years scores 0.0906, 4 years 0.0637, 1 year 0.0286 and 3 months 0.0125. A single pass over a short window leaves the model badly undertrained.

The left panel spends the same compute on every window. Repeating the labels changes everything. `no ID, 1y, 34 ep, L=10` gains +0.0752 [+0.0729, +0.0778] over `no ID, 1y, 1 ep, L=10`, and the 3-month window gains about as much. Across all windows and history lengths, the extra epochs add 0.03–0.08. With equal compute, the 1-year window beats one pass over all 28 years by +0.0132 [+0.0119, +0.0147] at $$L = 10$$. Older labels are not worthless, but a pass over 1995–2021 does less for a 2023 test than 33 more passes over 2022. The window has a sweet spot: 3 months, even at 151 epochs, falls to 0.0874, because so few labels start to overfit.

**6.2 Recency, not the number of users**

A short window has fewer labels, more recent labels and fewer distinct users. Section 3 suggested that the number of distinct users might be what counts, because a user's ratings are highly correlated. To test this, three `no ID, 34 ep, L=50` arms train on the same number of labels, about 915,000 (the size of the 1-year window), drawn at random from the last 1 year, the last 4 years or all 28 years. Each was trained with two seeds. Only the labels are subsampled: every training example still reads its user's full true history.

<img src="https://raw.githubusercontent.com/chandlerzuo/chandlerzuo.github.io/master/codes/long_history/outputs/fig6_control.png" width="640" style="display:block; margin:1.5em auto;" />

| ~915k labels drawn from | distinct users | test NDCG@10 (two seeds) |
|---|---|---|
| last 1 year | 9,904 | 0.1011, 0.1015 |
| last 4 years | 31,989 | 0.0926, 0.0929 |
| all 28 years | 160,394 | 0.0694, 0.0721 |

More users do not help. The 4-year subsample covers three times as many users as the 1-year window and scores −0.0085 [−0.0102, −0.0069] lower. Spreading the labels over 28 years covers sixteen times as many and scores −0.0317 lower. At a fixed budget of labels, what matters is how *recent* they are. The label set the model learns from should look like the period it will serve.

**6.3 Long histories are used, but do not help**

At equal compute, every window scores best at $$L = 10$$ and worst at $$L = 800$$ (figure above). With the 1-year window, reading 10 events beats reading 800 by +0.0169 [+0.0155, +0.0184]. With all 28 years, 800 events lose 0.0146 against 10.

<img src="https://raw.githubusercontent.com/chandlerzuo/chandlerzuo.github.io/master/codes/long_history/outputs/fig5_truncation.png" width="640" style="display:block; margin:1.5em auto;" />

The long-history models do use what they read. Give the trained `no ID, 1y, 34 ep, L=800` only its last $$L'$$ events at test time, and its score falls from 0.0869 to 0.0804 at $$L'=10$$. It rises steadily up to about 400 events (0.0873). So the far past carries some signal, and the model learns to read it. It just learns less from each label than a model that spends the same compute on short histories.

**6.4 The user ID helps only in one regime**

| change | test NDCG@10 | vs same arm without ID |
|---|---|---|
| `ID, 28y, 1 ep, L=10` vs `no ID, 28y, 1 ep, L=10` | 0.0960 vs 0.0906 | **+0.0055** [+0.0044, +0.0065] |
| `ID, 28y, 1 ep, L=800` vs `no ID, 28y, 1 ep, L=800` | 0.0692 vs 0.0759 | −0.0068 [−0.0079, −0.0056] |
| `ID, 1y, 34 ep, L=10` vs `no ID, 1y, 34 ep, L=10` | 0.0820 vs 0.1038 | −0.0218 [−0.0233, −0.0204] |

A user vector helps only under one chronological pass with a short history. Each user's vector is then updated when the user is active, and never revisited, so it acts as a running summary of what the short window cannot see. Repeat the labels 34 times and each user's vector is fit to a few dozen ratings over and over: a fixed effect estimated from too little data, which overfits. Combine it with an 800-event history and the vector duplicates what the attention already reads. The theory in section 2 called a user vector a weak statistic of the history. Here it is a useful one only when nothing better is available.

The *order* of training matters as much as the ID. `ID, 28y, 1 ep, L=10` trained in shuffled rather than time order, with the same labels and compute, scores 0.0789, which is −0.0171 [−0.0186, −0.0155]. A chronological pass ends on the most recent months, so the final weights are tuned to the period closest to the test. That is the same recency effect as in section 6.2, obtained here from the order of training rather than from the choice of labels. Recurring training gets it for free.

**6.5 Who gains**

<img src="https://raw.githubusercontent.com/chandlerzuo/chandlerzuo.github.io/master/codes/long_history/outputs/fig3_away.png" width="720" style="display:block; margin:1.5em auto;" />

The theory predicts that memory in the input should matter most for users who return after a long absence, whose user vector is out of date while a long-history model can still read everything. The data do not show this. Among users away for more than a year, `no ID, 1y, 34 ep, L=800` scores 0.078, against 0.092 for `ID, 28y, 1 ep, L=10` and 0.095 for `no ID, 1y, 34 ep, L=10`. The best arm leads in every group, by similar margins for new and returning users (+0.0077 and +0.0078 over `ID, 28y, 1 ep, L=10`).

<img src="https://raw.githubusercontent.com/chandlerzuo/chandlerzuo.github.io/master/codes/long_history/outputs/fig4_length.png" width="680" style="display:block; margin:1.5em auto;" />

By history length, the long-history arm closes the gap only for the heaviest users. Among users with 1,000 or more prior events, it scores 0.041, slightly above `ID, 28y, 1 ep, L=10` (0.040), but still below `no ID, 1y, 34 ep, L=10` (0.052).

**7. Why SASRec, and a lesson about input scale**

The first version of this experiment used a different architecture, which I'll call RoPE-RT. It is a two-layer transformer with rotary positions, whose input tokens add three embeddings: item, rating and time gap since the previous event. On paper, it has strictly more information than SASRec. In practice, it scored 0.0658 at `no ID, 1y, 34 ep, L=10`, against SASRec's 0.1038, and some of its conclusions about user IDs and label windows did not replicate. Changing RoPE-RT one step at a time towards SASRec shows why:

| `no ID, 1y, 34 ep, L=10` | test NDCG@10 |
|---|---|
| RoPE-RT | 0.0658 |
| + learned absolute positions instead of rotary | 0.0503 |
| + SASRec-style training chunks | 0.0817 |
| + item-only tokens (no rating or time-gap embeddings) | 0.1026 |
| + item embeddings scaled by $$\sqrt{d}$$ | **0.1035** |
| + all four | 0.1036 |
| SASRec | 0.1038 |
| RoPE-RT with rating and time-gap tables initialised at std 0.05, nothing else changed | **0.1056** |
| RoPE-RT with separate input and output item tables, nothing else changed | 0.0946 |

Scaling the item embedding by $$\sqrt{d}$$ is enough to match SASRec. So is removing the rating and time-gap tokens. Both remove the same problem. RoPE-RT's item embeddings start with standard deviation 0.05, while its rating and time-gap tables start at PyTorch's default of 1, so at initialisation the item identity is about 4% of the input token's norm. It barely recovers:

| model | item part | rating part | time-gap part | position part | item share of token norm |
|---|---|---|---|---|---|
| RoPE-RT, at initialisation | 0.40 | 8.00 | 8.00 | – | 4% |
| RoPE-RT, after 34 epochs | 0.97 | 6.13 | 5.81 | – | **11%** |
| RoPE-RT with side tables at std 0.05, after 34 epochs | 0.87 | 0.22 | 0.23 | – | 94% |
| RoPE-RT with untied item tables, after 34 epochs | 2.85 (output table 0.82) | 3.93 | 4.38 | – | 44% |
| RoPE-RT + $$\sqrt{d}$$ scaling, after 34 epochs | 7.02 | 4.45 | 4.35 | – | 75% |
| SASRec, after 34 epochs | 6.31 | – | – | 3.79 | 86% |

The item table is also the output layer: every logit is $$h \cdot e_i$$. Growing item vectors so they can be heard at the input would rescale every score at the output, so the optimiser leaves them small. The attention then mostly sees "which rating, how long ago", with the movie identity as a faint signal on top. SASRec's $$\sqrt{d}$$ factor enlarges the item at the input only. Adding learned positions, another table with standard deviation 1, makes RoPE-RT worse (0.0503), as this explanation predicts. Two direct checks confirm the cause. Starting RoPE-RT's rating and time-gap tables at the item's scale, and changing nothing else, gives 0.1056, slightly above SASRec (+0.0018 [+0.0005, +0.0030], within seed noise). The item then holds 94% of the token norm. Giving the softmax its own item table, so the input table no longer doubles as the output layer, gives 0.0946. The input item vectors then grow threefold (norm 2.85), while the separate output table stays small (0.82). The two roles really were pulling the shared table in opposite directions. Once the scale is fixed, the rating and time-gap features add little: 0.1035–0.1056 with them, 0.1038 for SASRec without them.

The lesson for long-history models is broader than this bug. Every feature summed into a token competes with the item identity for the token's norm. A model whose items are drowned out reads *any* length of history badly, and its conclusions about history length, user IDs or label windows say more about its input layer than about the data. All results in this post use SASRec.

**8. Training and serving compute**

<img src="https://raw.githubusercontent.com/chandlerzuo/chandlerzuo.github.io/master/codes/long_history/outputs/fig9_train_flops.png" width="720" style="display:block; margin:1.5em auto;" />

Against training FLOPs, the frontier of best scores is made almost entirely of short histories with many epochs (squares). One pass over all 28 years costs about $$2.9 \times 10^{14}$$ FLOPs at $$L = 10$$. The best arm, `no ID, 1y, 34 ep, L=10`, reaches a higher score with less, $$2.1 \times 10^{14}$$, because its best validation checkpoint came before the end of its budget. The full-catalogue softmax dominates the cost of short-history arms: each predicted position costs $$2dV \approx 2.9$$ million FLOPs, against about 0.2 million for the transformer per token. A history of 800 events adds attention on top and raises training cost by 1.8–3.5×, for lower scores. Single-epoch arms are cheap, but on this data their scores are poor until the label count reaches decades of data.

<img src="https://raw.githubusercontent.com/chandlerzuo/chandlerzuo.github.io/master/codes/long_history/outputs/fig10_infer_flops.png" width="720" style="display:block; margin:1.5em auto;" />

Serving cost depends only on the history length. A request costs $$4.9 \times 10^6$$ FLOPs at $$L = 10$$, mostly the softmax, and $$3.2 \times 10^8$$ at $$L = 800$$, 66 times more. Here the cheapest history length is also the best at every training setting, so there is no trade-off to manage. On data with real long-range signal, this plot is where a trade-off would show up: the question would become whether the extra score at large $$L$$ is worth 66 times the serving compute.

**9. Follow-up: a long history at serving time only**

A natural compromise is to keep `ID, 28y, 1 ep, L=10` exactly as trained and give it a long history *only at inference*. Serving features are cheap to extend, and retraining is expensive. In LLM terms, this is extending the context window of a trained model without retraining it on long contexts.

SASRec's learned position table has only $$L = 10$$ entries, so a longer input needs a rule for the extra positions. I tried two, with every setting chosen on the December 2022 validation set:

1. **Clamp.** Every event older than the 10 most recent shares the earliest learned position.
2. **Interpolate.** Stretch the 10 learned position embeddings over the $$L'$$ events, the standard training-free context-extension trick for learned positions.

For contrast, I also fine-tuned `ID, 28y, 1 ep, L=10` on the last year of labels with a longer history ($$L$$ = 50 or 200), keeping its user vectors frozen and extending its position table from the learned one. The fine-tuning has a control that matters: the same fine-tuning with the history still at 10 events. Without it, any gain from fine-tuning would be credited to the longer history when it might come from the extra training alone.

<img src="https://raw.githubusercontent.com/chandlerzuo/chandlerzuo.github.io/master/codes/long_history/outputs/fig7_infer_only.png" width="640" style="display:block; margin:1.5em auto;" />

*A longer history at serving time hurts.* At 50 events, `ID, 28y, 1 ep, L=10` falls from 0.0960 to 0.0902 with clamped positions and to 0.0878 with interpolated ones. `no ID, 28y, 1 ep, L=50` behaves the same way beyond 50. Validation picks "do not extend" every time. The attention was learned on short histories, and it does not transfer to key counts and positions it never saw. This is the train/serve mismatch that LLM context extension has to fight, and here it wins.

<img src="https://raw.githubusercontent.com/chandlerzuo/chandlerzuo.github.io/master/codes/long_history/outputs/fig8_on_top_of_A.png" width="720" style="display:block; margin:1.5em auto;" />

*Fine-tuning helps, but not because of the longer history.* Each fine-tuning run starts from `ID, 28y, 1 ep, L=10`, trains for 1, 3 or 11 more epochs on the last year of labels (about 915,000), and keeps the best of several validation checks:

| arm | test NDCG@10 | vs `ID, 28y, 1 ep, L=10` | 95% CI | returning users | new users |
|---|---|---|---|---|---|
| `ID, 28y, 1 ep, L=10`, as trained | 0.0960 | – | – | – | – |
| … + 1 ep on last 1y at L=10 (control) | 0.0951 | −0.0009 | [−0.0018, −0.0000] | +0.0006 | −0.0027 |
| … + 1 ep on last 1y at L=50 | 0.0918 | −0.0042 | [−0.0053, −0.0031] | −0.0009 | −0.0082 |
| … + 1 ep on last 1y at L=200 | 0.0900 | −0.0060 | [−0.0072, −0.0049] | −0.0022 | −0.0106 |
| … + 3 ep on last 1y at L=10 (control) | 0.0990 | +0.0029 | [+0.0020, +0.0039] | +0.0056 | −0.0002 |
| … + 3 ep on last 1y at L=50 | 0.0962 | +0.0002 | [−0.0009, +0.0012] | +0.0026 | −0.0028 |
| … + 3 ep on last 1y at L=200 | 0.0905 | −0.0056 | [−0.0067, −0.0043] | −0.0004 | −0.0118 |
| … + 11 ep on last 1y at L=10 (control) | **0.1025** | +0.0065 | [+0.0054, +0.0076] | +0.0091 | +0.0034 |
| … + 11 ep on last 1y at L=50 | 0.1015 | +0.0054 | [+0.0043, +0.0066] | +0.0073 | +0.0032 |
| … + 11 ep on last 1y at L=200 | 0.0980 | +0.0020 | [+0.0007, +0.0031] | +0.0062 | −0.0031 |
| `no ID, 28y, 1 ep, L=50`, from scratch | 0.0879 | −0.0081 | [−0.0093, −0.0069] | −0.0073 | −0.0091 |

At every number of epochs, the control with the 10-event history does best. After 11 epochs, it reaches 0.1025 (+0.0065), close to the best arm trained from scratch. The same fine-tuning with 50 events reaches 0.1015, and with 200 events 0.0980. The gain is the extra epochs on the most recent labels, the lesson of section 6.1 again. The longer history rides along without contributing, and the more of it there is, the more it gets in the way.

So, on this data, the answer to "is it beneficial to add long-sequence data at inference only?" is no:

- **Feeding a longer sequence into a model trained on short ones makes it worse.** Validation correctly refuses to do it.
- **A long history needs training-time exposure before it can contribute anything.** Even then, it contributed nothing beyond what the same extra training gave without it.

**10. What this says about the original question**

The question pitted a long *label* window against a long *feature* window, as if they were two ways of delivering the same information. On this data, neither is what drives performance:

- **How the compute is spent matters most.** Many epochs over the most recent year beat one pass over 28 years at equal compute, and single-epoch training on a short window is far worse than either. Recurring training's one pass is a poor use of a fixed budget, except that its chronological order is a large free advantage (+0.017 over shuffled).
- **Recency beats coverage.** At a fixed number of labels, more recent labels win, and more distinct users do not help.
- **Memory in the input was read but not useful.** Models trained with 800 events use up to a few hundred of them, yet every arm does best at 10–50.
- **Memory in the weights helps in one regime only.** A user ID adds 6% under a single chronological pass with a short history, and hurts with many epochs or long histories.
- **Input-layer details can decide the comparison.** An architecture whose item signal is drowned by side features reached different conclusions on user IDs and label windows.

Industrial systems sit in a different regime. There, a short window still holds billions of labels and most active users, long-range taste is real, and models use candidate-aware attention to retrieve the relevant parts of a long history. That is where published long-sequence models report their gains, and nothing here contradicts them. The lessons that should transfer:

- Treat epochs over recent data as a tuning knob, and compare windows at equal compute, not equal epochs.
- Keep the final updates on the most recent data, by time order or by the choice of window.
- Tune the history length rather than maximising it, and plot the score against serving FLOPs.
- Check how much of the input token's norm the item identity actually holds.
- Do not expect a user ID to stand in for a user's history.

**11. Caveats**

- MovieLens ratings are not consumption. Many users rate in bulk at sign-up, and returning users mostly rate recent releases. Long-range taste may simply matter less here than in e-commerce or video feeds.
- SASRec produces one user vector and scores all items against it. It has no candidate-aware attention, the mechanism that lets DIN, SIM and TWIN look up the parts of a history relevant to *this* item. That mechanism is where long histories should matter most, and it is not tested here.
- The model is small, and every arm gets the same moderate compute budget. Some multi-epoch arms were still improving at the end of their budget. A larger budget or model could favour longer histories.
- Most arms were run with one seed. The two-seed arms differ by up to 0.003, so differences smaller than about 0.004 should not be read as real.

The code, which downloads the data and reproduces every number and figure, is at
[github.com/chandlerzuo/chandlerzuo.github.io/tree/master/codes/long_history](https://github.com/chandlerzuo/chandlerzuo.github.io/tree/master/codes/long_history).

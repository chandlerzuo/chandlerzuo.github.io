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

This post first works through what the theory says, then tests it on 32 million real ratings under equal training compute. The short version: the theory is right that the user ID is a weak form of memory, but on this data the decisive choice turned out to be neither of the two in the question. It was *which labels the model is trained on*. A follow-up in section 8 asks whether a model trained the first way can simply be handed a long history at serving time. It cannot.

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

*Protocol.* Training labels are all ratings before 1 December 2022, and December 2022 is validation. Every model is frozen and evaluated on 2023: up to 10 randomly chosen 2023 ratings per user, for 75,322 test events from 8,774 users. 3,419 of those users are new in 2023, and 54.6% of test events come from users with earlier history. At each test event the model reads the user's true history up to that moment and ranks all 22,448 movies, except those the user has already rated. The metric is NDCG@10. Confidence intervals come from a bootstrap that resamples users. (Two seeds of the same arm differ by up to 0.0016, slightly more than these intervals imply, so they understate training noise.)

*Model.* Every arm uses the same small next-item model: a two-layer causal transformer with dimension 64 and rotary position embeddings. Its input tokens sum embeddings of the item, the rating and the log time gap since the previous event, and its output is a softmax over all items with tied item embeddings. The attention is banded so that the model reads *exactly* the last $$L$$ events. Arms with a user ID add a per-user vector to the output. That vector starts at zero and is updated with row-wise Adagrad, so it moves only when the user has labels in a batch, as in production embedding tables. Its learning rate was tuned on validation.

*Arms and compute.* Every arm is named by four settings, written like `ID, 28y, 1 ep, L=10`:

- **user ID**: whether the model has a per-user vector (`ID` or `no ID`);
- **years of training labels**: the last 3 months, 1 year (`1y`) or 4 years (`4y`) before the cutoff, or all 28 years (`28y`);
- **epochs**: how many times the model passes over its labels (`ep`);
- **history length** $$L$$: how many past events the model reads, from 10 to 800.

The 28-year arms are trained the way recurring training works: one pass in time order, month by month, with each month's labels seen once (`28y, 1 ep`). That costs 31 million label passes. Every arm gets *the same* 31 million label passes. An arm with a shorter window is trained from scratch on it, in shuffled order, for as many epochs as that budget buys: 151 for 3 months, 34 for 1 year, 6 for 4 years. Each keeps the best of about 30 validation checks. An earlier version of this experiment used early stopping instead, and that version understated the short-window arms badly: validation improves slowly, with long flat stretches, and early stopping quit during them.

The two approaches in the question correspond to `ID, 28y, 1 ep, L=10` (memory in the weights) and `no ID, 1y, 34 ep, L=800` (memory in the input). The other arms change one or two settings at a time.

**6. Results**

<img src="https://raw.githubusercontent.com/chandlerzuo/chandlerzuo.github.io/master/codes/long_history/outputs/fig2_arms.png" width="740" style="display:block; margin:1.5em auto;" />

*Memory in the weights beats memory in the input, by about 20%.* `ID, 28y, 1 ep, L=10` scores 0.0686, and `no ID, 1y, 34 ep, L=800` scores 0.0553 (0.0547 with a second seed). On the same test events, the difference is −0.0133 with a 95% interval of [−0.0145, −0.0120]. Both are far above recommending last month's most popular movies (0.0350). Yet neither of the two features named in the question accounts for the difference.

**6.1 The user ID does nothing useful**

Dropping the user ID from `ID, 28y, 1 ep, L=10` gives `no ID, 28y, 1 ep, L=10`, which scores 0.0704: +0.0019 overall, and −0.0005 [−0.0019, +0.0009] for returning users, the users the ID is meant to help. With a 1-year window the ID is actively harmful: `ID, 1y, 34 ep, L=10` is 0.0147 [0.0133, 0.0160] below `no ID, 1y, 34 ep, L=10`, because most users' vectors are then estimated from a handful of updates. With an 800-event history it hurts even more: `ID, 28y, 1 ep, L=800` is 0.0232 below `no ID, 28y, 1 ep, L=800`. The theory in section 2 said a user vector would be a weak summary of a user's past. Here it is worse than weak: it is noise the model must learn to ignore.

What does matter is the *order* of training. `ID, 28y, 1 ep, L=10` trained in shuffled rather than time order, with the same labels and compute, scores 0.0556, which is −0.0130 [−0.0144, −0.0116]. A chronological pass ends on the most recent months, so the final weights are tuned to the period closest to the test. Recurring training gets this recency weighting for free.

**6.2 Long histories help up to about 50 events, then hurt**

<img src="https://raw.githubusercontent.com/chandlerzuo/chandlerzuo.github.io/master/codes/long_history/outputs/fig1_grid.png" width="620" style="display:block; margin:1.5em auto;" />

Across label windows, reading 50 events beats reading 10 by a little (+0.0018 [+0.0010, +0.0026] with all labels). Reading 800 is clearly worse than reading 50: −0.0086 with all labels and −0.0109 [−0.0121, −0.0098] with the 1-year window. Most of `no ID, 1y, 34 ep, L=800`'s deficit therefore comes from reading *too much* history for this model, not from its label window. `no ID, 1y, 34 ep, L=50` scores 0.0663, only 0.0023 below `ID, 28y, 1 ep, L=10`.

<img src="https://raw.githubusercontent.com/chandlerzuo/chandlerzuo.github.io/master/codes/long_history/outputs/fig5_truncation.png" width="640" style="display:block; margin:1.5em auto;" />

The long-history models do use their history. When the trained `no ID, 1y, 34 ep, L=800` is given only the last $$L'$$ events at test time, its score rises from 0.0517 at $$L'=10$$ to 0.0568 at $$L'=100$$, then falls back to 0.0553 at $$L'=800$$. `no ID, 28y, 1 ep, L=800` improves steadily up to 800 events (0.0605 to 0.0637). So the far past carries some signal, but a small model trained on a year of labels cannot separate it from the noise. Changing how many targets share a training segment, or adding an [ALiBi](https://arxiv.org/abs/2108.12409) recency bias, did not change this.

**6.3 The label window matters through which users it contains**

Moving from `no ID, 1y, 34 ep, L=50` to `no ID, 28y, 1 ep, L=50` gains 0.0060 [0.0048, 0.0071]. A short window has fewer labels, more recent labels and fewer distinct users. To separate these, three `no ID, 34 ep, L=50` arms train on the same number of labels, about 915,000 (the size of the 1-year window), drawn at random from the last 1 year, the last 4 years or all 28 years. Each was trained with two seeds and the same compute. Only the labels are subsampled: every training example still reads its user's full true history.

<img src="https://raw.githubusercontent.com/chandlerzuo/chandlerzuo.github.io/master/codes/long_history/outputs/fig6_control.png" width="640" style="display:block; margin:1.5em auto;" />

| ~915k labels drawn from | distinct users | NDCG@10 (two seeds) |
|---|---|---|
| last 1 year | 9,904 | 0.0663, 0.0647 |
| last 4 years | 31,989 | 0.0815, 0.0802 |
| all 28 years | 160,394 | 0.0629, 0.0616 |

Three things stand out:

- **Users matter more than labels.** `no ID, 17% of 4y, 34 ep, L=50` beats `no ID, 1y, 34 ep, L=50` by +0.0153 [+0.0138, +0.0167] with the same number of labels. It also beats `no ID, 4y, 6 ep, L=50`, which uses *every* label in the 4-year window (5.3 million of them from 33,036 users), by +0.0107 [+0.0093, +0.0120] at the same compute. The full window adds labels per user, not users, and spends its compute on six passes over correlated labels instead of 34 passes over decorrelated ones. This is the clustered-sample argument of section 3, and it is why [YouTube's recommender](https://dl.acm.org/doi/10.1145/2959100.2959190) generated a fixed number of training examples per user rather than letting heavy users dominate the loss.
- **Age matters too.** Spreading the same labels over all 28 years reaches five times as many users but does worse than 4 years, by −0.0186. Ratings from 1996–2010 come from a different site, a different catalogue and different users.
- **The best arm is neither of the two in the question.** `no ID, 17% of 4y, 34 ep, L=50` scores 0.0815. That is 19% above `ID, 28y, 1 ep, L=10`, a gain of +0.0129 [+0.0115, +0.0144].

**6.4 Who gains**

<img src="https://raw.githubusercontent.com/chandlerzuo/chandlerzuo.github.io/master/codes/long_history/outputs/fig3_away.png" width="720" style="display:block; margin:1.5em auto;" />

The theory predicts that memory in the input should matter most for users who return after a long absence: their user vector is out of date, while a long-history model can still read everything. The data do not show this. `ID, 28y, 1 ep, L=10` beats `no ID, 1y, 34 ep, L=800` in every bucket by similar margins, including users who had been away for more than a year (0.068 against 0.055). Nearly all the gains between the better arms come from *new* users, whose first ratings follow MovieLens's onboarding pages and are predictable from other users' onboarding sessions. For returning users, the best arm in the experiment ties `ID, 28y, 1 ep, L=10`: +0.0015 [−0.0004, +0.0033]. Returning users mostly rate recent releases. A 30-day popularity ranking scores 0.0418 for them, close to `ID, 28y, 1 ep, L=10`'s 0.0445. MovieLens has little long-range taste for either kind of memory to capture.

<img src="https://raw.githubusercontent.com/chandlerzuo/chandlerzuo.github.io/master/codes/long_history/outputs/fig4_length.png" width="680" style="display:block; margin:1.5em auto;" />

By history length, the three arms keep their order at every level. The gap between `ID, 28y, 1 ep, L=10` and `no ID, 1y, 34 ep, L=800` is smallest for users with fewer than 20 prior events and widest for those with 20–49.

**7. What this says about the original question**

The question pitted a long *label* window against a long *feature* window, as if they were two ways of delivering the same information. The experiment suggests they are not substitutes, and that neither is what drives performance here.

- **Memory in the weights, via user IDs, earned nothing.** It was neutral at best and harmful with short windows or long inputs. What recurring training did provide was chronological order, which keeps the model tuned to the latest period.
- **Memory in the input helped a little, up to a point.** About 50 events was best for this model. Longer histories were used but added more noise than signal.
- **The label set mattered most.** What counts is how many *distinct users* the training labels cover and how recent they are, not how many labels there are. A short window loses because it covers few users. On MovieLens, a 1-year window holds 9,904 users out of 200,948, because the median user rates on a single day. A very long window loses because the old labels come from a different world.

Industrial systems sit in a different regime. There, a one-week window can still cover most active users, long-range taste is real, and models use candidate-aware attention to retrieve the relevant parts of a long history. That is where published long-sequence models report their gains, and nothing here contradicts them. The practical lessons that should transfer:

- Measure a training window by the users it covers, not its labels.
- Cap or subsample labels per user.
- Keep the final updates on the most recent data.
- Tune the history length rather than maximising it.
- Do not expect a user ID embedding to stand in for a user's history.

**8. Follow-up: a long history at serving time only**

If the label set matters most, a natural compromise is to keep `ID, 28y, 1 ep, L=10` exactly as trained and give it a long history *only at inference*. Serving features are cheap to extend, and retraining is expensive. In LLM terms, this is extending the context window of a trained model without retraining it on long contexts.

I tried two ways to do it, both on the trained `ID, 28y, 1 ep, L=10`, with every setting chosen on the December 2022 validation set:

1. **Widen the attention window.** Let the trained model attend to the last $$L'$$ events, for $$L'$$ from 25 to 800, with no other change.
2. **Widen with position interpolation.** Do the same, but compress the rotary positions by $$10/L'$$ so the model never sees a distance larger than in training. This is the standard training-free context-extension trick for LLMs.

For contrast, I also fine-tuned `ID, 28y, 1 ep, L=10` on the last year of labels with a longer history ($$L$$ = 50 or 200), keeping its user vectors frozen. The fine-tuning has a control that matters: the same fine-tuning with the history still at 10 events. Without it, any gain from fine-tuning would be credited to the longer history when it might come from the extra training alone.

<img src="https://raw.githubusercontent.com/chandlerzuo/chandlerzuo.github.io/master/codes/long_history/outputs/fig7_infer_only.png" width="640" style="display:block; margin:1.5em auto;" />

*Letting the model attend further back hurts, at every length.* `ID, 28y, 1 ep, L=10` falls from 0.0686 to 0.0523 at 50 events and to 0.0486 at 800. Position interpolation does not rescue it (0.0545 at 50 events, 0.0471 at 800). `no ID, 28y, 1 ep, L=50` behaves the same way beyond 50. Validation picks "do not widen" every time. The attention weights were learned on short distances, and they do not transfer to positions and key counts the model never saw. This is the train/serve mismatch that LLM context extension has to fight, and here it wins.

<img src="https://raw.githubusercontent.com/chandlerzuo/chandlerzuo.github.io/master/codes/long_history/outputs/fig8_on_top_of_A.png" width="720" style="display:block; margin:1.5em auto;" />

*Fine-tuning helps, but not because of the longer history.* Each fine-tuning run starts from `ID, 28y, 1 ep, L=10`, trains for a few more epochs on the last year of labels (about 915,000), and keeps the best of several validation checks. The user vectors stay frozen, so only the shared weights change. Within a given number of epochs, the only thing that varies is the history length during fine-tuning:

| arm | test NDCG@10 | vs `ID, 28y, 1 ep, L=10` | 95% CI | returning users | new users |
|---|---|---|---|---|---|
| `ID, 28y, 1 ep, L=10`, as trained | 0.0686 | – | – | – | – |
| … + 1 ep on last 1y at L=50 | 0.0669 | −0.0017 | [−0.0026, −0.0007] | −0.0029 | −0.0002 |
| … + 3 ep on last 1y at L=10 (control) | 0.0691 | +0.0005 | [−0.0004, +0.0015] | −0.0014 | +0.0028 |
| … + 3 ep on last 1y at L=50 | 0.0691 | +0.0005 | [−0.0004, +0.0015] | +0.0001 | +0.0010 |
| … + 3 ep on last 1y at L=200 | 0.0688 | +0.0003 | [−0.0007, +0.0012] | +0.0008 | −0.0004 |
| … + 11 ep on last 1y at L=10 (control) | **0.0776** | +0.0090 | [+0.0079, +0.0102] | +0.0037 | +0.0154 |
| … + 11 ep on last 1y at L=50 | 0.0765 | +0.0079 | [+0.0068, +0.0090] | +0.0028 | +0.0141 |
| … + 11 ep on last 1y at L=200 | 0.0745 | +0.0059 | [+0.0048, +0.0071] | +0.0030 | +0.0094 |
| `no ID, 28y, 1 ep, L=50`, from scratch | 0.0723 | +0.0037 | [+0.0025, +0.0049] | +0.0010 | +0.0069 |

After one epoch, switching to a 50-event history makes the model worse: it has not yet learned to use the extra positions, and it has partly unlearned its 10-event habits. After three epochs, every history length is back to roughly where it started. After eleven epochs, fine-tuning lifts the score by 13%, to 0.0776, above even `no ID, 28y, 1 ep, L=50` trained from scratch. But the best result is the *control*, which keeps the 10-event history. Against it, fine-tuning with a 50-event history costs 0.0011 [−0.0019, −0.0003], and with 200 events it costs 0.0031 [−0.0040, −0.0022]. The gain is the extra epochs on the most recent labels, the same lesson as section 6.3. The longer history rides along without contributing, and for new users it gets in the way.

So, on this data, the answer to "is it beneficial to add long-sequence data at inference only?" is no:

- **Feeding a longer sequence into a model trained on short ones makes it worse.** Validation correctly refuses to do it.
- **A long history needs training-time exposure before it can contribute anything.** Even then, it contributed nothing beyond what the same extra training gave without it.

The reason is the one from section 6.4: for returning MovieLens users, the far past carries little signal about the next rating.

**9. Caveats**

- MovieLens ratings are not consumption. Many users rate in bulk at sign-up, and returning users mostly rate recent releases. Long-range taste may simply matter less here than in e-commerce or video feeds.
- The model produces one user vector and scores all items against it. It has no candidate-aware attention, the mechanism that lets DIN, SIM and TWIN look up the parts of a history relevant to *this* item. That mechanism is where long histories should matter most, and it is not tested here.
- The model is small, and every arm gets the same moderate compute budget. Several arms were still improving at the end of their budget, the 4-year arms in particular. A larger budget or model could favour longer histories.
- Most arms were run with one seed. The two-seed arms differ by up to 0.0016, so differences smaller than about 0.003 should not be read as real.

The code, which downloads the data and reproduces every number and figure, is at
[github.com/chandlerzuo/chandlerzuo.github.io/tree/master/codes/long_history](https://github.com/chandlerzuo/chandlerzuo.github.io/tree/master/codes/long_history).

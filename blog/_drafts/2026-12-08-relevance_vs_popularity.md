---
layout: post
title: Relevance vs Popularity - What a Dot-Product Recommender Cannot Say
author: <a href="http://chandlerzuo.github.io/">Chandler</a>
topic: ml
---

*DRAFT. This post grew out of the experiments for [Long User Histories in Recommenders](/blog/2026/12/long_history). More experiments are planned; see section 7. Every result below uses RoPE-RT, which the long-history post found to have an input-scale flaw: its item embeddings start about 20 times smaller than its rating and time-gap embeddings, and stay at about 11% of the token norm after training. All of it must be re-checked on SASRec, which does not have the flaw, before publishing.*

A recommender's score for an item usually mixes two things: how *relevant* the item is to this user, and how *popular* it is overall. A good model needs both, but it also needs to keep them apart. A user who just watched three obscure documentaries wants a fourth obscure documentary, not the most popular film that happens to sit nearby in embedding space. This post shows that a standard transformer recommender with a dot-product output layer cannot keep them apart. Popularity ends up stored in the *length* of each item's embedding, and every relevance score the model computes is multiplied by it. It also shows what changes when the model is given a way to separate the two.

**1. Setup**

The model and data are the ones from the [long-history post](/blog/2026/12/long_history). The data is MovieLens-32M, with models trained on ratings before December 2022 and frozen, then tested on next-item prediction in 2023 with NDCG@10 over all 22,448 movies. The model is RoPE-RT `ID, 28y, 1 ep, L=10`. RoPE-RT is a two-layer causal transformer with rotary positions whose input tokens add item, rating and time-gap embeddings. This arm reads the user's last 10 events, has a per-user vector, and is trained by one pass over all 28 years of ratings in time order. Its logit for item $$i$$ is

$$z_i = h \cdot e_i,$$

where $$h$$ is the final hidden state (plus the user vector $$\theta_u$$) and $$e_i$$ is the item embedding, shared with the input. There is no per-item bias. All gains below are paired differences on the test set, with weights chosen on the December 2022 validation month and 95% intervals from a bootstrap over users. The test score of the model as trained is 0.0686.

**2. A free improvement**

Adding a training-free similarity score to the trained model's logits improves it:

$$\text{score}_i = z_i + \lambda \,\cos\!\big(e_i,\ \overline{\hat e}\big), \qquad \overline{\hat e} = \text{mean of } e_j / \lVert e_j \rVert \text{ over the user's recent liked items.}$$

Computed over the 10 events the model already reads, this adds +0.0020 [+0.0015, +0.0025] at the validation-chosen $$\lambda = 2$$. That is a 3% gain for a few lines of serving code, and nothing is retrained. Computed over older events the model *cannot* see, it adds only +0.0007. So the gain does not come from new information. The model already has it and fails to use it in this form.

**3. It is a form, not information**

Can the transformer represent this score itself? Partly. A head with a zero query attends uniformly, so it outputs the mean of its value vectors. With value and output maps near $$\lambda I$$, it adds $$\lambda \bar e$$ to $$h$$, and the logit gains $$\lambda\, e_i \cdot \bar e$$. The user vector can do the same, with $$\theta_u = \lambda \bar e_u$$. So the *dot-product* version of the retrieval score is inside the model's function class, and the model has learned it. After centring, its user vectors have cosine 0.53 with the mean embedding of each user's liked items, against 0.0005 for a random other user's mean, over 153,454 users. Adding the dot-product score again gains almost nothing (+0.0003).

The training objective would also reward the cosine version. On 2015 ratings, which the model was trained on, the in-window cosine blend helps even more (+0.0042). So the model fails to produce the score because it cannot express it, not because the data or the objective don't call for it.

**4. Which part the model cannot express**

The cosine normalises two things: the history mean and the candidate. They can be added one at a time:

| score added to the logits | representable by $$h \cdot e_i$$? | test gain |
|---|---|---|
| $$\bar e \cdot e_i$$ (dot) | yes | +0.0003 [+0.0001, +0.0006] |
| $$\overline{\hat e} \cdot e_i$$ (normalise history) | yes | +0.0007 [+0.0003, +0.0010] |
| $$\bar e \cdot \hat e_i$$ (normalise candidate) | **no** | +0.0016 [+0.0012, +0.0021] |
| $$\overline{\hat e} \cdot \hat e_i$$ (cosine) | no | +0.0020 [+0.0015, +0.0025] |

<img src="https://raw.githubusercontent.com/chandlerzuo/chandlerzuo.github.io/master/codes/long_history/outputs/rp_fig1_blend.png" width="640" style="display:block; margin:1.5em auto;" />

Normalising the history is representable, because each token is layer-normalised before attention reads it, and it gains little. Normalising the *candidate* carries the gain. Every logit the model produces is linear in $$e_i$$, so it scales with $$\lVert e_i \rVert$$, and no choice of $$h$$ can divide that out.

**5. Popularity lives in the norm**

<img src="https://raw.githubusercontent.com/chandlerzuo/chandlerzuo.github.io/master/codes/long_history/outputs/rp_fig2_norm_popularity.png" width="760" style="display:block; margin:1.5em auto;" />

Why should the norm matter? Because the model uses it to encode popularity (left panel). Spearman's correlation between $$\lVert e_i \rVert$$ and an item's number of ratings is −0.88: rarely rated movies have long embeddings, popular ones short. Write the logit as

$$z_i = \lVert e_i \rVert \,\big(h \cdot \hat e_i\big).$$

The direction term $$h \cdot \hat e_i$$ is the relevance of item $$i$$ to this user. The length $$\lVert e_i \rVert$$ multiplies it, and it is a popularity-dependent gain. A rare item's score is amplified in *both* directions. When the hidden state points towards it, it shoots up the ranking, and when it points away, it sinks. A popular item's short vector keeps its score near the middle whatever the user did. The user vector adds $$\theta_u \cdot e_i$$, which carries the same factor, so noise in $$\theta_u$$ moves rare items the most.

Relevance and popularity are therefore coupled *multiplicatively* through a single number per item. A score of the form "similar to what this user just liked, whatever its popularity" requires the direction without the length. The candidate-normalised blend supplies exactly that, and the dot-product head cannot.

**6. Letting the model separate them**

If the output layer is the obstacle, giving it the missing term should let training learn it. The same model was retrained (`ID, 28y, 1 ep, L=10`, same data and schedule) with three alternative heads:

| output head | Spearman(norm, popularity) | validation | test | change vs dot head: returning / new users | blend gain on top |
|---|---|---|---|---|---|
| $$h \cdot e_i$$ | −0.88 | 0.0506 | 0.0686 | – | +0.0020 [+0.0015, +0.0025] |
| $$h \cdot e_i + b_i$$ | −0.86 | 0.0517 | 0.0694 | +0.0009 / +0.0008 | +0.0027 [+0.0020, +0.0033] |
| $$h \cdot e_i + (W_c h) \cdot \hat e_i$$ | −0.03 | 0.0546 | 0.0673 | +0.0005 / −0.0035 | +0.0009 [+0.0005, +0.0014] |
| $$h \cdot e_i + (W_c h) \cdot \hat e_i + b_i$$ | −0.04 | 0.0566 | 0.0688 | **+0.0024** / −0.0025 | +0.0010 [+0.0006, +0.0015] |

$$W_c$$ starts at zero, so each head starts out equivalent to the dot head. Three observations:

- **A per-item bias is not enough.** It is the textbook place for popularity, but the model keeps storing popularity in the norms ($$\rho = -0.86$$), and the blend gains as much as before. Being able to add popularity is not the same as being able to *remove* it from a relevance score.
- **A direction-only term decouples them.** With a cosine term in the head, the norm–popularity link disappears ($$\rho \approx 0$$), validation rises 8–12%, and the blend's remaining gain halves. The model learns the pattern as soon as it can express it. The norms of popular items also split into two clusters (right panel), which needs explaining.
- **Decoupling helps returning users and hurts new ones.** On test, the cosine head with a bias gains +0.0024 [+0.0012, +0.0037] for returning users and loses −0.0025 [−0.0041, −0.0009] for new users. The validation month is 82.5% returning users, against 54.6% on test, which is why validation looked so much better. New users' first ratings follow the site's onboarding pages and are largely a popularity game. Returning users' ratings depend more on what they have watched.

So the question is not just whether a model can express relevance separately from popularity. It is how to mix the two differently for different users.

**7. Next experiments (planned)**

- **Explicit parameterisations.** A pure cosine softmax with a learned temperature plus an additive popularity term: $$\tau \cos(h, e_i) + b_i$$, or $$+\,\beta \log \text{pop}_i$$. Also a logQ-style popularity correction in training rather than at serving time.
- **A user-dependent mix.** A gate that weights a relevance score against a popularity score per user, using history length, time since the last visit and new vs returning, to test whether the returning/new trade-off in section 6 can be had both ways.
- **Evaluation by item popularity.** Head, torso and tail buckets, and popularity-debiased metrics, to see where each head gains and loses.
- **The training objective.** Full softmax against sampled softmax with popularity-proportional negatives, which change how much popularity the model has to learn.
- **The norm bifurcation** of popular items under the cosine head.
- **SASRec.** Repeat every section on SASRec. RoPE-RT's small item embeddings may themselves contribute to the norm–popularity coupling.
- **Another dataset** with consumption rather than ratings, and less onboarding-driven behaviour.

The code is in [codes/long_history](https://github.com/chandlerzuo/chandlerzuo.github.io/tree/master/codes/long_history): `probe_blend.py`, `decomp_blend.py`, `analyze_probe.py`, and `train.py --head`.

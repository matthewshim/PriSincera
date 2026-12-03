Closing two series left one gap visible. Where to use AI is settled: attach it to the reading side, use it inside what you can undo, and do not hand over decisions that carry accountability. What I never wrote is how that boundary actually holds up in the work itself.

AI did not arrive as a tool. It took a seat on the team. With a tool you learn how to use it and you are done; a teammate changes how the work itself gets done. So the things we already knew how to do have to be learned again.

The first part of the day to change was review.

## A review used to have someone to ask

Half of a review was questions. Reading a plan, you stopped at the part you did not follow and asked the person who wrote it. Why this option, did you look at the others, what is this exception clause meant to prevent.

The answers held information the document did not. The alternatives considered, the reasons for dropping them, the thing known but deliberately left out of scope. When the review ended, what remained was not only the document but that context, now held by two people.

The answers I remember were usually short. We tried that last year and one market pushed back hard. This policy is tied to another team, so I cannot change it alone. We were in a hurry, so this is as far as it is settled and the rest moved to next quarter. None of the three was written in the document.

Generated work has nobody to ask. Someone submitted it, but nobody wrote it. Ask the model why it did this and an answer does come back. But it is not the reason from that moment; it is an explanation produced now.

==Ask generated work why, and what returns is not a reason but a sentence that resembles one.==

The difference looks small and it changes what a review is. What you could confirm by asking now has to be judged by reading.

## The question a review asks changes

The old question was this: does it match the intent? You checked whether what the writer meant to do and what the document said matched.

Now the question is different. The question a review asks shifts from whether it matches the intent to whether I understand it well enough to own it. The first is carried by two people; the second is **carried alone.**

When the question becomes one you carry alone, the psychology of review changes too. When it was shared, saying you did not understand something was easy. Carried alone, saying you do not understand amounts to saying you will not let it through — and that is harder to say.

A passage from the previous series lands here. Deciding whether to undo is done by someone who knows what the change touched. Approve a generated plan after only reading it, and when users push back, whoever must decide whether to withdraw the decision understands it shallowly. What was not understood in review is not understood during the incident either.

So I think the bar for approval has to change. From this looks fine, to I can explain this to someone else.

## What reads well passes easily

There is one more trap here. Generated documents are usually tidy. The outline is neat, the terms are consistent, nothing looks missing.

A clumsy document used to give you a signal. A tangled sentence, an empty field, a number that did not add up — the reader stopped there. That clumsiness was **a marker saying look here.** Now the marker is gone. When the form is good, the content gets less attention.

==Reading well means passing review easily, and what passes easily is not necessarily good.==

The burden also tilts to one side. Producing takes seconds; reading it closely enough to own it takes minutes. Inside one team, as one person's output rises, another person's reading load rises with it.

Then review becomes the bottleneck. And a process that becomes a bottleneck usually meets the same fate in an organization: it gets streamlined, and streamlining means becoming a formality. Review does not disappear; only the approve button remains.

The place where this same tension was measured is engineering. In its 2024 report DORA found that AI adoption markedly raised individual productivity, flow and job satisfaction while working against software delivery stability and throughput. It closed with the point that fundamentals like small batch sizes and robust verification still matter.

Planning has no data like that. Nobody tallies the quarter in which a plan turned out to be wrong. So the measurement came from engineering first, but I do not think the structure differs in planning: as individual speed rises, organizational accuracy falls.

Review belongs to those fundamentals. If anything planning is worse off. Bad code gets caught by tests, while **a bad plan has no automatic catcher.** Human review is the only gate.

## So I redesign the review

There are four things I think should change.

**Whoever submits it writes the explanation first.** Even for generated work, write down why this approach and what was checked. It is the cheapest way to restore the author who went missing, and when the explanation will not come out, that itself is the signal.

**Sort review intensity by the three task tiers.** That is the split of tasks by the cost of being wrong. A competitive roundup or meeting notes turned into requirements get a sample read; the logic of a plan and the wording of an announcement get read in full; pricing, compensation and exceptions to policy are not generated at all. Try to read everything at the same intensity and you create a bottleneck, and the bottleneck ends up making you read nothing at that intensity.

**Keep the unit of review small.** Generation makes a fifty-page document easily, and fifty pages do not get read; they get passed. DORA's conclusion about small batches repeats here.

**Change the bar to explainable.** An approval is not a quality guarantee but a record that somebody understood this. Set it that way and saying you do not understand becomes part of the job.

## Review is not a quality device but a comprehension device

What a review produced was never the approval. It was one more person who understood the same decision.

==What a review produces is not an approval but a second person who understands the decision.==

This function matters more in the age of AI. In the previous series I wrote that rehiring restores headcount but not the organization's memory. A plan understood by one person becomes, once they move on, a policy whose reasons nobody knows. And a generated document can be approved while nobody understood it in the first place.

This gap is also invisible. The document was approved, the schedule holds, the feature shipped. Only the fact that nobody understood it is written nowhere. It surfaces months later, the first time someone asks why it was decided this way.

So see review as quality inspection and it gets squeezed by generation speed. See it as the work of producing understanding and it cannot be squeezed.

## In closing

There is one fact to accept. As building gets faster, reading gets slower. Generation takes seconds; understanding it well enough to own it takes tens of minutes. There is no way to remove that asymmetry, and pretending it is absent piles up decisions nobody understood.

In its 2025 report DORA framed AI's role as an amplifier, magnifying the strengths and weaknesses an organization already has. Where review is solid, generation speed becomes an asset; where review is a formality, the same speed becomes debt. The same tool runs in opposite directions.

This is why the series is called relearning. Review is not a new job. It is one we have done for a long time, which is exactly why we keep doing it the old way without noticing it changed. We set out to learn new tools, but not to relearn what we already know how to do.

In the next piece I want to look at the seat beside it: delegation. Delegate to a person and the work goes with the accountability; delegate to AI and only the work goes.

## Sources

- [DORA — Accelerate State of DevOps 2024](https://dora.dev/research/2024/dora-report/)
- [DORA — State of AI-assisted Software Development 2025](https://dora.dev/research/2025/dora-report/)

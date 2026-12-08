# The Week We Built the Gates, Our Eyes Found More

A gate stops the same mistake from coming back. It does not find the mistakes that are new.

We did two things last week. One was sorting the design patterns the AI had produced into eight layers and converting everything a machine could enforce into a gate. The other was going back over pages that had passed every one of those gates, by eye.

The second found more.

## 1. We Folded Away What a Machine Could Fold

The design system document was past its twenty-fifth revision. Quality had not risen by as much. Most of the revisions were repetitions of "someone raised a point, we added a clause," and a clause is only enforced if a person remembers it. The norm got thicker while enforcement stayed where it was.

So instead of adding clauses, we built something that counts.

| Metric | Before | After |
| :--- | ---: | ---: |
| Design dimensions enforced | 1 / 12 | 12 / 12 |
| Type scale steps | 35 | 11 |
| Breakpoints | 10 | 5 |
| Dead CSS rules | 194 | 0 |

Some 60 instances of `transition: all` and some 60 of `!important` came down to zero and to a single digit respectively, and we cleared out most of the 300-odd color values that had been hard-coded without tokens. CSS shrank by more than 1,600 lines.

The point is not the numbers but that **we used a ratchet rather than a threshold**. Set the threshold at the target value and the build breaks immediately, so nobody uses it. Set it at the current value and nothing improves. So we allowed monotonic decrease only. Cross the baseline and the build stops; go below the baseline and that point becomes the new floor. It cannot get worse, and when it gets better it locks there.

We folded the vocabulary the same way. Buttons had been a mix of pill and rectangular shapes from page to page, and we unified them to a single rectangle; the emoji that had sat at the head of labels became hand-made SVG icons. Glyph widths and baselines differ by OS, so the same code aligns differently depending on the environment. It is the kind of defect that looks to the eye only like "slightly off," with no way to know the cause lies in the font.

The people who built it were the first to be caught. While adding a year axis to the career block, we declared the same selector twice and were stopped on the spot. A duplicate declaration in CSS is not a syntax error, so the build passes and the screen looks fine. Later, when you fix one of the two, the other quietly overrides it.

## 2. We Cut the Structure That Grew With Every Product

The product section on the home page was structured to grow 404px longer for each product added. By the fifth product the section height was 2,216px. In a 900px viewport that is **two and a half screens**. It means you scroll two and a half times to reach the next section, and a sixth product makes it longer still.

The cause was the number of information units a card carried. Product name, descriptive tag, English label, two or three lines of description, three or four tags, a CTA button, and CSS art drawn exclusively for each product. Seven units. The CSS art in particular ran to more than 900 lines, averaging 180 per product, and this is the place that **passed every gate and was still a defect to the eye**. It used tokens, there was no duplication, and none of it was a dead rule. A different picture simply went into each product, so the five did not read as one section.

We **fixed the information at three units**: product name, one-line summary, two tags. We removed the CTA button inside the card as well. A button makes two click targets and raises the question "do I press the card or the button," so we made the card itself the link and let a bottom-right arrow carry the affordance.

| | Before | After |
| :--- | ---: | ---: |
| Section height | 2,216px | 756px |
| Per product added | +404px each | +184px per two |
| Card information units | 7 | 3 |
| Section CSS | ~1,100 lines | ~240 lines |

Two and a half screens became 0.8 of a screen. More important is that the growth rate bent. The section no longer lengthens linearly as products are added.

We did not take the option of ranking the products against each other. Placing a flagship product large and the rest small makes the section shorter still, but that is a business decision, not a design decision. We kept every product the same size and looked for the savings in what a card carries instead.

## 3. And Then, What the Gates Let Through

That is as far as a machine goes. The problem was that pages which had passed all of it were still off.

Looking back through the revisions, one more thing showed. **Almost every discovery had come from the eye.** The response of adding a clause was wrong, but what was found had always been something a person saw. Building gates does not reduce the eye's work; it splits the roles. The gate stops a named pattern from re-entering, and the eye finds the defects that have no name yet.

So we ran a separate QA that looked only for what passes tokens and is wrong to the eye. Four of the findings follow.

**The space below a card was four times the space above it.** Measured, it was 96px, and nowhere was that value in use. It was the **sum** of the container's bottom padding and the next block's top margin. Both were supplying "space below," and nobody was looking at the sum. By the tokens alone both values are correct. A sum is not a token.

**A divider looked cut off on the right.** The rule that draws the line held the reading-width limit and the border as one lump, so the line inherited the body reading width. The block right above it used the full container width, so there was a step of more than 270px on the right. We split the responsibilities: the outer wrapper holds the line and the padding, the inner body element holds the reading width. Measuring globally, 22 lines used the container width and 2 used the reading width. The side that departed from the dominant pattern was the defect.

**The left and right margins of the year axis were nearly four times apart.** The difference came from left-aligned years not using the full column width. We narrowed the column and reduced the gap to match. Switching to right alignment equalizes left and right, but it then breaks with the section's left edge, so we did not use it.

**One of five items ran onto a second line.** Counting the characters, it was more than twice the average of the rest. We shortened it.

All four had measurements inside the norm. The spacing was all tokens and the font sizes were all inside the 11-step scale. The sum was wrong, the inheritance was wrong, the ratio was wrong, the length was wrong. None of it was in a countable form.

One thing to add: while looking at those four, some of what had been raised was not a defect. The point that "the copy and the button look misaligned" in that same block turned out, on inspection, to follow the left-leading rule. What the eye finds has to be measured and judged too. The eye tells you where to look; the numbers do the judging.

## 4. The Numbers on Screen Were Not Data

Twelve constellations float in the main hero, each with coordinates, a distance, and a magnitude attached. We looked into how those values were produced.

```js
const raHours = Math.floor(ci * 2).toString().padStart(2, '0');
const distLy  = 350 + ci * 85;
const appMag  = (1.1 + ci * 0.15).toFixed(1);
```

`ci` is the array index. Right ascension lines up in neat 2-hour steps, distance in 85-light-year steps, magnitude in steps of 0.15. The minutes were a fixed string. On top of that, a constellation is not a single star, so using distance and magnitude at the constellation level does not hold up in the first place.

It is a defect nobody would report. It looks plausible, checking it requires looking up astronomical data, and nothing breaks for being wrong. That made it worse. This was a page that had put up "Sincerity, Prioritized."

We moved the values into data and rewrote them against a representative star.

```
RA 10h 40m / DEC +14° · α Regulus · Mag 1.35 · 79 ly
```

We re-researched center coordinates against the IAU published boundaries and distances against parallax observation. Values with large uncertainty carry an approximation mark. And we put a consistency gate in place so index-generated values cannot come back in.

We did not raise the star brightness by eye either. Measuring the background star distribution, the value used for constellations sat in the band where it is buried by the brightest background stars. Working from the distribution, we set it at the point where the pattern reads without competing with the background.

The layout took more turns. We first drew up the option of arranging the twelve constellations in an arc along the actual ecliptic, but a true arc runs straight through the body cards and the hero logo. Honor the constraint of keeping the center empty and it ends up a path around the outside. So the work was not "switch to an arc" but **making it circle the outside continuously in one direction**. The existing structure was four across the top, four zigzagging left and right, four across the bottom, so the order broke at the sides.

On top of that we added steps by screen width, floating only some of them on narrow screens. Measuring bounding boxes that included the range the stars spread over and the label widths, more than ten constellations went off screen or overlapped each other on mobile before the correction. Now it is zero everywhere except the band where the body width fills the screen.

## 5. We Did Not Use the Analysis We Received as a To-Do List

The starting point of this work was a main-page analysis document we received from outside. It had points worth having. So rather than executing it directly, we checked each item against the code.

The check turned up ten items that did not match the facts. Two of them: there was a point that "30fps is a problem," but that is an intended ceiling and it is written in a comment. It goes lower when the hero is off screen. An optimization had been read as a defect. There was also a point that "there is no structured data," but the server was injecting article structured data. That it was missing on the home page alone was true, so we narrowed that item's scope and adopted it.

Some items we rejected because they collided with the norm. One was a proposal to set the font sizes of the label and the body in arbitrary px. We rejected it but translated it. Change "raise it to 12–13px" into "raise the role by one token step" and the same result comes out inside the 11-step scale. Outside proposals can usually be carried over this way, and when one cannot, it is really a request to change the norm. At that point the thing to do is not to execute the proposal but to decide the norm again.

**The largest discovery came not from the check but during implementation.** Meta tags existed in two places and disagreed, and the static middleware's automatic index serving was intercepting the root request. So the home page alone never entered the meta pipeline at all and used the static file's values, while every other route, having no file, fell through to the server and received proper meta. The source had split in two, and the split side happened to be the home page. The fix was one line turning off automatic index serving. Since then every route goes through the same pipeline.

This is not to say an outside view is useless. Half of this work started where that document pointed. But **where it pointed and the diagnosis written there are different things**, and failing to separate the two means executing someone else's guess against our code.

## 6. The Two Devices Are Not Substitutes

A gate stops a known pattern from re-entering. It is the only device that asks nothing of human memory. In exchange, it stops only what has been named.

The eye finds what has no name. Two values summing to 96px, a line inheriting the wrong width, one sentence being twice as long, a number made from an index colliding with a brand claim. All of it was wrong while its measurements sat inside the norm.

So there is an order. The eye finds, the gate locks. We handled this week's findings in that order too. Spacing was locked by tokens, line widths by the norm and a hard rule, fake figures by a consistency gate, and decoration in published pieces by blocking the build. Next time the same thing comes in, it is the build that stops it, not a person.

Quality does not rise through clauses. It rises when you find by eye and lock with a device.

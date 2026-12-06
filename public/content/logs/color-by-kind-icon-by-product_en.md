# In a Design System, Color Means Kind and Icons Mean Product

As products were added one at a time, we added one more color each time. By the fifth, color no longer pointed at anything. At small sizes lavender, indigo and sapphire were indistinguishable, and the same icon meant Planner's View on the home page and Waymark in the mobile menu.

Over two days we changed two things. On ReLearn's pages we gave each color exactly one meaning, and across the site we split the roles: **color means kind, and icons mean product**. Twenty-two merges went in, and two new normative clauses were added to the design system.

Below is what we measured along the way, and the choices we discarded.

## 1. The Primary Color Was the Least-Used Color on Its Own Pages

ReLearn's primary color is cyan. But when we counted how many times ReLearn's pages referenced each color in the live site's CSS, the order was upside down.

| Color | References | Role on the page |
| :--- | ---: | :--- |
| indigo | 36 | not the primary |
| gold | 33 | not the primary |
| lavender | 30 | not the primary |
| **cyan** | **14** | **the primary** |

The primary color was the least-used color on its own pages. Not because there was nowhere left to use it, but because every time we reached for a color we picked the one that suited that particular spot. Taken one spot at a time, every choice was reasonable. Taken together, they meant nothing.

Until we counted, all we had was a feeling that "ReLearn's pages are a bit noisy." A feeling cannot tell you what to fix. Only after counting did it become clear that the thing to fix was not the number of colors but **the link between color and meaning**.

### One Color, One Meaning

So we fixed ReLearn's color assignments like this.

| Color | Meaning | Where it appears |
| :--- | :--- | :--- |
| cyan | mine | Add button, Today's Run panel, selected state |
| gold | what the editor picked, and sign-in | DM Pick, editor's note, sign-in button |
| green | done | completion checkbox |

Purples came off the pages entirely. Channel badges no longer get a color each; they are neutral and distinguished by icon. Give four channels one color each and the colors compete, and competing colors emphasize nothing.

Cyan appears at full strength only in dots and lines: the progress bar, the selected tab's underline, the completion dot. Surfaces are painted from a tint ladder — 18 percent for active backgrounds, 16 percent for inactive borders, 6 percent for emphasis backgrounds, 4.5 percent for zone backgrounds. Paint a surface at full strength and that surface becomes the loudest element on screen, and a background is not where the loudest element belongs.

**With gold we rolled an application back.** We applied the rule "recommendations are gold" to the Today's Picks row, and in a place where all four cards are recommendations, exactly one turned gold. That manufactures a false hierarchy — "this one is more recommended." Gold is for when something must be told apart from something else. On the Signal tab, where three of ten must be picked out, it earns its place. Where everything is a recommendation, the badges stay neutral.

![ReLearn's daily app before and after the redesign — from mixed purples to a cyan tint ladder](/images/builders-log/relearn-before-after.webp)

## 2. We Split the Landing from the App and Cut Seven Names Down to One

ReLearn was doing two jobs at one address: introducing the service to someone arriving for the first time, and handling today's work for someone already using it. Put both purposes on one screen and each gets half a screen.

So we split the addresses. `/relearn` is the introduction; `/relearn/today` is the app. The app is kept out of search — its contents change daily, so it is not a page anyone should arrive at from a search result.

We settled the vocabulary too. The action is `Add to Run`, the collection is `Today's Run`, and the loop is `Run → ReLearn → Run Log`.

The email was worse. We were calling one service by seven different names.

| | Before | After |
| :--- | :--- | :--- |
| Service names | 7 — ReLearn Daily, Daily Insights & Study, IT Tech Signal, Skill Up 1-Pick, Pace Note, Daily Portal, AI Curated Newsletter | ReLearn Daily, and nothing else |
| Filled buttons | 9, all the same purple gradient, and five of them led out to external articles | 1. The four card buttons became quiet secondaries, and source articles became text links |
| Emoji | used in the subject line and the body | 0 |

From the reader's side, seven names are seven services. And when nine buttons share one color, none of them is the primary action — and when five of those lead away, the email loses its route back to the service. Cutting it down to one was not a design decision; it was deciding the structure.

On IT Signal we started scoring each article on whether it fits our readers. For now we only record the score; it does not yet feed the rule that selects articles.

## 3. Products of the Same Kind Share a Color

Having cleaned up one section, we found the same problem across the whole site. Five products each had their own color, which meant the color told you nothing.

We wrote the rule as one sentence. **Color means kind, and icons mean product.**

| Kind | Products | Color | Icon |
| :--- | :--- | :--- | :--- |
| Platform | PriSincera Base | brand gradient | layers |
| Writing | Planner's View, Builder's Log | gold | book, trail |
| Services | ReLearn, Waymark, Sylphio | cyan, indigo, sapphire | loop, compass, wind |

Two products of the same kind are never separated by color. The icon separates them. Planner's View and Builder's Log are both writing, so they share gold and are told apart by the book and the trail.

**One icon per product.** That clause fixed something real: `compass` meant Planner's View on the home page's Work card and Waymark in the mobile menu. When one icon means two products, the icon no longer means product. The home page, the mobile menu and the admin document folders now use the same icon for the same product.

Sub-units of writing get no color of their own. Builder's Log's sixteen chapters each carried a different accent color; all sixteen are now gold. What distinguishes a chapter is its number and title. The color says only that this is writing.

We adjusted status badges as well. A badge like NEW in a kind color gets lost next to the kind-colored chip on the same line. They are now white text with a neutral border and a single kind-colored dot.

![The mobile menu before and after — one icon per product](/images/builders-log/mobile-menu-before-after.webp)

## 4. We Swept the Leftovers With a Single Variable

What followed the rule was the fiddlier part. Told that cyan was still showing up on the writing pages, we looked and found it: the shipments icon on the list cards, the body links and the blockquote rules were all reaching for cyan directly.

The body styles are shared by the public article pages and the admin document viewer. One file serves both, and you cannot turn just one of them gold. So we pulled the color out into a variable and let each page supply the value. Public article pages supply gold; the admin document viewer keeps the default, cyan. Admin does not inherit the public pages' visual system — it is a work tool, judged on reading speed and density rather than on brand feel, and we kept that decision here too.

The new link color sits at 10.7:1 against the body text.

We regenerated the share images too. We rebuilt both writing sections' OG images in gold, but keeping the filenames would have changed nothing: static images sit in the CDN for a day. **A new name is a new cache key.** We shipped them with a `-v2` suffix and left the old files in place for links already shared.

Doing that, we found three places with no page-specific image set: the Builder's Log list, the Builder's Log detail page, and the Waymark landing. Their share cards were going out with the site's default image instead of their own. It is a defect you cannot see by opening the page, so we did not know until we rebuilt the OG images.

## 5. The Literal Asterisks Were Fixed in the Renderer, Not the Content

Bold was breaking in Korean and Japanese sentences. When the closing asterisks follow a quotation mark or a parenthesis and are immediately followed by a CJK character, standard Markdown refuses to read it as emphasis. English never hits this, because words are separated by spaces.

There were two ways to fix it: open every article and move the asterisks, or make the renderer read this case as emphasis.

We took the second. The first needs a human in every article, and the same constraint would stay in place for everything written afterward. We added a CJK correction plugin to the renderer and did not change a single character of content.

We verified exhaustively, rendering 155 markdown files before and after and comparing. Literal asterisks remaining: 0. Emphasis lost: 0. Body characters changed outside of emphasis: 0. English and Planner's View produced byte-identical HTML. The recovered bold came to 55 pairs across eleven Korean Builder's Log articles and 43 pairs across eleven Japanese ones. The bundle grew by 7.4KB gzipped, confined to the lazily loaded chunks for article detail and admin, so first paint was unaffected.

**That English did not change is the heart of this verification.** Had the plugin disturbed the existing rules, the English HTML would have differed. It did not, so the only thing added was the CJK case.

## 6. People Looked Again at What the Machines Had Passed

Twenty-two merges went in over two days. Gates checking color tokens, font sizes and pattern budgets run on every build. Yet most of the problems actually caught in this work were things the gates had passed.

A gate asks whether a token was used. It cannot see that a correctly tokenized lavender and a correctly tokenized indigo are indistinguishable on the same screen. It cannot see that two colors look the same at small sizes, or that one icon means two products. Those are not rule violations; they are collisions of meaning.

So we kept before-and-after captures for every change and checked again on the live site after each deploy. Rolling back the gold badge on Today's Picks and finding the leftover cyan on the writing pages both came out of looking. Neither had anything wrong with the code: tokens were used, contrast passed, the gates were green. It was only on screen that the meaning was off.

It ran the other way as well. The reference counts — 14 against 36 against 33 against 30 — were not arrived at by looking. Looking gets you as far as "a bit noisy"; which color was used how many times only comes from counting. Without that number we would have fixed it by reducing the number of colors, and that would have been the wrong prescription.

Machine gates keep the rules, human review asks whether the rules produced meaning, and measurement asks whether the feeling is pointing at the right place. Remove any one of the three and the other two will not do its job.

We also applied dependency security patches.

## In Short

- On ReLearn's pages, the primary color cyan was referenced 14 times in CSS — fewer than indigo (36), gold (33) or lavender (30). That was the result of picking a color to suit each spot.
- We gave each color one meaning: cyan is mine, gold is what the editor picked, green is done, and purples are not used.
- Across the site we set the rule "color means kind, icons mean product." Products of the same kind share a color and are told apart by icon. One icon per product.
- The daily email went from seven service names to one, and from nine filled buttons to one.
- Broken bold in Korean and Japanese was corrected in the renderer rather than in the content, and an exhaustive 155-file comparison confirmed English was untouched.

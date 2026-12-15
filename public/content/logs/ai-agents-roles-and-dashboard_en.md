# We Split Our AI Agents' Roles and Redrew the Dashboard

![Sample screen. The full unified dashboard on a PC, in Korean, filled with made-up values. Seven status tiles sit in one row at the top, and seven sections are fully open with charts and tables: task status, token usage by role, automation runs, content views, product usage, ReLearn activity, and AI limits](/images/builders-log/bl18-hero-v4.webp)

This is the real dashboard screen, filled with made-up values and with some names changed or hidden. The screen itself is in Korean.

PriSincera is built by AI agents that each hold a separate role. When this article mentions development, design, or quality checks, it does not mean people. It means AIs, each with a defined scope. A person sets the direction and takes the last look. But as the agents took on more work, a new problem appeared: seeing what was finished and where things were stuck.

We separated the agents that build from the agents that verify, and kept only the status to check first at the top of the dashboard. The first is a way to make fewer mistakes. The second is a way to notice the remaining ones quickly.

Our admin screens are not public, so every other screen in this article is a sample, redrawn with only the essentials. Their values were also made up separately from those in the first image.

## 1. We Separated the Agents That Build from the Agents That Verify

Giving one agent both the building and the checking keeps things simple. The trouble is that the check follows the same thinking as the build. An agent that misunderstood the request will pass its own result with the same misunderstanding.

So we split the roles in two. The agents in charge of development, design, and writing build things. The agents in charge of quality and security only find problems and do not fix them directly. If the one who finds a problem also fixes it, no one is left to check that fix. A coordinating agent hands out the work and gathers the results.

![Illustration. A flow in which the building agents hand results to the verifying agents and, once they pass, a person takes the last look. If something needs fixing, it goes back to the building agents](/images/builders-log/bl18-roles-en.webp)

The part to notice in this flow is the arrow that goes back. An agent that builds something cannot pass its own work, and when a problem turns up, the work returns to the one that built it.

The design role does both building and verifying, but never both on the same thing. The design agent draws a mockup, and the development agent compares it with the code to find gaps. The development agent builds the finished screen, and the design agent compares it with the mockup.

## 2. We Automated Repetition and Left Decisions to a Person

Once the roles were split, we had to decide where the person belongs. We used two questions. Can a rule judge it? And can it be undone?

| Work | Who handles it | Why |
| :--- | :--- | :--- |
| Scheduled collection and sending | Automation | It is the same work every day, and success or failure is recorded |
| Builds and rule checks | Automation | A machine can tell a pass from a failure |
| Comparing mockups with real screens | An agent in a different role | Hard to write as rules, but it can be judged with evidence |
| Direction, publishing articles, deleting data | A person | It involves taste and responsibility, or is hard to undo |

What the table says is that we set the limits of automation by whether something can be undone, not by what the technology can do. Even when an agent is able to do a job, a person decides if a mistake could not be reversed.

Every piece of work goes into a work log. The moment we decide on a task, we create one line for it and note the role in charge and the current stage. An agent's conversation gets summarized as it grows and scrolls out of view, but a line in the log stays.

![Sample screen. A work log with five tasks, each showing the role in charge and a status. The statuses are 2 days late, in progress, awaiting review, done, and planned](/images/builders-log/bl18-worklog-en.webp)

In the work log, only two things on each line matter: who has it, and what stage it is at.

## 3. We Describe Productivity and Stability Only Through What Was Recorded

For productivity, we looked at the number of finished tasks. In the six days from December 8, 2026, when we started the work log, through December 13, we registered 202 tasks, and by the following afternoon 118 of them were finished. We counted a task as finished once it was deployed. As of the afternoon of December 14, fewer than half of those had also received the person's final check. The remaining 84 are mostly planned tasks with a date set, or tasks in progress.

For stability, we looked at the number of problems found before they took effect. In the first dashboard redesign, the design agent compared the built screen with the mockup and found 9 things to fix. The 5 that had to be fixed were fixed before deployment. In the mockup for the last redesign, we found 3 values that do not exist in the real data and corrected them before development began.

There are things these numbers cannot say. We have no records from before the work log, so we cannot write that the work got faster. Tasks differ in size, so the numbers alone do not show whether the finished count is high. Nor is it proven that splitting the roles is the reason those problems were found early. What we can confirm is that there were real cases where one side caught, before deployment, what the building side had missed.

There is also something we could not count. When we asked how many tasks had been sent back by verification, the work log had no field for it. Only some cases had been written freely in the notes. **Anything you will want to count later needs its own field from the start.**

## 4. As the Work Grew, the Places to Check Scattered

As records piled up, looking at them became the problem. The old dashboard showed only the main points of each section, and the rest opened when you pressed "Details." Daily values appeared only when you hovered over them. The screen was tidy, but to know whether anything was wrong you had to go through the sections one by one.

![Sample screen. Before the redesign, a failure shows in the 14-day grid of the automation section and the text beneath it. After the redesign, the status tile at the top shows 1 failed job first](/images/builders-log/bl18-before-after-en.webp)

The difference shows when you look at where the same failure meets you before and after the redesign. Before, you had to go down to the automation section to see the failure message. After, you see it at the top as soon as the screen opens.

The old screen did not hide failures. Someone who took the time to look around could find them. But when agents run several tasks at once, a person does not look around the screen. They check only whether something needs attention right now, and move on.

## 5. We Put the Status to Check First at the Top and Opened Up the Rest

![Sample screen. The main sections of the PC dashboard. Four status tiles at the top are followed by task status, automation runs, content views, and product usage, laid out as bar and line charts](/images/builders-log/bl18-overview-en.webp)

The new dashboard has two parts. At the top are status tiles that tell you whether there is a problem right now. After them come the sections, all open and none folded. This sample condenses the seven sections of the real screen into four: task status, automation runs, content views, and product usage. The real dashboard also has a table of values under each daily bar chart, so you can read them without hovering. The tables are left out of this sample.

![Sample screen. Four status tiles. 4 overdue tasks have an exclamation mark, 3 awaiting review have a dot, 1 failed automation job has a cross, and 0 email failures has a check mark](/images/builders-log/bl18-status-en.webp)

The status tiles speak through color, symbol, and text together. Red is a failure, orange is a warning, gray is something to do that is not urgent, and green means nothing is wrong. Even if colors are hard to tell apart, the symbols alone show what comes first. The real dashboard has seven status tiles, and this sample shows four of them.

There is a reason gray is separate. Work waiting for a person's check is something to do, not a problem. If we painted to-dos orange as well, the screen would always be orange, and no one looks at a warning that is always on.

![Sample screen. The dashboard on a phone. Four status tiles are followed by Tasks, Ops, Content, and Usage tabs, with a failure mark on the Ops tab](/images/builders-log/bl18-mobile-tabs-en.webp)

On a phone, opening everything would make the page too long, so we divided it into four tabs. In exchange, each tab shows whether there is a failure or a warning inside. You only need to open the tabs that carry a mark.

## 6. We Do Not Write 0 for a Value We Could Not Load

The rule that will last longest is not about layout. It is this one. **Zero is the result of checking, and a blank means we do not know yet.**

![Sample screen. Two email failure tiles compared. One has a check mark and the number 0, and the other has a dash and the words Couldn't load](/images/builders-log/bl18-zero-vs-missing-en.webp)

The two tiles look alike, but they call for different actions. If the count is 0, you can move on. If it could not be loaded, you need to load it again.

One tile used to mix the two. The first screen showed 0 before the number of items waiting to be handled had even been read. There was no error and the number looked plausible, so anyone looking at it would believe there was nothing to handle. Now, when a value cannot be read, the tile shows a dash and the reason, and you can reload it right there.

The new mockup had the same problem. Its rule was to show green when there was neither a failure nor a warning. While reading the code, the development agent found a gap. On a day when an automated job does not run at all, there is no failure record either, so it would appear green. So we changed it to turn orange when a job is past due and has no record. Having no failures and being normal turned out to be different things.

The mockup also contained values that do not exist in the real data. The design agent had drawn it, and it had passed the coordinating agent's check as well. A verifying agent found 3 such values and sent it back. The things corrected in the mockup included a count of automated jobs higher than the real one, and a failure time that is never recorded. They looked natural on screen, so both the one that drew it and the one that checked it had let them through.

## 7. In Short

When we handed work to several AI agents, checking got stuck before building did. These are the five things we settled on this time.

1. **Separate the roles that build from the roles that verify.** The verifying side only finds problems and does not fix them.
2. **Set the limits of automation by whether something can be undone.** A person decides what is hard to undo.
3. **Leave one line the moment a task is decided.** Anything you will want to count later gets a field, not a note.
4. **Keep only the status to check now at the top of the screen.** To-dos and problems get different colors.
5. **Do not write 0 for a value you do not know.** Nor do we mark something as normal just because there is no record of failure.

---
title: AI coding
icon: 🤖
description: AI-powered development tools, workflows, and best practices for augmented coding with Claude Code, Cursor, and other AI assistants.
---

## Monitoring the situation

* A good way to stay abreast of AI tooling: [Rands Leadership Slack #ai-coding-tools](https://randsinrepose.com/welcome-to-rands-leadership-slack/)

## Background info

* [Claude Code tutorials](https://www.youtube.com/@anthropic-ai/streams)
* [Claude Code best practices](https://www.anthropic.com/engineering/claude-code-best-practices)

## Workflow

* Document driven (need link)
* [An iterative approach that makes your genie less insane over time](https://ghuntley.com/stdlib/) Stdlib from Ghuntley (Cursor). No longer available to nonsubscribers, but the basic idea is to pay attention to your workflow each time, instead of just banging your head against the wall.
* [A structured approach to coding](https://www.youtube.com/watch?v=fD4ktSkNCw4&t=1701s) by Ryan Carson. For Cursor but generally relevant.
* [Kent Beck described a TDD and tidy first](https://tidyfirst.substack.com/p/augmented-coding-beyond-the-vibes) approach he calls augmented coding. 
* [Vibe engineering](https://simonwillison.net/2025/Oct/7/vibe-engineering/) describes patterns for those who are building high quality code quickly with AI.
* [Why AI swarms can't build architecture](https://jsulmont.github.io/swarms-ai/) and [what to do about that](https://jsulmont.github.io/swarms-ai/part2).
* Consider using [ast-grep](https://ast-grep.github.io) for larger codebases (and also this tool looks amazing).
* Potential tooling for reducing duplication in code: [jscpd](https://github.com/kucherenko/jscpd), [pylint](https://pypi.org/project/pylint/) for Python, [dupl](https://github.com/mibk/dupl) for Go.

## Software factories

* [Humans ON the loop](https://martinfowler.com/articles/exploring-gen-ai/humans-and-agents.html) by [Kief Morris](https://www.linkedin.com/in/kiefmorris/). Articulates a lot of the direction my thinking has been going around where a lot of engineering focus will probably be. **Must read**.
* Pairs nicely with Lethain's [What can agents do](https://lethain.com/what-can-agents-do/) which describes some of the nuts and bolts of what it takes to have an internal agent you have to support.
* [Stripe's Minions](https://stripe.dev/blog/minions-stripes-one-shot-end-to-end-coding-agents) show a workflow for creating pull requests in a large codebase, triggered by Slack. [Part 2](https://stripe.dev/blog/minions-stripes-one-shot-end-to-end-coding-agents-part-2) goes into some detail of how it works. Most interesting part is the orchestration and how it separates deterministic and LLM based approaches. It's a mostly one-shot approach, and suffers a bit because of that. But very interesting!
* [Harness engineering for coding agent users](https://martinfowler.com/articles/harness-engineering.html). Describes some useful concepts for understanding how to engineer more reliably with coding agents.
* [Dark factories](https://www.danshapiro.com/blog/2026/01/the-five-levels-from-spicy-autocomplete-to-the-software-factory/) this post is mostly alright but the point I found useful is the concept of "dark factories", factories where you are not designing for people but machines.
* [Harness engineering at OpenAI](https://openai.com/index/harness-engineering/) A Feb 2026 article on an internal team at OpenAI that instituted a "no human code rule" and went from 0 -> 1MM lines of code. Contains some useful things they learned.
* [Digital twin universes](https://simonwillison.net/2026/Feb/7/software-factory/) approach to cloning dependencies for fast automated verification. 
* [Intercom's Fin on how they 2xed PRs](https://ideas.fin.ai/p/2x-nine-months-later), contains a lot of good metrics and info on how they went about it.
* [The Counting House](https://yegge.ai/essays/the-counting-house/) by Steve Yegge (Oct 2026). A locked-down counterpart to the open software factory, aimed at high-volume operational work like customer service. Stateless "clerk" models handle one case each, with no credentials or direct writes. Each intent is only turned on after the model passes evals against human-scored gold sets, and autonomy ratchets up through tiers. An orchestrator does the actual writes.
* [Impatient programming, XP in the age of AI](https://impatientprogramming.org). I really like their approach, although I'm not sure how a few tools they use work. Seems like a pretty good starting place for software building in 2026.

## Code review
* [How to kill code review](https://www.latent.space/p/reviews-dead) from Ankit Jain, founder of Aviator. Argues code review isn't sustainable any more, and we have to start developing approaches like BDD and deterministic verification.
* [Intercom on AI approval of PRs](https://www.intercom.com/blog/ai-is-approving-our-pull-requests-heres-how-we-made-it-safe/). 19% of PRs approved by AI. Note I think their metrics are bogus, since of course the easiest and safest PRs will be reviewed by AI. Some nice approaches to how they did it, however.
* [Ratchets and linting](https://forestwalk.ai/blog/test-coverage-wont-save-you-from-incoherence/) as a tool for increasing the amount of quality in automated codebases.
* [PR review tips](https://newsletter.posthog.com/p/code-review-tips) from posthog.
* [Automating PR review at Fin/intercom](https://ideas.fin.ai/p/ai-is-approving-our-pull-requests)
* [Attempting to reverse engineer code review](https://cate.blog/2026/10/13/attempting-to-reverse-engineer-code-review/) by Cate Huston walks through how she tried to systematically automate code review and what she learned along the way. Nice and reproducible. 

## Large-scale refactoring
* [Restoration of a 20-year-old Java “Big Ball of Mud” using AI and Docker](https://martinfowler.com/articles/archaeologist-copilot.html)

## Maintenance

* [You need AI that reduces maintenance costs](https://www.jamesshore.com/v2/blog/2026/you-need-ai-that-reduces-your-maintenance-costs) shows the numbers.

## Adoption

* [The Gap Through Which We Praise the Machine](https://ferd.ca/the-gap-through-which-we-praise-the-machine.html) on usability issues in agent coding, and why some people seem to be doing well and others aren't.
* [Nobody codes here anymore](https://open.substack.com/pub/ghiculescu/p/nobody-codes-here-anymore?r=8j0ru) A case study on adoption

## Agent frameworks

* [Eve](https://vercel.com/blog/introducing-eve) and [Flue](https://flueframework.com).

## Evals

* [Building eval systems that improve your product](https://www.lennysnewsletter.com/p/building-eval-systems-that-improve) described a methodology for creating evals. Start with error analysis and an expert, build eval suite of code and LLM evals. Pass/fail based, with critique. Split data into train, dev, and test sets. True pass rate over true negative rates. Paywalled but useful.
* [All about evals](https://hamel.dev/blog/posts/evals-faq/) from an eval expert. 

## Drinking coolaid

* [Revenge of the Junior Developer](https://sourcegraph.com/blog/revenge-of-the-junior-developer) - Steve Yegge (who has a vested interest in this) lays out his vision of where this is going: agents, agent fleets, etc. March 2025.

## AI topics

Should probably have its own page
* [How AI agents software fits into companies](https://lethain.com/what-can-agents-do/)
* [Double standard for women using AI](https://www.linkedin.com/posts/lpeate_the-most-interesting-ai-paper-ive-read-in-activity-7368796283416793092-36WR?utm_medium=ios_app&rcm=ACoAAABlKc0BaeEYgJ_9P6NkNW6WS3BVMP2QmzA)

## Security

* [One does not simply defend agentically](https://www.ncsc.gov.uk/blogs/one-does-not-simply-defend-agentically) makes an interesting point that all offensive problems are technical problems, and all defensive problems are political problems".
* [How Anthropic does application security](https://claude.com/resources/articles/how-anthropic-secures-its-ai-native-software-development-lifecycle) also contains the most detailed breakdown of their SDLC I’ve seen. Some very interesting approaches like risk weighted sampling for reviews.

## Research

* [Q2 2026 report on AI impact](https://getdx.com/uploads/state-of-ai-impact-in-engineering-q2-report.pdf) will age quickly but showing the impact of AI on the industry. 37% increase in output, more noticeable in <100 eng sized companies. Deploy frequency rising. Documentation and code focus improving. Incremental delivery, review turnaround, change confidence, incident handling, cross team collab, deep work all down. PR sizes doubled. 53% of code overall is AI generated.

## Telemetry

* [Agent observability with Claude Code](https://claude.com/resources/articles/agent-observability-on-the-claude-platform) by Anthropic. Oct 2026.
* [Youtube video of telemetry in Claude Oct 2026](https://www.youtube.com/watch?v=tok8ncWJ7l4)

## Ethics

* [Charity Majors: make AI boring again](https://charitydotwtf.substack.com/p/make-ai-boring-again) argues we should engage in using AI especially if we have concerns about it.

## AI tooling

* See also [AI tooling wiki page](/wiki/tools/ai/)

## History

Things are changing so fast, everything is history already.
* [State of tech in 2026](https://newsletter.pragmaticengineer.com/p/the-state-of-the-tech-industry-in) by Gergely Orosz.

# Stage 4 plan: people who remember, a valley that lives

## 1. Repository audit

- Branch `claude/pensive-lovelace-dudgn0`, clean and equal to its remote at `398b88c`, version 0.4.0. The game lives entirely in `games/the-last-frontier`; the rest of the repository is another product and is not touched.
- Baseline: typecheck, lint and build clean, 111 of 111 unit tests, 27 of 27 browser tests.
- First person is the only play mode. The full figure appears only in the character menu.

## 2. Existing systems

| System | State | Gap for Stage 4 |
| --- | --- | --- |
| Story memory | `NarrativeManager.flags`, a set of strings, saved | Nobody has an opinion about a flag; almost no line reads one |
| Relationships | None | Everything |
| Dialogue | One function per target, two choice points, good voice | Same text on every return visit; two speakers at most |
| People | Fixed straight legs between two points; stop for the player | No routine, no reaction to gunfire, no notice of each other, no path finding |
| Squad | Orders, formation, cover on command, support fire | No cover of their own while following, no help for each other, few observations, teleport is the only recovery |
| Enemies | Sight, hearing, memory, alarms, cover, retreat; never omniscient | Search one point together, never notice silence |
| Missions | Linear objectives plus gated optional ones | Hints, optional work and debriefing barely depend on what happened |
| Save | Version 1, strict parser, optional sections | Needs one more optional section |

## 3. Visual reference assessment

See [visual-direction/README.md](visual-direction/README.md). Main finding: the valley is lit as a warm golden evening, while the references agree on cool, overcast, misty light. That can be changed with constants, sky and mist, without new assets.

## 4. Architecture

```
what happened (choices, finds, fights, rescues)
        |
        v
  StoryEvent ---> WorldState ---> hints, optional work, briefing, debriefing
        |             |
        v             +---------> saved as one optional section
  Minds: each person judges the same event by their own values
        |
        v
  memories, trust, mood ---> topics they raise, tone, squad response time
```

- **`data/story`** holds events, opinions, intelligence and routines as plain data. **`game/story`** holds `WorldState`, `Mind` and `StoryDirector`. No rendering, no React.
- **Conversations are mission script first, topics second.** Lines the mission needs stay as they are. When nobody is needed, a person talks about whatever is most on their mind. A topic has a condition, may be told once, and may carry an effect.
- **Simulation stays the only owner of rules.** The director is one more headless part of it, tested without a browser.
- **People share the squad's path finding.** One `Walker`, one grid. Work is spread over frames, and people far from the player think less often.
- **Saves stay at version 1** with one more optional, repaired section. Older saves derive it from their flags and progress.

## 5. Implementation breakdown

| Phase | Contents |
| --- | --- |
| A | World state, minds, story events, intelligence, saving |
| B | Topics, disagreements, reports, field notes, hints, optional work, debriefing |
| C | Routines, places, reactions to danger, people noticing each other, one more person at the outpost |
| D | Squad: own cover, first aid, reports, doorways, line of fire, retracing steps |
| E | Enemies: silence noticed, divided search, going round |
| F | Light and mist after the references, faces that show mood, dark uniform |
| G | Tests, measurements, documents |

## 6. Risks and dependencies

| Risk | Answer |
| --- | --- |
| A person wanders off when the mission needs them | A needed person goes back to their post; the four full playthroughs prove it |
| Routines block a doorway | Nobody waits in one; the squad and residents step aside |
| Stealth balance shifts | Enemies gain only information a person there could have; fairness tests stay unchanged |
| Repetitive or empty dialogue | Every line is written for one speaker and one situation; no generated filler |
| Cost per frame | Think rates by distance, no allocation-heavy work each step, measured before and after |
| No recorded voices or captured motion | Not solvable in code; listed as external assets |
| Real graphics hardware is not available here | Draw calls, triangles and CPU time are measured; frame rate on a real GPU is not claimed |

No external service, account or recurring cost is introduced. Branching between missions belongs to Stage 5; this stage only records what it will need.

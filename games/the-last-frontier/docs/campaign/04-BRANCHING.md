# 4. Branches, reconnections and endings

## Campaign flow

```mermaid
flowchart TD
  M1["M1 The Silent Valley"] -->|"junction, wounded, elder, recording"| B2{"What to tell Sanyal"}
  B2 -->|frankly| M2a["Sanyal shares the hidden line, Sector knows your proof"]
  B2 -->|guardedly| M2b["Sanyal shares nothing, the proof is yours alone"]
  M2a --> D{"Yusuf Dar"}
  M2b --> D
  D -->|radio call| X["A charge fires early"]
  D -->|clinic| C1["Sanyal hears him"]
  D -->|"Gonbo, if he trusts you"| C2["The witness stays yours"]
  X --> M3["M3 The Forgotten Station: invited, unnoticed or forced"]
  C1 --> M3
  C2 --> M3
  M3 --> P{"Ishwar Pant: work, hold or arrest"}
  P --> W{"The water"}
  W -->|"close Door Four"| W1["Station dry, gauge gallery open"]
  W -->|"save the archive"| W2["Originals and true drawing"]
  W1 --> M4["M4 Lines of Trust"]
  W2 --> M4
  M4 --> O{"The order"}
  O -->|obey| H["People go home, into the valley"]
  O -->|refuse| R["School or threshing floors, Sanyal against you"]
  O -->|in writing| I["School or threshing floors, Sanyal may turn"]
  H --> M5["M5 Point of No Return: gauge gallery, stair or road"]
  R --> M5
  I --> M5
  M5 --> A{"Warn Devgarh"}
  A -->|relay| A1["Town warned, plug cracked, door sprung"]
  A -->|silence| A2["Nothing sprung, nobody knows"]
  A -->|"old line, with Stanzin"| A3["Warned and intact"]
  A1 --> M6{"M6 What is still possible"}
  A2 --> M6
  A3 --> M6
  M6 -->|"release, drawing shown"| EA["Ending A: The lake comes down slowly"]
  M6 -->|"hold, if the door is shut"| EB["Ending B: Quiet water"]
  M6 -->|"close, if the door is open or sprung"| EC["Ending C: Door Four"]
  M6 -->|"leave, or release blind"| EC2["Ending C: The valley empties"]
```

**Shape:** six missions that everybody plays, and no mission that only some players see. Between them the branches differ in who is present, what is known, which route is open and who is in danger. They reconnect at each mission's end because the **situation** moves on (a shot is fired, a road goes), not because the choice is forgotten.

## Decision map

"At once" is what makes each a real choice. "Later" is what makes it a campaign.

| Id | Mission | Answers | At once | Later | Reconnects |
| --- | --- | --- | --- | --- | --- |
| `briefing` | 2 | open, guarded | Whether Sanyal reads out the line that was kept from her, and whether Sector has a copy of your proof | Sanyal's willingness to turn. The opening of M3. Proof of the distribution list | At the lookout |
| `stanzin` | 3 | vouched, relieved | Who is on the set tonight | The old line in M5 | M3 start |
| `dar` | 2 | called, clinic, sheltered (only with Gonbo's trust) | A lorry on its way and an early shot, a bed at the health post, or a place among the herds | Who knows of the witness when M3 opens, whether he can still be asked, two injured tunnellers after `called`, Sanyal's conscience | Sunrise |
| `station_entry` | 3 | invited, unnoticed, forced | A different first act | Pant's trust. First chance to find the shaft | Meeting Pant |
| `pant` | 3 | working, held, arrested | He goes on, sits down or is led out | Release and the Cold Stair need him | The water |
| `water` | 3 | door, archive | Which room you run to. The other is gone | The gauge gallery and holding the door, or originals | Surface |
| `order` | 4 | obeyed, refused, in_writing | The rest of the mission | Sanyal's stance, everybody's opinion | The road goes |
| `shelter` | 4 | home, school, ridge | Where the evening is played | Who is in the water's way. Cold on the ridge has a price | The road goes |
| `truth` | 4 | told, calmed | A hall that argues, or one that is quiet | Whether they move when warned | The road goes |
| `guard` | 4 | squad, fourth, nobody | Goodbye to one companion | Squad in M5, Rohan's or Vikram's arc. Nobody is left below if the water comes | M6 |
| `lepcha` | 4 | freed, left | Risk in the depot | A witness, and Kestrel's report | M4 end |
| `drawing` | 5 | shown, withheld | Pant stops, or goes on wrongly | Whether a release drains or drowns | M6 |
| `warning` | 5 | silent, opened, line | A siren, a blast, or neither | The door, lives below | M6 |
| `works` | 5 | certificate, crew | Which door you go through | Proof, or three people and how the squad sees you | M5 end |
| `finale` | 6 | release, hold or close, leave | The ending | The epilogue | |

## How Mission 01 is remembered

| Saved today | Used in |
| --- | --- |
| `junction` | *Fought:* patrols shoot sooner in M2, and the young guard is hurt or gone. *Unseen:* Saral does not know the list was read, so its times still hold in M3. *Passed:* the old line was never examined and is not available in M5 |
| `wounded` | *Treated:* the young guard opens a gate in M5. *Left:* he is the one who raises the alarm |
| `elder`, `word_kept`, `aimed_at_elder` | Shelter for Dar, the Cold Stair, whether the village listens in M4 |
| `pass_word` | The answer at the station door |
| `recording` | *Officer:* Sanyal does not know you have it. *Squad:* Rohan reacts to her voice. *Nobody:* she plays her own copy in front of everyone |
| `report`, `borrowed_radio` | What Nandita has worked out by M2, and how strong the case against Stanzin looks |
| `relay_plan`, `approach`, `witness` | Who speaks first, who expects to be overruled, and where Dhanraj is on Day 2 |

## When somebody can die

A main character can die. The rules, all checked by the model:

1. **Never off screen, never by surprise.** It happens in M6, in the player's presence, after the risk has been said aloud and the player has chosen. Between missions people can be hurt, held or elsewhere, never dead.
2. **Every death has named causes the player decided on,** and the debriefing names them in plain words.
3. **There is always another choice** in the finale. In almost every campaign at least one of them costs no life.

### Whoever winds the door shut

If Door Four is open or sprung, it can only be closed from the wet side. The way back is the ventilation shaft.

| Chance to know it | Signs | If found |
| --- | --- | --- |
| **M3, on foot** | A lamp flame that leans the wrong way in the gauge gallery. A cold draught and dry leaves on the floor where no leaf can fall. Eleven metres on the wall plan that Meher's measurements do not have. Any one is enough | The grille is cleared from inside. The last person **walks out** |
| **M5, second chance** | Meher's air readings do not add up: air leaves the station somewhere. A round hole in the snow above the deodars that never freezes over | Known, not cleared. The last person gets out **injured** |
| **M6, by being told** | Pant, if he is there: "I drew it. I never climbed it." | The same |

Only when Pant was arrested **and** Sanyal was not won over **and** both chances were missed is there no known way out. Then Meher says so before anybody goes: "There is no other side to this." Whoever goes, goes knowing it. The player can go, let a companion go who offers, or leave the door and empty the valley.

### The people below

If the valley floods, it matters where people slept and how they were prepared. Any of these helps, and each is explained when it is decided.

| They sleep on the ridge | Told the truth **and** warned | Told, **or** warned, **or** one of us beside them | None of these |
| --- | --- | --- | --- |
| Out of its way | Leave in time | Leave late. Injuries, everything lost | **Lives are lost** |

The number still below is spoken before the final choice, and holding or closing the door would keep every one of them alive.

## The three endings

No points are added up. An ending is a set of facts. These are the only ones that count:

| Fact | Comes from |
| --- | --- |
| Can the lake be released? | Pant is present: not arrested, or brought back by Sanyal as an ally |
| Will the release run safely? | He has been shown the true drawing |
| Can the lake be held? | Door Four was closed in M3 and the relay stayed off in M5 |
| Will people move in time? | The ridge, the truth, the warning, one of us with them |
| Can the last person get out? | The shaft: found in M3, found in M5, or told by Pant |
| What becomes known? | Something **written** (archive or certificate) and a **voice** (Dar, Lepcha or Sanyal). Both: public. One: disputed. Neither: sealed |

### How they differ

| | A: The lake comes down slowly | B: Quiet water | C: Door Four | C: The valley empties |
| --- | --- | --- | --- | --- |
| **Reached by** | Release, with the true drawing shown | Hold a door that is shut and unsprung | Close it from the wet side | Leave, or release blind |
| **Civilians** | All safe. They come home to less land | All safe. They come home and sleep badly | All safe. They come home to a debt | Safe, moved in time, injured or lives lost, by what was prepared |
| **Main characters** | All alive. Pant gives himself up | All alive. Meher stays with the gauge | Whoever wound the door walks out, is injured, or is lost | All alive. They carry what they left |
| **Evidence** | Works and tunnels can be entered. What was saved is confirmed on the spot | Everything still lies behind a sealed door. Only what was carried out counts | The tunnels are under water for good. Only what was carried out counts | Washed out. Only what was carried out is left |
| **The valley's future** | No lake, no danger. The lower fields are gone | Whole, with a lake above it and somebody who must watch it every year | Whole. The passage is closed for ever and the lake finds its old way over the pass | Outpost, junction and Sonapani are gone. People begin again at Devgarh |
| **If the truth is public** | An inquiry, with Pant as accused and as witness. Seven names are read out | An inquiry before anything has happened. The lake is drained by order, next summer | The army names the seven, and an eighth if there is one | The flood is called what it was: preventable |
| **If it is disputed** | Two reports that contradict each other | "Further study." The gauge stays manned | A decoration, and a reason that is not quite true | A court case that will take ten years |
| **If it is sealed** | "Seasonal melt." The player hears it read aloud | The plug is certified a second time | "An accident during maintenance" | "A natural disaster" |
| **Justified by** | Listening to an inconvenient person, then contradicting him | Protecting what is in front of you when you do not know enough to do more | One person's risk instead of everybody's | Refusing to ask that of anybody |

**A** is the only ending that removes the danger, and the only one that takes land. **B** is the only one in which nothing visible happens, so it depends most on what can be proven. **C** is not a punishment screen: it can be reached with the truth fully told and nobody lost.

If people had been sent home before a release, the last hour is spent getting them off the lower fields, and they do not forget it. In B relationships carry the weight of what was not finished.

### Epilogue

The same walk every time, through Mission 01's valley, with different things in it: a register, a set of lamps, a village with smoke or without, a chair, seven names or eight. Each main character has one short exchange that reflects their arc.

### Conditions, as the game tests them

`src/data/campaign/rules.ts` is the only place that decides about endings. There are no points in it.

| Fact | Condition |
| --- | --- |
| Sanyal is an ally | The order was asked for in writing, **and** either the archive was saved, or she was told frankly and met Dar at the health post |
| Pant is there | Not arrested, **or** Sanyal is an ally |
| `release` is offered | Pant is there |
| The release is slow (A) | The true drawing was found **and** shown to him |
| `hold` is offered (B) | Door Four was shut in Mission 03 **and** the relay was not opened in Mission 05 |
| `close` is offered (C) | In every other case, instead of `hold` |
| `leave` is offered (C) | Always |
| Way out for the last person | Shaft found in Mission 03: walks out. Found in Mission 05, or told by Pant: injured. Neither: lost, and said beforehand |
| People, if it floods | On the ridge: safe. Told and warned: leave in time. Told, or warned, or one of us beside them: late, with injuries. None of these: lives are lost |
| What becomes known | Something written **and** a voice: public. One of them: disputed. Neither: sealed |

### Where this is saved

| In the save | Holds |
| --- | --- |
| `world.decisions` | Every answer in the decision map, once given |
| `world.events` | What has happened, for example `four_shut`, `dam_gone`, `lake_lost`, `met_rohan` |
| `world.intel` | What is known, for example `shaft`, `shaft_late`, `gallery_two`, `old_line` |
| `world.topics`, `minds`, `bonds` | Conversations and scenes that are over, each person's trust, mood and memories, and what the four think of each other |
| `world.outcomes`, `status` | How fights ended, and who was hurt in them |
| `campaign.completed` | Missions finished, in order, with the play time |
| `campaign.evidence` | Each piece: held by us, held with a copy at Sector, given away, or lost |
| `campaign.people` | Each of the four: with us, elsewhere, hurt, held or lost |
| `campaign.villagers` | Where the people of Sonapani are: Devgarh, home, school or ridge |
| `campaign.ending` | A, B or C, once the last mission is finished |

The save format is still version 2, as in 0.5.1. Files of version 1 are upgraded when they are read, and the last one is kept. Nothing had to be converted for Missions 02 to 06 or the epilogue: new facts are new entries, and an old file simply does not have them yet. A replay has a slot of its own and never writes any of this.

## Proof that the map works

[branching-model.mjs](branching-model.mjs) holds these rules in runnable form and tries every combination.

| Checked | Result |
| --- | --- |
| Combinations of decisions | 3,087,360 |
| Dead ends | 0 |
| Fewest options in the finale | 2 |
| Ending states that differ in facts | 100 (A 8, B 4, C 88) |
| Endings open when M2 begins | All three, whatever happened in M1 |
| Combinations in which somebody dies | 136,880 (4.4 percent), all in ending C, each with every cause listed above |
| Final situations in which every choice costs a life | 1,600 of 1,087,488 (0.15 percent). Pant arrested, Sanyal not won over, the door left open, both chances for the shaft missed, people below neither told, warned nor accompanied |
| Contradictions between ending, survival, civilians, valley, evidence and public record | 0. The script stops at the first one |
| Endings open when M5 begins | Always C. A or B or both in 90 percent of combinations. In the other 10 percent only the two forms of C remain |

`tests/unit/model.test.ts` walks the same 3,087,360 combinations through the game's own rules and compares the options, the ways up, the state of the door, the way out, the ending, the people below and the public record with this model. There is no difference. `tests/unit/wholeCampaign.test.ts` then plays four of them for real, one save each from a finished Mission 01 to the last word of the epilogue.

That last share is a deliberate consequence: arresting Pant, letting Door Four go and not winning Sanyal leaves nobody to release the lake and nothing to hold it. The M5 briefing says so plainly. The percentages count combinations, not likely players.

# 4. Branches, reconnections and endings

## Campaign flow

```mermaid
flowchart TD
  M1["M1 The Silent Valley"] -->|"junction, wounded, elder, recording"| B2{"What to tell Sanyal"}
  B2 -->|frankly| M2a["M2 One bearing given, six men waiting"]
  B2 -->|guardedly| M2b["M2 Three bearings, four men"]
  M2a --> D{"Yusuf Dar"}
  M2b --> D
  D -->|radio call| X["A charge fires early"]
  D -->|clinic| C1["Sanyal hears him"]
  D -->|"Dhanraj, if his door is open"| C2["The witness stays yours"]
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
| `briefing` | 2 | open, guarded | Bearings to take, size of patrol, whether your route is on their sheet | Sanyal's willingness to turn. Proof of the distribution list | At the gauge hut |
| `stanzin` | 2 | vouched, relieved | Who is on the set tonight | The old line in M5 | M2 start |
| `dar` | 2 | called, clinic, sheltered | Lift or long carry. An early blast | A witness, two injured tunnellers, Sarita's greeting, Sanyal's conscience | Sunrise |
| `station_entry` | 3 | invited, unnoticed, forced | A different first act | Pant's trust. Knowing the shaft means the last person can live | Meeting Pant |
| `pant` | 3 | working, held, arrested | He goes on, sits down or is led out | Release and the Cold Stair need him | The water |
| `water` | 3 | door, archive | Which room you run to. The other is gone | The gauge gallery and holding the door, or originals | Surface |
| `order` | 4 | obeyed, refused, in_writing | The rest of the mission | Sanyal's stance, everybody's opinion | The road goes |
| `shelter` | 4 | home, school, ridge | Where the evening is played | Who is in the water's way. Cold on the ridge has a price | The road goes |
| `truth` | 4 | told, calmed | A hall that argues, or one that is quiet | Whether they move when warned | The road goes |
| `guard` | 4 | squad, fourth, nobody | Goodbye to one companion | Squad in M5, Rohan's or Vikram's arc | M6 |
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

## The three endings

No points are added up. An ending is a set of facts. These are the only ones that count:

| Fact | Comes from |
| --- | --- |
| Can the lake be released? | Pant is present: not arrested, or brought back by Sanyal as an ally |
| Will the release run safely? | He has been shown the true drawing |
| Can the lake be held? | Door Four was closed in M3 and the relay stayed off in M5 |
| Will people move in time? | They sleep on the ridge, **or** they were told the truth and then warned |
| Can the last person get out? | Somebody found the shaft |
| What becomes known? | Something **written** (archive or certificate) and a **voice** (Dar, Lepcha or Sanyal). Both: public. One: disputed. Neither: sealed |

### Ending A: The lake comes down slowly

The cut is moved forty metres. Chhaya Tal drains over nine days into the Kharak gorge. Pant is right at last, because somebody told him he was wrong.
**Cost:** the lower fields of Sonapani, and Pant's freedom. If people had been sent home, the last hour is spent getting them out, and they do not forget it. If the record is sealed, the official cause is "seasonal melt", and the player hears it read aloud.
**Justified by:** listening to an inconvenient person and then contradicting him.

### Ending B: Quiet water

Door Four holds. The immediate danger is over. The lake is still there.
**Cost:** nobody can say when it will matter again. With a public record, an inquiry opens and Saral's name is on it. With a sealed one, the plug is certified a second time. Relationships carry the weight of what was not finished: Meher does not come down with the others; she stays with the gauge.
**Justified by:** protecting what is in front of you when you do not know enough to do more.

### Ending C: Door Four, or The valley empties

- **Door Four.** The door is open or sprung, the plug is failing, and somebody winds the door shut from the wet side. It can be the player, Pant, or a companion who offers, and who offers follows from their arc. If the shaft was found, that person is met again, injured, in the epilogue. If not, there is an eighth name. The valley stands.
- **The valley empties.** Everybody is brought out who will come. Water takes the outpost, the junction and Sonapani. Whether it takes people depends on where they slept and what they had been told.

**Justified by:** being left with only costly answers, or choosing one to spare somebody else.

C is not a punishment screen. It can be reached with the truth fully told and nobody lost.

### Epilogue

The same walk every time, through Mission 01's valley, with different things in it: a register, a set of lamps, a village with smoke or without, a chair, seven names or eight. Each main character has one short exchange that reflects their arc.

## Proof that the map works

[branching-model.mjs](branching-model.mjs) holds these rules in runnable form and tries every combination.

| Checked | Result |
| --- | --- |
| Combinations of decisions | 1,029,120 |
| Dead ends | 0 |
| Fewest options in the finale | 2 |
| Ending states that differ in facts | 24 (A 3, B 3, C 18) |
| Endings open when M2 begins | All three, whatever happened in M1 |
| Endings open when M5 begins | Always C. A or B or both in 90 percent of combinations. In the other 10 percent only the two forms of C remain |

The last row is a deliberate consequence: arresting Pant, letting Door Four go and not winning Sanyal leaves nobody to release the lake and nothing to hold it. The M5 briefing says so plainly. The percentages count combinations, not likely players.

# 2. Six missions

Who fills each role follows the rule already in the game: the player picks one of four people, and the others become duty officer, squad and fourth. At most two companions are in the field at once.

| | Setting | Time | Main activity | Combat |
| --- | --- | --- | --- | --- |
| M1 | Silent Valley | Day 1, evening | Survey | One optional encounter |
| M2 | High meadow, abandoned camp, health post | Day 2, before dawn | Reading a scene, two ways past armed men | Two encounters: the ravine and the health post |
| M3 | Underground station | Day 2, afternoon | Investigation | None |
| M4 | Devgarh, a river town | Day 3, rain | People, conflicting orders, a night raid | Two encounters, both away from people: the depot and the river road |
| M5 | Snow, moraine, works camp | Day 3, night | Approach, infiltration, holding ground | Three encounters: the way up, the camp, the tunnel mouth |
| M6 | The headwall, then the valley | Day 4, before dawn | The final decision | None by design |

## Pace and action

There is no invading army, and that stays the central mystery. There **is** an armed opponent with a reason: Saral's guards. They are paid to keep people away from the works, they were told the task force are thieves in uniform, and after Mission 02 they know a witness is loose. Each mission raises what they stand to lose.

| | What the guards want | Why it can come to shots | Encounters | Meant share of play in tactical situations |
| --- | --- | --- | --- | --- |
| M2 | The wounded signaller and Yusuf Dar, before they talk | They hold the health post's door and the nearest ford | 2 | About half |
| M3 | Nothing: they do not know the way in | It cannot, and the quiet is the point | 0, but one timed run through a flooding gallery | About a fifth |
| M4 | Their papers and Lepcha out of town tonight | Loaded lorries, armed drivers, an order to let nobody through | 2 | About 40 percent |
| M5 | The certificate burned and the plug "sealed" | It is their ground and their last night | 3 | About 60 percent |
| M6 | Nothing any more | They have gone or given up | 0 | Tension from water, cold and time |

The shares are targets for level design, to be measured when each mission is played through. They are not measurements.

**Every encounter must**

1. have at least three ways through: unseen, by a trick or by talking, and by force. All finish the mission, and none is marked as the right one;
2. give the squad a job that one person cannot do: carry, cover, cut the power, hold a door, draw attention;
3. use the rules the game already has: sight, sound, memory, calls for help, cover, courage. Nobody knows where the player is without having noticed them;
4. be easier or harder because of an earlier decision, and say so on the spot;
5. leave an opponent the chance to give up or go home, and be remembered later;
6. use new ground each time, not the same yard with more people.

---

## Mission 01: The Silent Valley

1. **Summary.** As it is today.
2. **Location.** Unchanged.
3. **Briefing.** Unchanged.
4. **Main objectives.** The same seven, in the same order.
5. **Optional objectives.** The same six.
6. **Characters.** Unchanged.
7. **Dialogue.** Every existing line stays.
8. **Investigation.** Three small, optional things to look at are **added** to what is already there and are canon from now on. None is required, explained, announced as a task or able to block anything. Objectives, dialogue and every way to finish stay as they are:
   - *Gate register:* a Sector staff car on Day -5, signed in and out by the same hand. The lorry company's stamp appears on every ration run.
   - *Enamel sign in the relay bunker,* half painted over: "KEY OUT BEFORE SH".
   - *Tag on the junction generator,* its name filed off, leaving "HW 07".
9. **Stealth and combat.** Unchanged.
10. **Decisions.** The nine already saved.
11. **Consequences.** All read later; see [04-BRANCHING.md](04-BRANCHING.md).
12. **Completion.** Unchanged.
13. **Transition.** The completion screen gains "Continue to Mission 02". Its last line already fits: "Somebody in this valley is still transmitting."

---

## Mission 02: Ghost Signal

**Built in 0.7.0.** This describes the mission as it can be played. It differs from the approved outline where the Stage 5.3 brief asked for something else; the differences are at the end.

1. **Summary.** Kestrel spoke for the last time four nights ago from a relay camp in Kuhasa Meadow. Sector says the camp was struck and all four accounted for. Since last night something up there has sent two clicks every nine minutes on their frequency. The team goes up in the dark, finds a camp that was not left by people in a hurry to flee, a hut that listens to water, a wounded signaller nobody had missed, and a second man who asks them not to use the radio.
2. **Location.** *Kuhasa Meadow*, 3,250 m. Road head in the last trees, trail with cairns, abandoned relay camp, ravine with a cut footbridge and three fords, relay hut with a mast, five stone houses with a health post, shepherds' lookout, old works shed. Starts blue and nearly dark. The light moves on with the objectives and ends at sunrise.
3. **Main objectives, 16.** Officer at the road head, trail, two signs on the trail, camp, any four things in the camp, the radio that was set aside, what the squad makes of it, the mast, the source of the clicks, the recording, the settlement, the wounded man, the report, the lookout, the witness, the headwall at 06:40.
4. **Optional, 4.** Who is searching the ravine. What is being measured. The men at the health post. The works shed.
5. **People.** Squad, fourth and duty officer as in Mission 01; Naik Karan Thapa (signaller, head wound), Havildar Yusuf Dar (Kestrel), Pema Lhamo (health worker), Gonbo (herder), Lt Col Sanyal on the radio only.
6. **Investigation.** Everything lies there for a reason and answers something: dried batteries and a coiled aerial (switched off on purpose), washed cups (they came back once more), a label counting five packs (the briefing names four), a survey stone older than the pass, a recording twelve seconds longer than Sector's copy, a drum that has climbed for seven months beside a stream that has fallen, a search order typed thirty minutes after the only call for help, waybills for cement going up to where nothing is built.
7. **Two encounters.** Both can be left alone, talked through, avoided or fought. Before dawn everybody is harder to see.
   - **The ravine.** Three hired men rest above the eastern ford with a search sheet. *Unseen:* the middle or western ford, or behind their backs. *Trick:* the herders' bell draws one of them away. *Talk:* the hut's field telephone reaches their post; the right name, found in the hut's log, sends them home, and a wrong one wakes them. *Force:* boulders on both banks give cover.
   - **The health post.** Three men, four if the recording was sent at once, wait at the only door they know. *Unseen:* the goat track behind the pens to the back door. *Trick:* the generator feeds their lamp. *Talk:* from the low wall; they go if you can show what they are really guarding, and refuse a bare claim. *Force:* possible, and paid for in what people think of you.
   - They notice only what they see and hear, tell each other, look for you, use cover, do not stray far from their post for a noise, and can be made to give up.
8. **Decisions.** What to do with the recording (`sent`), what the camp says (`camp_view`), and the two that carry the campaign:
   - **`briefing`, what Sector is told.** *Open:* Sanyal answers in kind and reads out the one line that was kept from her; the search sheet is known to be in your hands. *Guarded:* she notices, says so, and shares nothing. The sheet stays proof that only you hold.
   - **`dar`, who learns of the witness.** *Called:* a lorry is sent, and the morning shot comes nine minutes early. *Clinic:* he lies two beds from the other man on the same list. *Sheltered:* with Gonbo's herders, offered only if Gonbo has been spoken to and has reason to trust you. Six people know.
9. **What Mission 03 receives.** Both decisions, `sent`, `camp_view`, both encounter outcomes, five pieces of evidence with whether Sector has a copy, the status of Dar and Karan, what each person remembers, and every find. Mission 03 itself is not built, so its different openings are not either.
10. **End.** A light on the headwall, dust, and the ground moves. The team knows somebody is blasting, that Kestrel went by itself, and that a call for help was answered with a search order. Why is left open.

**Different from the approved outline.** Sanyal is heard, not met. The bearings by hand-held receiver, the rope-bridge crossing with a carried man and the relief of Stanzin are not in the mission; the brief for 5.3 replaced them with the camp, the relay hut and the witness on his feet. The question of Stanzin's set (`stanzin`) moves to the opening of Mission 03, before anything depends on it.

---

## Mission 03: The Forgotten Station

**Built in 0.8.0.** This describes the mission as it can be played. The approved outline follows below it.

1. **Summary.** Over the cold fire where Kestrel stopped, a written order: find the persons responsible, detain them, seal the entrance, touch nothing. Behind the deodars lies a station that has been on no plan since 1994. Three people live in it. One of them has written three letters about a lake.
2. **Location.** *Station Dhruva*, 3,230 m: forest path and cold fire, cutting with a steel door, goat path to a ledge with a ventilation hood; underground a long passage, listening room, bunk room with 48 calendars, orderly room, sick room, machine room, gauge room; one floor down the lower gallery, drawing office, Door Four, wet chamber, ventilation shaft, gauge gallery and the barred way into Gallery One. Overcast afternoon outside, lamps in pools inside.
3. **Main objectives, 12.** Officer, two signs of the one who walks here at night, the way in, any four things in the living quarters, the sentry, the engineer, the three warnings, what happens to Pant, the water at 16:10, out of the lower level, into the open, the telephone.
4. **Optional, 4.** Where the air comes from (leaning flame, dry leaves, or the hood on the ledge). The seven names. Meher's tape against the wall plan. The drawing that was withdrawn (register, then the right drawer).
5. **Three ways in.** Answer the voice in the speaking tube with the name of the pass (known from Mission 01, or read on a milestone here); climb down the shaft from the ledge; break the bolt, which costs goodwill and some burnt letters. No answer locks anybody out.
6. **No combat.** Weapons stay on safe. The danger is the water. It rises slowly enough to walk out of whichever way was chosen, and nobody can drown in it.
7. **Decisions.**
   - **`stanzin`.** Sign under his name, or relieve him as Sector asks. If he stays and the line at the junction was not passed by, the station's field telephone reaches him over the old trunk: a line Sector cannot hear.
   - **`pant`.** He goes on working with somebody beside him, stays in the station until his drawings are checked, or is arrested.
   - **`water`.** *Door:* wound shut from the wet side, the stamped originals are lost, the way out is the gauge gallery or the shaft. *Archive:* the originals and the true drawing are carried out, the lower level fills, Door Four stands open under water.
8. **What Mission 04 receives.** All three, how the station was entered, whether the initials were owned or hidden, what each person thinks of it, and four pieces of evidence: the typed samples, the three warnings (held or lost), Sheet 14 (held, copied, or never found) and Meher's measurements.
9. **End.** Sanyal wants the forty-one people of Sonapani taken home tomorrow, as proof that nothing is wrong.


1. **Summary.** Beneath the deodars is an army station that does not exist. Inside are the typewriter, the sentry, the engineer, and three warnings with our own stamp on them. No shot is fired by anybody.
2. **Location.** *Station Dhruva*: listening room, bunk room with forty years of calendars, typing room, archive, ventilation shaft, gauge gallery, Door Four. Lamps in pools, dripping water, warm rooms and cold tunnels.
3. **Opening briefing.** In the forest, over the cold fire from M1. Sanyal's written order: find the persons responsible, detain them, seal the entrance, touch nothing.
4. **Main objectives.** Find the way in. Search the living quarters. Find the sentry. Speak with Ishwar Pant. Read the warnings. Deal with the water.
5. **Optional.** Find the ventilation shaft (three signs lead to it, see [04](04-BRANCHING.md#when-somebody-can-die)). Read all seven names. Find the Gallery Two drawing. Compare Meher's measurements with the wall plan.
6. **Characters.** Squad and fourth, Pant, Sarita, Joshi, Stanzin on the telephone.
7. **Important dialogue.**
   - A voice behind the door: "What do people here call the pass?"
   - Pant: "I sent it to the army three times. I kept the receipts. I used to be the army."
   - Joshi: "I should not have left the post, sir. Nobody answered, so I went to look."
8. **Investigation.** The heart of the campaign. Letter samples match the forged orders. The relay manual has an author. **The third warning carries the initials of Task Force Vajradhar: Aditya Menon's.** Item 14 of a sixty-page digest, initialled unread. If the player is Aditya, they find their own hand.
9. **Stealth and combat.** None. The station's danger is the water: closing the door or saving the archive is a run against a rising flood, with companions sent to hold a hatch or carry crates. There are three ways in: *invited*, by giving the name of the pass; *unnoticed*, by the shaft; *forced*, through the door, which costs the first ten minutes of goodwill and some of the evidence.
10. **Major decisions.**
    - **Pant.** *Let him work* under watch. *Hold him here* until the drawings are checked. *Arrest him* as ordered.
    - **Water.** The second shot comes at 16:10. Water breaks into the lower gallery, where Pant's sheet says there is only rock. There is time for one thing. *Close Door Four,* which holds the water back and keeps the gauge gallery dry. *Save the archive,* which rescues the stamped originals and the true drawing.
    - A player who found the drawing earlier can close the door **and** know the truth, but has no original to prove it.
11. **Consequences.** Evidence, routes in M5, what is possible in M6, how Sarita, Vikram and Nandita see the player.
12. **Completion.** The water is dealt with, by either means, and everybody is above ground.
13. **Transition.** Sanyal telephones: the 41 are to be taken home to Sonapani tomorrow, as proof that nothing is wrong.

---

## Mission 04: Lines of Trust

**Built in 0.9.0.** This describes the mission as it can be played. The approved outline follows below it.

1. **Summary.** A river town in its fourth day of rain. In the school kitchen the colonel pours tea and hands over an order to take forty-one people home, below the lake. Whoever answers it decides who sleeps in the way of the water.
2. **Location.** *Devgarh*, 3,220 m: school with kitchen and hall, bazaar street, Karim Wani's shop, clinic, block office, tea stall, bus stand with an army post, houses, fields, river wall and footbridge; the works yard on the river terrace with an office and a cold store; the sawmill in the north, the river road through a cut, the terrace path, and the threshing floors above everything. Grey afternoon, dusk once the order is answered, then night. It rains throughout, but not indoors.
3. **Main objectives, 11.** Tea, the people of Sonapani, any three things the town knows, the answer to the order, where people sleep and what they are told, the delivery book, the forty-one at the sawmill, the river road, the night's quarters, the river, the officer at the footbridge.
4. **Optional, 6.** Dhanraj's message to his granddaughter, a driver's story about the barrier, the distribution list, the man in the cold store, and both encounters.
5. **The yard.** Six men, seven if shots were fired at the junction in Mission 02. *Unseen* through the gap behind the coal or along the river, with or without the generator. *Talk* at the gate: a real order, or the carbon copies on the office wall. An empty bluff is refused. *Fight.* The lorries leave when the book has been read, unless there was a fight.
6. **The river road.** Four men and a lorry. *Unseen* by the terraces. *Talk*, if Balbir was listened to, or if the old driver recognises Vikram; he does not after a fight in the yard. *Fight*, with the people behind the bend listening. All three ways lead on.
7. **Decisions.**
   - **`order`.** Obeyed, refused, or asked for in writing. Sanyal becomes an ally only if it is asked for in writing *and* something lies on the table that cannot be filed away: the stamped originals from the station, or a witness after a frank briefing. Without either she signs and stays bound. A refusal turns her against the squad.
   - **`shelter`.** Home follows from obeying. Otherwise the school, warm and by the river, or the threshing floors, high and cold.
   - **`truth`.** The lake, or a precaution.
   - **`lepcha`.** Taken out of the cold store with his report, or driven up to the works on the last lorry.
   - **`guard`.** One of the two companions stays with the people, or nobody. Whoever stays is not on the mountain in Mission 05.
8. **What Mission 05 receives.** All five, how both encounters ended, the second load in Gallery One, the three flashes that lower the chain, and up to three pieces of evidence: the written order, the office's own copy, Captain Lepcha's report.
9. **End.** The river drops while it rains, and the road goes.

1. **Summary.** The village is found, safe and angry. Headquarters says take them home. Pant says uphill. The people themselves have been lied to twice and would like to be asked.
2. **Location.** *Devgarh*: old school, bazaar street, river terrace, footbridge, Saral's transport depot, upper threshing floors above the town. Rain, grey daylight, a loud river. The game's first inhabited town.
3. **Opening briefing.** In the school kitchen, with Sanyal, over tea. The order is reasonable, signed and wrong.
4. **Main objectives.** Meet the people of Sonapani. Hear the order. Find out what the town knows. Decide where people sleep tonight. Get into the depot before it is emptied. Bring the convoy through the river road.
5. **Optional.** Find Captain Lepcha, held in the depot's cold store. Ask the drivers about the barrier. Give Dhanraj's message to his granddaughter. Find the transport office's distribution list.
6. **Characters.** The duty officer joins in person for the first time. Squad and fourth, Sanyal, villagers, the lorry drivers, Lepcha, Suri (briefly, and polite).
7. **Important dialogue.**
   - A villager: "The first letter was a lie and it was kind. What is this one?"
   - Vikram, on the seven coffins he helped carry down in 2006: "They were light. I said so to a captain. He said I was tired."
   - Suri: "I have six hundred people who are paid on Friday. Tell me which of them you would like to telephone."
8. **Investigation.** Conflicting intelligence in one place: Sector's note, Pant's levels, the river's own marks on the footbridge pier, and an old woman who remembers 2006. The office list ends the hunt for a spy: there was never one.
9. **Stealth and combat.** Weapons stay holstered in the school and the bazaar, as they do in the outpost today. Both encounters happen after dark, where nobody lives.
   - **The depot,** on the river terrace a kilometre below the town, behind a wall. The office is being cleared into two lorries. Eight men, one searchlight, a dog that barks at strangers but does not attack. *Unseen:* over the coal heap with the generator cut by a companion, whose timing is the player's to order. *Trick:* drive in on a real movement order, if somebody in the office wrote one. *Force:* two teams, gate and river side, and the lorries must not leave.
   - **The river road.** The 41 are on their way to wherever the player sent them, and the last lorry from the depot blocks the footbridge road. The people wait behind a bend, out of any line of fire, with the companion who leads them. *Unseen:* round by the terraces on foot, slow with old people. *Talk:* the drivers brought these people here and carried their children; two of them can be turned. *Force:* clear the cut above the road first. Shots carry, and the people behind the bend remember them.
   - If people were sent **home**, the same road leads the other way and the block is there to stop them seeing the works lorries.
10. **Major decisions.**
    - **The order.** *Obey it. Refuse it. Ask for it in writing,* and put something on the table that cannot be filed away.
    - **Where people go.** *Home* follows from obeying. Otherwise *the school,* warm and beside the river, or *the threshing floors,* safe and freezing.
    - **What they are told.** *The truth about the letters,* or *something calming.* People told the truth argue tonight and move by themselves later.
    - **Who stays with them.** One companion, or nobody. With somebody beside them, nobody is left behind if the water comes. Whoever stays is not on the mountain in M5. For Rohan it is a first independent command.
11. **Consequences.** Sanyal becomes an ally, stays bound to her orders, or stands against the player. Squad for M5. Who is in the water's way in M6.
12. **Completion.** Everybody has a place for the night, and the road question is settled.
13. **Transition.** The river drops a hand's width in an hour while it is still raining. Something upstream is holding it back. Then the road goes.

---

## Mission 05: Point of No Return

**Built in 0.10.0.** This describes the mission as it can be played. The approved outline follows below it.

1. **Summary.** Cut off, past midnight, in snow. The road ends at a lorry shed, and above it lies the works with two loads in it, one of which nobody asked for.
2. **Location.** *Thandi Seedhi*, 3,220 to 3,280 m: the lorry shed, the works road with its chain, a shelf with old pipes in the east, a frozen fall with rungs in the west, the lookout of 1966, the moraine crest above Chhaya Tal, the works yard with three lamp masts, core shed, bunk hut, mess, Suri's office and relay hut, and in the headwall Gallery One and the end of the gauge gallery. Night; it snows harder towards four.
3. **Main objectives, 9.** The table in the shed, the way up, the two lieutenants, the load in Gallery One, time for Lt Bhandari, what Devgarh hears, the night shift or the office, Nikhil Suri, the gauge.
4. **Optional, 7.** Pant and the true drawing, the young guard, the escape shaft (a place where snow does not stay), and the four encounters.
5. **Ways up.** *The gauge gallery*, if Door Four was closed. *The Cold Stair*, if Dhanraj's door is open and Pant was not arrested; it comes out behind the lookout and passes the crest. *The road*, always: past the chain with the three flashes or a true word, round it by the pipes, or through it. Whoever is on a way that is not taken stays where they are.
6. **The works.** Each mast has a switch where its light ends. A guard goes to see why it is dark, and leaves his place for it. The core shed has a loose board at the back. The men at the gate can be talked to by somebody with something true to say. People off shift are unarmed and raise no alarm.
7. **The tunnel mouth.** Lt Bhandari needs a little over a minute, and less if nobody at the works has noticed anything. Stay in the dark, tell them what the firing plan says about the shift in the refuge, or hold the door.
8. **Decisions.**
   - **`drawing`.** Shown to Pant or kept back. If he is not asked, it was kept back.
   - **`warning`.** *Opened*: Devgarh hears the siren, the added load goes, and the door is sprung. *Silent*: the load is made safe, and nobody below knows. *Old line*: both, if Stanzin kept his set and the junction was looked at.
   - **`works`.** The night crew under the snow, or the certificate in the burning office. If the player goes for the certificate, all eleven are still brought out, but late, by Lt Sethi and by their own hands.
9. **What Mission 06 receives.** All three, the escape shaft if it was found, the state of the door, who is on the mountain, and up to one piece of evidence: the certificate.
10. **End.** The gauge clicks without a gap.

1. **Summary.** Cut off, at night, in snow, the team climbs to the works below the pass. Pant has one charge. Saral has quietly added another.
2. **Location.** *Thandi Seedhi*, the Cold Stair: cut steps, iced moraine, floodlit works camp, spoil heaps, a tunnel mouth, the edge of Chhaya Tal. Night, wind, drifting snow, work lights.
3. **Opening briefing.** In a lorry shed at the end of the road, with a lamp and a map. **Who is in the room, and what is on the table, is entirely the result of earlier missions.**
4. **Main objectives.** Decide the way up. Reach the works. Find Meher and Arvind. Find out what Saral has placed in Gallery One. Warn Devgarh or decide not to. Clear the works.
5. **Optional.** Put Pant and the true drawing together. Give the young guard a way out. Recover Saral's 2011 certificate. Match the headwall's three flashes, to pass as the night shift.
6. **Characters.** Whoever is left of the squad, Meher, Arvind, Sarita, Pant, Suri, the young guard, the duty officer or Stanzin by line.
7. **Important dialogue.**
   - Meher, reading a label upside down on Rohan's boots: "You are still wearing them on the correct feet. Good."
   - Suri: "It has held for fifteen years." Meher: "So does everything, until the last day."
   - Pant, looking at the drawing: "This is my station. That is not my tunnel."
8. **Investigation.** Camp records, core samples, the changed firing plan, the certificate signed by somebody who was in another city that day.
9. **Stealth and combat.** Three encounters, the hardest in the game, in snow and work light.
   - **The camp.** Floodlit lanes, a tower, warm huts with people off shift who are not armed. The squad can put out the lights in sections, so darkness is something to be made and used. Guards surrender when their way out is cut.
   - **The tunnel mouth.** Meher needs a few minutes with Saral's charge, and the last guards want the office papers burned and the tunnel shut. The player holds the mouth: two approaches, a companion for each, spoil heaps for cover. It is prevented if the camp was taken without an alarm, and shortened if the guards' chief has been shown the certificate.
   - **The way up,** which depends on earlier missions. Three ways. *The gauge gallery,* if Door Four was closed: short, dark, arrives behind the camp. *The Cold Stair,* if Sarita will guide: silent and exposed. *The works road:* open, contested, the only one always there. A treated young guard opens a gate. An allied Sanyal sends an order that makes half the guards go home.
10. **Major decisions.**
    - **The warning.** Devgarh's siren hangs on the relay. *Open the relay:* the town is warned, and Saral's charge goes off, cracks the plug and springs Door Four. *Stay silent:* the charge can be made safe, and nobody below knows. *Use the old line:* both, if Stanzin was trusted with his set and the junction was examined.
    - **The burning office.** A slide traps the night crew while Suri's office burns. *The crew* or *the certificate.*
    - **The drawing.** *Show Pant* he is wrong, or *keep it back* because he may break.
11. **Consequences.** Set directly by these three, and carried into the last hour.
12. **Completion.** Saral's guards are gone or have given up, and Suri has stopped giving orders.
13. **Transition.** The gauge clicks without a gap.

---

## Mission 06: The Last Frontier

**Built in 0.11.0.** This describes the mission as it can be played. The approved outline follows below it.

1. **Summary.** The lake is coming down the mountain one way or another. What is left to decide is how, when, and who is standing where.
2. **Location.** *Chhaya Tal*, 3,260 to 3,280 m: the moraine crest with its cairns and a school bench, the lake with old ice hanging where the surface used to be, the low place where Pant wants to open it, the old headworks with the keeper's hut, the valve chamber of 1979 behind a gate with a new padlock, the wet side of Door Four, Gallery Two, and an iron hood on the slope below. Devgarh's lamps can be seen far down. It is night when it begins and morning when it ends.
3. **Main objectives, 7.** The lake, the gate, Door Four, what is still possible, what is to be done, doing it, the crest at dawn.
4. **Optional, 4.** Ringing the valley, the seven hooks, Mohan Negi's lamp, and saying goodbye.
5. **No fight and no countdown.** Water stands higher every time one looks at it, people get quieter, and Lt Bhandari reads the gauge aloud.
6. **The decision.** Before it, Lt Bhandari says who is still below, whether they have been warned, and whether there is a way out for whoever winds the door. Every answer can be talked through first and taken back. At least two are always there, never all four:
   - **Release**, if Pant is there. With the true drawing in his head the lake runs out slowly. Without it, his charge takes the bank along.
   - **Hold**, if Door Four was shut in Mission 03 and has not been sprung. Three valves, half a turn each, and listening in between.
   - **Close**, if it is open or sprung. Fifty-two turns from the wet side, in rising water. The player goes, or lets one of the two companions go who offers. With the shaft cleared one walks out; if it is only known, one is injured; if nobody knows of it, Lt Bhandari says so before anybody leaves.
   - **Leave.** Ring everybody by name, go up to the crest, and see what happens.
7. **What is seen.** A slow release runs down Kharak gorge. If the bank goes, brown water with ice and whole trees comes down the gorge, spreads over the valley floor, and the lights of Devgarh go out part by part. The upper town keeps its lights.
8. **End.** Everybody who is there stands at the crest while it gets light, and each has something to say or to leave unsaid.

**The epilogue, Eleven Days Later,** is a chapter of its own: a walk through the Silent Valley of Mission 01, past the gate, what Sector has written, Sonapani, a board of apple wood with seven names, and Himshikhar. Each of the four is somewhere in the valley with one short conversation. After a flood it is the same valley under silt: the outpost stands in it up to its roofs, and the gate has moved up to the ridge. If the player's character was lost, somebody else walks through, and there is an eighth name. The last words are Stanzin's. A page of plain facts closes the campaign: the lake, the people, the four, the evidence, what is known, the army, the valley.

**Differences from the outline.** The names are rung from the valve chamber before the decision, not after it. The walk down is not played; the epilogue begins in the valley. Dhanraj and Sodhi answer the telephone by where people sleep and who is with them.

1. **Summary.** The lake is coming. How, when and onto whom is still open.
2. **Location.** *The headwall*: valve chamber, wet side of Door Four, the moraine crest above a black lake, one lamp. Then the **Silent Valley from Mission 01**, changed by what was decided.
3. **Opening briefing.** None. Meher reads the gauge aloud while people decide.
4. **Main objectives.** Reach the chamber. Learn what is still possible. Say who does what. Carry it out. Walk down.
5. **Optional.** Say goodbye properly, or not. Ring the names. Go back for the lamp.
6. **Characters.** Everybody who is still there.
7. **Important dialogue.**
   - Pant: "I have closed this door once in my sleep every night for twenty years."
   - Dhanraj, on the outpost telephone: "Is she wearing her good coat?"
   - The last line belongs to Stanzin, and depends on the ending.
8. **Investigation.** One last contradiction to read: the lake is lower than it should be, so water is already going somewhere.
9. **Stealth and combat.** None. The tension is time, cold and people. There is no visible countdown.
10. **Major decision.** Before it, Meher says plainly what is known: who is still below, whether they have been warned, and whether there is a way out for whoever winds the door. Nobody can choose without having heard it. *Release* the lake, if Pant is there. *Hold* the door if it is shut, or *close* it from the wet side if it is not. *Leave* and get everybody out. Which of these exist, and what they do, was decided over five missions.
11. **Consequences.** The three endings.
12. **Completion.** The player walks out, or does not.
13. **Transition.** The epilogue: a walk through the Silent Valley, eleven days later, in first person, past the places of Mission 01.

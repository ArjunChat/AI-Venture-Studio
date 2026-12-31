import * as THREE from 'three';
import { releaseShared } from './assets';
import type { DialogueChoice, DialogueLine } from '../../data/dialogue/mission01';
import type { Vec2 } from '../../data/world/layout';
import { VOICE } from '../../data/dialogue/voice';
import { missionOf } from '../../app/mission';
import { CAMPAIGN, FIRST_MISSION, missionById } from '../../data/campaign/missions';
import { useGame, type MenuScreen, type Overlay } from '../../store/gameStore';
import { useWardrobe } from '../../store/wardrobeStore';
import { usePlayer } from '../../store/playerStore';
import { useSettings, type Settings } from '../../store/settingsStore';
import { clamp, damp, dampAngle, wrapAngle } from '../../utils/math';
import { audio, type Surface } from '../audio/AudioManager';
import { sounds } from '../audio/SoundBank';
import { PlayerCamera, type Framing } from '../camera/PlayerCamera';
import type { Gesture, Held } from '../firstperson/gestures';
import { CharacterController } from '../characters/CharacterController';
import { displayName, getCharacter, type CharacterId } from '../characters/CharacterData';
import { CombatPresenter } from '../combat/view/CombatPresenter';
import { ORDERS, type OrderId } from '../../data/combat/squad';
import type { WeaponId } from '../../data/combat/weapons';
import { useCombat } from '../../store/combatStore';
import type { InteractTarget } from '../interaction/InteractionManager';
import type { SceneLine } from '../scenes/SceneDirector';
import { ConversationStage } from '../narrative/ConversationStage';
import { NPCManager } from '../npcs/NPCManager';
import { NO_INTENT } from '../player/PlayerState';
import { advance, nextMission } from '../campaign/progress';
import { saveManager, type SaveGame } from '../save/SaveManager';
import type { MissionPackage } from '../missions/MissionPackage';
import { forgetLevel, levelOf } from '../world/Level';
import { QUALITY } from '../world/quality';
import { Moments } from '../world/Moments';
import { WorldManager } from '../world/WorldManager';
import { GameLoop } from './GameLoop';
import { InputManager, type Action } from './InputManager';
import { SceneManager } from './SceneManager';
import { finishedSave, Simulation } from './Simulation';

interface Session { sim: Simulation; /** How often the player has been taken somewhere else, as far as the picture knows. */ taken: number; combat: CombatPresenter; moments: Moments | null; /** Seconds since the player went down. */ lost: number; wantCheckpoint: boolean; view: PlayerCamera; /** The player's shadow. */ body: CharacterController; npcs: NPCManager; talking: InteractTarget | null; stage: ConversationStage | null; /** What the player's eyes rest on while talking or reading. */ focus: Framing; lastYaw: number; landed: number; saveIn: number; /** The line of a scene being spoken, and who performs it. */ said: SceneLine | null; voice: ConversationStage | null; /** The scene whose lead the player has declined by looking or moving for themselves. */ free: string | null }
/** People who asked their system for less motion are never turned around. */
const CALM = matchMedia('(prefers-reduced-motion: reduce)');
const HELD: readonly string[] = ['page', 'glasses', 'mic'];
/** Hand signals that go with orders. */
const SIGNAL: Record<OrderId, Gesture> = { follow: 'beckon', regroup: 'beckon', hold: 'fist', move: 'point', interact: 'point', cover: 'lower' };
const FROZEN: Overlay[] = ['pause', 'settings', 'map', 'intro', 'complete', 'loadout', 'failed'];

/** Presents the Simulation: rendering, input, audio and the bridge to the UI stores. */
export class GameEngine {
  private readonly sm: SceneManager; private world: WorldManager; /** Building the world was begun, and it stands complete. */ private begun = false; private standing = false; private readonly input: InputManager; private readonly loop: GameLoop;
  session: Session | null = null;
  private readonly focus = new THREE.Vector3(); private readonly gaze = new THREE.Vector3(); private readonly lookAt = new THREE.Vector3(); private readonly up = new THREE.Vector3(0, 0.45, 0); private publishIn = 0; private menuTime = 0; private disposed = false;
  private readonly unsub: () => void; private readonly abort = new AbortController();

  constructor(canvas: HTMLCanvasElement) {
    const s = useSettings.getState();
    this.sm = new SceneManager(canvas, s.quality, s.shadows);
    this.world = new WorldManager(levelOf(FIRST_MISSION.level), s.quality, s.shadows, FIRST_MISSION.dress); this.sm.scene.add(this.world.group);
    this.input = new InputManager(canvas, (a) => this.action(a), () => { if (useGame.getState().phase === 'playing' && !useGame.getState().overlay) this.pause(); });
    this.loop = new GameLoop((dt) => this.step(dt), (dt, a) => this.render(dt, a), () => !!this.session && !FROZEN.includes(useGame.getState().overlay));
    this.applySettings(s); this.unsub = useSettings.subscribe((n) => this.applySettings(n));
    document.addEventListener('visibilitychange', () => { if (document.hidden) { if (this.session && !useGame.getState().overlay) this.pause(); audio.suspend(); } else audio.resume(); }, { signal: this.abort.signal });
    addEventListener('pagehide', () => void this.save(), { signal: this.abort.signal });
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); useGame.setState({ error: 'The graphics device was reset. Your progress is saved; reload the page to continue.' }); }, { signal: this.abort.signal });
  }
  private applySettings(s: Settings) { this.sm.setResolution(s.resolution); this.sm.renderer.shadowMap.enabled = s.shadows; this.world.lighting.sun.castShadow = s.shadows; this.input.crouchToggleMode = s.crouchToggle; if (!s.crouchToggle) this.input.crouchToggled = false; this.input.aimToggleMode = s.aimToggle; this.input.bind(s.bindings); const c = this.session?.sim.combat; if (c && c.difficulty !== s.difficulty) c.setDifficulty(s.difficulty); audio.setLevels(s); }

  /** Loads the place of the saved game, or the valley, and shows the menu. */
  async boot() {
    const report = (progress: number, loadingLabel: string) => useGame.setState({ progress, loadingLabel });
    report(0.05, 'Surveying terrain'); const { save, trouble } = await saveManager.recover(), replay = await saveManager.loadReplay(); if (this.disposed) return; await new Promise((r) => setTimeout(r, 30));
    await this.enterLevel(missionOf(save?.mission.missionId ?? ''), report);
    if (this.disposed) return;
    report(0.9, 'Compiling materials'); this.sm.resize(); this.menuCamera(0); await this.sm.renderer.compileAsync(this.sm.scene, this.sm.camera); if (this.disposed) return;
    this.loop.start(); report(1, 'Ready'); useGame.setState({ phase: 'menu', screen: 'main', save, trouble, replay, characterId: save?.characterId ?? useGame.getState().characterId });
  }
  /** Replaces the world with another place. The old one leaves the graphics card first, so two levels are never held at once. */
  private async enterLevel({ level: def, dress }: MissionPackage, report: (progress: number, label: string) => void) {
    const was = this.world.level.def; const same = was.id === def.id && this.world.dress === dress; if (same && this.standing) return;
    if (!same || this.begun) { const s = useSettings.getState(); this.world.dispose(); if (!same) await releaseShared(); forgetLevel(was); this.standing = false; this.world = new WorldManager(levelOf(def), s.quality, s.shadows, dress); this.sm.scene.add(this.world.group); }
    this.begun = true; await this.world.load(this.sm.renderer, this.sm.scene, report); this.standing = true;
  }

  /** Continues a save, or begins a new campaign without one. */
  start(characterId: CharacterId, save?: SaveGame) { return this.play(characterId, { save }); }
  /** Goes on to the mission after the finished one. Nothing is written before the new place stands, so if it cannot be loaded the finished save is still there. */
  async advance() {
    const s = this.session; if (s?.sim.replay) return false; if (s) await this.save(); const from = s ? s.sim.serialize() : useGame.getState().save; if (!from?.mission.finished) return false; const next = nextMission(from.mission.missionId, from.world); if (!next) return false;
    const done = await finishedSave(from); const save = advance(done, next); await this.play(save.characterId, { save, from: done }); return true;
  }
  /** Plays a finished mission again as it was when it began, on the side. The campaign is only read. */
  async replay(mission: string) {
    if (this.session && !this.session.sim.replay) await this.save(); const campaign = await saveManager.loadGame(), pkg = missionById(mission); if (!campaign || !pkg || !campaign.campaign.completed.some((c) => c.id === mission)) return false;
    const begin = pkg === FIRST_MISSION ? undefined : await saveManager.loadStart(mission); if (begin === null) return false;
    const first = begin ?? (await saveManager.loadStart(CAMPAIGN[1].def.id)) ?? campaign; await this.play(first.characterId, { save: begin, replay: true, opening: true }); return true; // the epilogue may have been somebody else's
  }
  /** Goes on with a replay that was left. */
  async resumeReplay() { const r = await saveManager.loadReplay(); if (r) await this.play(r.characterId, { save: r }); }
  async dropReplay() { await saveManager.dropReplay(); useGame.setState({ replay: null }); }

  /** `from` is the finished save that led to this mission; `opening` says that `save` is the first moment of one. */
  private async play(characterId: CharacterId, { save, replay = save?.replay ?? false, from, opening = !save || !!from }: { save?: SaveGame; replay?: boolean; from?: SaveGame; opening?: boolean }) {
    await useWardrobe.getState().hydrate(); const wardrobe = useWardrobe.getState().outfits, detail = QUALITY[useSettings.getState().quality].characterDetail;
    this.input.lock(); useGame.setState({ phase: 'loading', progress: 0.3, loadingLabel: `Deploying ${getCharacter(characterId).name}` }); this.endSession();
    try {
      const st = useGame.getState; await this.enterLevel(save ? missionOf(save.mission.missionId) : FIRST_MISSION, (p, loadingLabel) => useGame.setState({ progress: p * 0.6, loadingLabel })); if (this.disposed) return;
      const sim = await Simulation.create(characterId, {
        onObjectiveComplete: (o, next) => { audio.objective(); this.syncMission(); st().toast('objective', 'Objective complete', o.title); if (next) setTimeout(() => this.session && st().toast('info', 'New objective', next.title), 900); if (this.session) this.session.wantCheckpoint = true; },
        onMissionComplete: () => { audio.missionComplete(); this.syncMission(); void this.save(); setTimeout(() => { if (this.session?.sim === sim) this.overlay('complete'); }, 1500); },
        onOptional: (o, state) => { if (state === 'open') setTimeout(() => this.session?.sim === sim && st().toast('info', 'Optional', o.title), 2600); else { audio.objective(); st().toast('objective', 'Optional objective complete', o.title); if (this.session) this.session.wantCheckpoint = true; } },
        onDiscover: (l) => st().toast('discovery', 'Location discovered', l.name),
      }, save, wardrobe[characterId], useSettings.getState().difficulty, undefined, replay);
      const c = getCharacter(characterId), npcs = new NPCManager();
      useGame.setState({ progress: 0.6, loadingLabel: 'Assembling the task force' });
      const [body] = await Promise.all([CharacterController.load(c.model, c.gender, sim.outfit, { detail: 'low' }), npcs.spawn(sim.pkg.cast, sim.narrative, sim.surfaceAt, wardrobe, detail)]);
      if (this.disposed) { sim.dispose(); return; }
      body.asShadow(); this.sm.scene.add(body.root, npcs.group);
      const view = new PlayerCamera(this.sm.camera, sim.physics);
      const combat = await CombatPresenter.create({ sim, view, camera: this.sm.camera, scene: this.sm.scene, body, npcs, soft: this.world.weather.soft, glow: this.world.weather.glow, detail }, c.model); if (this.disposed) { combat.dispose(); sim.dispose(); return; }
      const moments = sim.pkg.moments ? new Moments(sim.pkg.moments, this.sm.scene, sim.story, this.world.level.terrain.heightAt, (id) => { sounds.play(id); view.landed = 2.6; }) : null;
      this.session = { sim, combat, moments, lost: 0, taken: sim.moved, wantCheckpoint: false, view, body, npcs, talking: null, stage: null, focus: { at: new THREE.Vector3(), fov: 50, lean: 0, near: 1 }, lastYaw: sim.player.bodyYaw, landed: 0, saveIn: 30, said: null, voice: null, free: null };
      this.world.setHour(sim.mission.hour); view.update(sim.player, 1, 0.016, useSettings.getState().fov, 0); this.world.vegetation.update(this.sm.camera.position, 0, true); this.settle(this.session);
      useGame.setState({ progress: 0.85, loadingLabel: 'Compiling materials' }); await this.sm.renderer.compileAsync(this.sm.scene, this.sm.camera); if (this.disposed) return; this.sm.warm([body.root, npcs.group, ...combat.roots]);
      this.syncMission(); this.publish(); this.input.clear(); this.input.takeLook();
      useGame.setState({ scene: null, phase: 'playing', missionId: sim.pkg.def.id, characterId, replaying: replay, dialogue: null, toasts: [] }); this.overlay(opening ? 'intro' : null);
      if (opening) { const g = sim.serialize(); await saveManager.begin(g, from); this.keep(g); }
    } catch (e) { console.error(e); this.endSession(); this.input.unlock(); useGame.setState({ phase: 'menu', screen: 'main', replaying: false, error: 'The mission could not be loaded. Check your connection and try again.' }); }
  }
  private endSession() { const s = this.session; if (!s) return; this.session = null; useGame.setState({ scene: null }); this.input.menuOpen = false; s.combat.dispose(); s.moments?.dispose(); s.npcs.dispose(); s.body.dispose(); s.sim.dispose(); }

  // --- UI-facing commands -------------------------------------------------
  overlay(o: Overlay) {
    useGame.setState({ overlay: o }); this.input.clear(); this.menu(false); this.input.enabled = !!this.session && o === null;
    if (o === null && this.session) { (document.activeElement as HTMLElement | null)?.blur?.(); this.input.lock(); } else this.input.unlock();
  }
  pause() { audio.ui('back'); this.overlay('pause'); void this.save(); }
  resume() { audio.ui('click'); const s = this.session; if (s && useGame.getState().overlay === 'intro') { s.sim.scene.update(0); this.scene(s); } this.overlay(null); }
  async quitToMenu(screen: MenuScreen = 'main') {
    await this.save(); const r = this.session?.sim; if (r?.replay && r.mission.finished) await saveManager.dropReplay(); // its result is kept, and there is nothing left to go on with
    this.endSession(); this.overlay(null); useGame.setState({ phase: 'menu', screen, replaying: false, save: await saveManager.loadGame(), replay: await saveManager.loadReplay(), dialogue: null, toasts: [] });
  }
  async save() {
    const s = this.session; if (!s || !s.sim.canSave) return false; // a fight or a defeat is never written down
    const g = s.sim.serialize(), ok = await saveManager.saveGame(g); if (g.replay) await saveManager.finishReplay(g); this.keep(g); s.saveIn = 30; return ok;
  }
  /** What the interface knows about the last save. A replay never takes the campaign's place there either. */
  private keep(g: SaveGame) { useGame.setState(g.replay ? { replay: g, savedAt: Date.now() } : { save: g, trouble: null, savedAt: Date.now() }); }
  /** Keeps a restart point as soon as it is quiet. */
  private async checkpoint() { const s = this.session!; s.wantCheckpoint = false; await saveManager.saveCheckpoint(s.sim.serialize()); await this.save(); }
  /** Back to the last checkpoint, or to the start of the mission. */
  async restart(from: 'checkpoint' | 'mission') {
    const s = this.session; if (!s) return; const { characterId: id, replay, pkg } = s.sim, c = from === 'checkpoint' ? await saveManager.loadCheckpoint(replay) : null; if (c?.characterId === id) { await this.play(id, { save: c }); return; }
    const first = pkg === FIRST_MISSION ? undefined : await saveManager.loadStart(pkg.def.id); if (first === null || (s.sim.mission.finished && !replay)) { await this.quitToMenu(); return; } // never a new campaign in place of a later mission, or over a finished one
    await this.play(id, { save: first, replay, opening: true });
  }
  equip(id: WeaponId) { const s = this.session; if (!s) return; s.sim.combat.arsenal.equip(id); audio.interact(); s.combat.hands.gesture('take'); if (!s.sim.combat.arsenal.active) this.input.selectWeapon('primary'); this.overlay(null); this.input.selectWeapon('primary'); s.wantCheckpoint = true; }
  private menu(open: boolean) { this.input.menuOpen = open; if (useCombat.getState().menu !== open) useCombat.setState({ menu: open }); }
  command(id: OrderId) {
    const s = this.session; this.menu(false); if (!s?.sim.combat.squad.active || s.sim.player.down) return; const cam = this.sm.camera, d = cam.getWorldDirection(this.gaze), from = { x: cam.position.x, y: cam.position.y, z: cam.position.z }; s.combat.hands.gesture(SIGNAL[id]);
    if (s.sim.encounter.order(id, from, { x: d.x, y: d.y, z: d.z }) && id === 'move') { const h = s.sim.combat.pointAt(from, d).point; s.combat.mark(h.x, h.z); } this.publish();
  }
  /** Moves the conversation on, optionally through a choice. */
  advanceDialogue(choice?: DialogueChoice) {
    const d = useGame.getState().dialogue, s = this.session; if (!d || !s) return;
    const line = d.lines[d.index]; if (line.choices && !choice) return;
    if (choice && s.talking) s.sim.choose(choice, s.talking);
    const lines = choice ? [...d.lines.slice(0, d.index + 1), ...choice.reply, ...d.lines.slice(d.index + 1)] : d.lines;
    if (d.index + 1 < lines.length) { useGame.setState({ dialogue: { ...d, lines, index: d.index + 1 } }); this.perform(lines[d.index + 1]); return; }
    const t = s.talking; audio.stopVoice(); s.stage?.end(); s.stage = null; s.talking = null; s.view.framing = null; s.combat.hands.take(null); useGame.setState({ dialogue: null }); this.overlay(null); if (t) s.sim.endInteraction(t); this.syncMission();
  }

  private action(a: Action): boolean {
    const g = useGame.getState(); if (g.phase !== 'playing' || !this.session) return false;
    const o = g.overlay;
    if (a === 'pause') { if (o === null && useCombat.getState().menu) this.menu(false); else if (o === null) this.pause(); else if (o === 'pause' || o === 'map' || o === 'intro' || o === 'loadout') this.resume(); else if (o === 'settings') this.overlay('pause'); return o !== 'dialogue' && o !== 'complete' && o !== 'failed'; }
    if (a === 'map' && (o === null || o === 'map')) { audio.ui('click'); this.publish(); this.overlay(o ? null : 'map'); return true; }
    if (o === 'dialogue' && (a === 'interact' || a === 'jump')) { this.advanceDialogue(); return true; }
    if (o === 'intro' && (a === 'interact' || a === 'jump')) { this.resume(); return true; }
    if (o !== null) return false;
    if (a === 'torch') { const p = this.session.sim.player; p.torch = !p.torch; audio.torch(); this.publish(); return true; }
    if (a === 'interact') { this.interact(); return true; }
    if (a === 'command') { if (this.session.sim.combat.squad.active) { this.menu(!useCombat.getState().menu); audio.ui('hover'); } return true; }
    if (a.startsWith('pick')) { const o = ORDERS[Number(a.slice(4)) - 1]; if (o) this.command(o.id); return true; }
    if (a === 'weapon') { const s = this.session.sim.combat.arsenal; this.input.selectWeapon(s.active === 'primary' ? 'secondary' : 'primary'); return true; }
    if (a === 'handle') { this.command('interact'); return true; }
    if (a === 'follow' || a === 'hold' || a === 'regroup' || a === 'move' || a === 'cover') { this.command(a); return true; }
    return false;
  }
  private interact() {
    const s = this.session!, now = s.sim.interaction.current; if (s.sim.player.down) return; const hands = s.combat.hands;
    if (now?.kind === 'door') { const open = s.sim.useDoor(now); if (open !== null) { hands.gesture(open ? 'push' : 'pull'); sounds.play(s.sim.doors.get(now.id)?.def.mat === 'steel' ? 'door_steel' : 'door_wood', now); this.publish(); } return; }
    if (now?.kind === 'action') { const r = s.sim.act(now.id); if (r === 'moved') { this.moved(s, now); return; } if (r) hands.gesture(now.id.startsWith('revive_') ? 'help' : (s.sim.pkg.hands[now.id] as Gesture)); if (r === 'loadout') { audio.interact(); this.publish(); this.overlay('loadout'); return; } if (r === 'done') { const lamp = s.sim.pkg.encounters.find((e) => e.power?.object === now.id)?.power; const own = s.sim.pkg.acts?.[now.id]; if (lamp) sounds.play(lamp.sound ?? 'power_down', now); else if (own?.sound) sounds.play(own.sound, now); else audio.interact(); this.syncMission(); this.publish(); return; } }
    if (!now && s.sim.scene.current) { s.sim.scene.end(); this.scene(s); audio.ui('click'); return; }
    const i = s.sim.beginInteraction(); if (!i) return; this.scene(s);
    audio.interact(); s.talking = i.target; this.overlay('dialogue');
    s.stage = new ConversationStage(i.target.kind === 'npc' ? s.npcs.get(i.target.id) : null, [i.target.label, ...(i.target.kind === 'npc' ? [s.sim.nameOf(i.target.id)] : [])], { onAudio: (path) => void audio.voice(`${import.meta.env.BASE_URL}assets/voice/${path}`) }); if (i.target.kind === 'npc') s.npcs.get(i.target.id)?.eyes(s.focus.at); else { s.focus.at.set(i.target.x, i.target.y + (i.target.height ?? 1), i.target.z); const h = s.sim.pkg.hands[i.target.id]; if (h) { if (HELD.includes(h)) hands.take(h as Held); else hands.gesture(h as Gesture); } }
    useGame.setState({ dialogue: { targetId: i.target.id, title: i.target.label, kind: i.target.kind === 'npc' ? 'npc' : 'object', lines: i.lines, index: 0 } }); this.perform(i.lines[0]);
  }

  /** Somewhere else, after a climb or a long way in the dark: the view opens again there. */
  private moved(s: Session, from: { x: number; y: number; z: number }) { s.taken = s.sim.moved; sounds.play('draw', from); useGame.setState((g) => ({ dark: g.dark + 1 })); s.free = null; this.settle(s); this.syncMission(); this.publish(); }
  private settle(s: Session) { s.view.update(s.sim.player, 1, 0.016, useSettings.getState().fov, 0); this.present(s); this.world.lighting.settle(this.sm.camera.position, this.world.gone); }
  /** What the mission shows, hides, and floods. */
  private present(s: Session) {
    const { pkg, story } = s.sim; for (const o of pkg.objects) if (o.gone) this.world.gone[o.gone(story) ? 'add' : 'delete'](o.id); for (const [k, f] of Object.entries(pkg.shown ?? {})) this.world.gone[f(story) ? 'delete' : 'add'](k); for (const [k, here] of s.sim.parked) this.world.gone[here ? 'delete' : 'add'](k);
    if (pkg.flood) this.world.setWater(pkg.flood.map((f) => { const deep = s.sim.water.get(f.id) ?? f.from; return { area: f.area, deep, y: this.world.level.terrain.heightAt(f.base.x, f.base.z) + deep }; }));
  }
  private perform(line: DialogueLine) { audio.stopVoice(); if (!VOICE[line.text]?.audio) audio.dialogue(); const s = this.session; s?.stage?.line(line); if (s?.talking) s.sim.hear(line, s.talking); if (s?.talking && s.talking.id === s.sim.pkg.radio) s.combat.hands.take(line.speaker === displayName(getCharacter(s.sim.characterId)) ? 'mic' : null); } // the console is a radio: speak into it

  /** Shows what the scene does now: who speaks, and whether the view is being led. */
  private scene(s: Session) {
    const { current: c, line } = s.sim.scene; if (line !== s.said) {
      s.voice?.end(); s.voice = null; s.said = line; if (line) { const { who, radio, speaker, ...l } = line; s.voice = new ConversationStage(radio ? null : s.npcs.get(who), [speaker], { onAudio: (path) => void audio.voice(`${import.meta.env.BASE_URL}assets/voice/${path}`) }); s.voice.line({ ...l, speaker }); if (radio) sounds.play('radio'); else audio.dialogue(); useCombat.getState().bark(speaker, line.text); }
    }
    const was = useGame.getState().scene, guided = !!c && s.sim.scene.leads && s.free !== c.id && useSettings.getState().guidedLook && !CALM.matches; if (was?.id !== c?.id || was?.guided !== (c ? guided : undefined)) useGame.setState({ scene: c ? { id: c.id, guided, fade: !!c.fade } : null }); return guided;
  }
  /** Leads the eyes slowly. It only ever turns the head, and only until the player looks or walks. */
  private lead(s: Session, dt: number) {
    const to = s.sim.scene.look!, p = s.sim.player, at = this.lookAt; if (typeof to === 'string') { const b = s.npcs.get(to); if (!b) return; b.eyes(at); } else at.set(to[0], this.world.level.terrain.heightAt(to[0], to[2]) + to[1], to[2]);
    const dx = at.x - p.pos.x, dz = at.z - p.pos.z; p.yaw = dampAngle(p.yaw, Math.atan2(-dx, -dz), 1.5, dt); p.pitch = damp(p.pitch, clamp(Math.atan2(at.y - p.pos.y - p.eye, Math.hypot(dx, dz)), -0.6, 0.5), 1.5, dt);
  }

  // --- frame ---------------------------------------------------------------
  private step(dt: number) {
    const s = this.session!, p = s.sim.player; this.world.towards = s.sim.mission.hour; const active = useGame.getState().overlay === null;
    const intent = active ? this.input.intent() : NO_INTENT; if (intent.x || intent.z || intent.jump || intent.crouch) s.free = s.sim.scene.current?.id ?? s.free;
    s.sim.fixedUpdate(intent, dt); if (s.sim.moved !== s.taken) this.moved(s, p.pos); this.present(s); s.combat.step(); s.moments?.update(dt, s.sim.story); if (s.sim.encounter.checkpoint) s.wantCheckpoint = true; if (s.wantCheckpoint && s.sim.canSave && p.grounded) void this.checkpoint();
    if (p.down && (s.lost += dt) > 2.4) { this.overlay('failed'); return; }
    if (p.jumped) { audio.jump(); s.view.jumped = true; }
    if (p.landedAt > 1.5) { s.landed = s.view.landed = p.landedAt; const k = Math.min(1, p.landedAt / 10); audio.land(k); this.world.weather.footstep(p.pos.x, p.pos.y, p.pos.z, 1 + k * 2); }
    const v = p.move.horizontalSpeed;
    if (p.grounded && v > 0.5 && Math.floor(p.gait) !== Math.floor(p.prevGait)) { const k = p.crouched ? 0.25 : Math.min(1, v / 5.8), surf = this.surface(); audio.footstep(surf, k); if (surf === 'earth' || surf === 'gravel') this.world.weather.footstep(p.pos.x, p.pos.y, p.pos.z, k); }
    if ((s.saveIn -= dt) < 0 && p.grounded) void this.save();
  }
  private surface(): Surface {
    const { x, z, y } = this.session!.sim.player.pos, { layout, terrain, def } = this.world.level; if (this.session!.sim.wet > 0.05) return 'water'; if ((def.under?.at(x, z) ?? 0) > 0.5) return def.under!.floor ?? 'concrete';
    for (const f of layout.footprints) { const dx = x - f.x, dz = z - f.z, c = Math.cos(f.yaw), n = Math.sin(f.yaw); if (Math.abs(dx * c - dz * n) < f.w / 2 && Math.abs(dx * n + dz * c) < f.d / 2) return f.kind === 'military' ? 'concrete' : 'wood'; }
    if (y > terrain.heightAt(x, z) + 0.35) return 'wood';
    if (def.ground && y > def.ground.snow[1]) return 'snow'; return terrain.roadDistance(x, z) < 3.4 ? 'gravel' : 'earth';
  }
  private menuCamera(dt: number) {
    const t = (this.menuTime += dt), T = this.world.level.terrain, { eye, eyeBase, look, lookBase } = this.world.level.def.dressing.menu, cam = this.sm.camera, a = Math.sin(t * 0.035);
    cam.position.set(eye[0] + a * 3, T.heightAt(...eyeBase) + eye[1] + Math.sin(t * 0.05) * 0.5, eye[2] + Math.cos(t * 0.03) * 2); cam.lookAt(look[0] + a * 3, T.heightAt(...lookBase) + look[1], look[2]);
    if (cam.fov !== 48) { cam.fov = 48; cam.updateProjectionMatrix(); }
  }
  private render(dt: number, alpha: number) {
    const g = useGame.getState(), set = useSettings.getState(), s = this.session, cam = this.sm.camera, frozen = !!s && FROZEN.includes(g.overlay), wdt = frozen && g.overlay !== 'intro' && g.overlay !== 'complete' ? 0 : dt;
    if (s) {
      const p = s.sim.player;
      if (g.overlay === null) { const [dx, dy] = this.input.takeLook(), k = 0.0021 * set.sensitivity; if (dx || dy) { s.free = s.sim.scene.current?.id ?? s.free; const fine = 1 / (1 + (s.view.zoom - 1) * s.view.aim); p.look(dx * k * fine, dy * k * fine * (set.invertY ? -1 : 1)); s.combat.look(dx * k * 900, dy * k * 900); } }
      if (this.scene(s) && g.overlay === null) this.lead(s, dt); s.voice?.update(wdt);
      const npc = s.talking?.kind === 'npc' ? s.talking : null, held = s.combat.hands.busy && !s.sim.combat.arsenal.active; s.view.framing = s.talking && g.overlay === 'dialogue' ? this.attend(s, s.talking, set.closeFraming, set.fov, dt) : null;
      s.combat.before(wdt, !!s.talking || held); const base = s.view.update(p, frozen ? 1 : alpha, dt, set.fov, set.cameraSway); this.focus.copy(base);
      // the player's body: a shadow on the ground, so it costs nothing when there are no shadows
      if ((s.body.root.visible = set.shadows)) {
        s.body.root.position.copy(base); s.body.root.rotation.y = p.bodyYaw; const turnRate = wdt > 0 ? clamp(wrapAngle(p.bodyYaw - s.lastYaw) / wdt, -6, 6) : 0; s.lastYaw = p.bodyYaw;
        s.body.update({ state: p.state, speed: p.move.horizontalSpeed, heading: wrapAngle(Math.atan2(-p.move.vx, -p.move.vz) - p.bodyYaw), turnRate, vy: p.move.vy, landed: s.landed }, wdt); if (wdt > 0) s.landed = 0;
      }
      s.stage?.update(wdt); s.npcs.update(wdt, s.sim.people, base, cam.position, npc?.id ?? (s.said && !s.said.radio ? s.said.who : null), QUALITY[set.quality].characterLod, (id) => s.sim.combat.squad.get(id), (id) => s.sim.story.mind(id)); s.combat.render(dt, wdt, set.cameraSway, QUALITY[set.quality].characterLod);
      if (npc) this.gaze.copy(s.focus.at).lerp(cam.position, 0.6).add(this.up); this.world.lighting.updateTorch(cam, p.torch, npc ? { from: this.gaze, to: s.focus.at } : null, dt);
      if ((this.publishIn -= dt) < 0) { this.publishIn = s.sim.combat.arsenal.weapon ? 0.05 : 0.1; this.publish(); }
    } else if (g.phase !== 'loading') { this.menuCamera(dt); const [x, z] = this.world.level.def.dressing.menu.focus; this.focus.set(x, this.world.level.terrain.heightAt(x, z), z); } else return;
    cam.updateMatrixWorld(); this.world.weather.soft.scale.value = this.world.weather.glow.scale.value = this.sm.pointScale; this.world.update(wdt, cam.position, this.focus); if (this.session) this.world.setDoors(this.session.sim.doors.list);
    const c = cam.position, from = this.world.level.def.dressing.sounds, d = (at?: Vec2) => (at ? Math.hypot(c.x - at[0], c.z - at[1]) : 1e4);
    audio.update(dt, this.world.weather.wind.x / 1.5, { generator: d(from.generator), relay: d(from.relay), fire: d(from.fire), stream: this.world.level.def.dressing.streamAt?.(c.x, c.z, (n) => !this.world.gone.has(n)), rain: this.world.weather.falling?.loud, open: this.world.weather.falling?.open }, true);
    if (!(g.phase === 'menu' && g.screen === 'characters')) { this.sm.adapt(dt, set.adaptive); this.sm.render(dt); } // the character preview covers the scene
  }
  /** Turns the player's eyes to what they are dealing with: the other person's face, or the thing in front of them. */
  private attend(s: Session, t: InteractTarget, close: boolean, fov: number, dt: number): Framing {
    const f = s.focus, p = s.sim.player, eye = this.gaze.set(p.pos.x, p.pos.y + p.eye, p.pos.z); let quick = 4.2;
    if (t.kind === 'npc') { const body = s.npcs.get(t.id); if (body) f.at.lerp(body.eyes(this.up), 1 - Math.exp(-6 * dt)); this.up.set(0, 0.45, 0); f.fov = close ? 34 : Math.min(fov, 60); f.lean = close ? 0.35 : 0; f.near = 0.85; }
    else if (s.sim.pkg.views[t.id]) { const views = s.sim.pkg.views[t.id], far = views[Math.min(useGame.getState().dialogue?.index ?? 0, views.length - 1)]; f.at.set(far[0], this.world.level.terrain.heightAt(far[0], far[2]) + far[1], far[2]); f.fov = s.combat.hands.raisedGlasses ? 13 : fov; f.lean = 0; f.near = 1; quick = 2.6; }
    else { f.fov = close ? Math.min(fov, 58) : fov; f.lean = close ? 0.28 : 0; f.near = 0.75; quick = 3; }
    const dx = f.at.x - eye.x, dy = f.at.y - (t.kind === 'npc' ? 0.2 : 0) - eye.y, dz = f.at.z - eye.z, flat = Math.hypot(dx, dz); if (flat < 0.25) return f;
    p.yaw = dampAngle(p.yaw, Math.atan2(-dx, -dz), quick, dt); p.pitch = damp(p.pitch, clamp(Math.atan2(dy, flat), -1.1, 0.8), quick, dt); return f;
  }
  private syncMission() { const m = this.session?.sim.mission; if (m) useGame.setState({ hint: m.current ? this.session!.sim.story.hint(m.current.id, m.current.hint) : '', marker: this.session!.sim.story.marker ?? null, objectiveIndex: m.index, objectiveCount: m.count, finished: m.finished, discovered: [...m.discovered], playSeconds: this.session!.sim.playSeconds }); }
  private publish() {
    const s = this.session; if (!s) return; const p = s.sim.player, i = s.sim.interaction.current, old = usePlayer.getState().prompt;
    usePlayer.setState({ health: p.health, stamina: p.move.stamina, x: p.pos.x, y: p.pos.y, z: p.pos.z, yaw: p.yaw, state: p.state, location: s.sim.location?.name ?? s.sim.level.def.name, prompt: i && (!s.sim.combat.contact || i.id.startsWith('revive_')) ? (old?.label === i.label && old.verb === i.verb ? old : { verb: i.verb, label: i.label }) : null, mouseFree: !this.input.locked, torch: p.torch, glasses: s.combat.hands.raisedGlasses, fps: Math.round(this.loop.fps) });
    for (const t of s.sim.story.takeNews()) useGame.getState().toast('info', 'Field notes', t);
    s.combat.publish(this.publishIn); const m = s.sim.mission; if ((m.current && s.sim.story.hint(m.current.id, m.current.hint) !== useGame.getState().hint) || (s.sim.story.marker ?? null) !== useGame.getState().marker || m.discovered.size !== useGame.getState().discovered.length || m.count?.[0] !== useGame.getState().objectiveCount?.[0]) this.syncMission();
  }
  get marker() { return useGame.getState().marker ?? undefined; }
  get internals() { return { scene: this.sm, world: this.world, input: this.input }; }
  dispose() { this.disposed = true; this.loop.stop(); this.unsub(); this.abort.abort(); this.endSession(); this.input.dispose(); this.sm.dispose(); }
}

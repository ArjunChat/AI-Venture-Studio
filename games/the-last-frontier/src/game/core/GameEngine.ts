import * as THREE from 'three';
import type { DialogueChoice, DialogueLine } from '../../data/dialogue/mission01';
import { VOICE } from '../../data/dialogue/voice';
import { MISSION_01 } from '../../data/missions/mission01';
import { useGame, type Overlay } from '../../store/gameStore';
import { useWardrobe } from '../../store/wardrobeStore';
import { usePlayer } from '../../store/playerStore';
import { useSettings, type Settings } from '../../store/settingsStore';
import { clamp, damp, dampAngle, wrapAngle } from '../../utils/math';
import { audio, type Surface } from '../audio/AudioManager';
import { sounds } from '../audio/SoundBank';
import { CameraController } from '../camera/CameraController';
import { CharacterController } from '../characters/CharacterController';
import { displayName, getCharacter, type CharacterId } from '../characters/CharacterData';
import { CombatPresenter } from '../combat/view/CombatPresenter';
import { ORDERS, type OrderId } from '../../data/combat/squad';
import type { WeaponId } from '../../data/combat/weapons';
import { useCombat } from '../../store/combatStore';
import type { InteractTarget } from '../interaction/InteractionManager';
import { ConversationStage } from '../narrative/ConversationStage';
import { NPCManager } from '../npcs/NPCManager';
import { NO_INTENT } from '../player/PlayerState';
import { saveManager, type SaveGame } from '../save/SaveManager';
import { getTerrain } from '../world/terrainData';
import { QUALITY } from '../world/quality';
import { WorldManager } from '../world/WorldManager';
import { GameLoop } from './GameLoop';
import { InputManager, type Action } from './InputManager';
import { SceneManager } from './SceneManager';
import { getLayout, Simulation } from './Simulation';

interface Session { sim: Simulation; combat: CombatPresenter; /** Seconds since the player went down. */ lost: number; wantCheckpoint: boolean; cameras: CameraController; body: CharacterController; npcs: NPCManager; talking: InteractTarget | null; stage: ConversationStage | null; lastYaw: number; landed: number; stride: number; saveIn: number }
const FROZEN: Overlay[] = ['pause', 'settings', 'map', 'intro', 'complete', 'loadout', 'failed'];

/** Presents the Simulation: rendering, input, audio and the bridge to the UI stores. */
export class GameEngine {
  private readonly sm: SceneManager; private readonly world: WorldManager; private readonly input: InputManager; private readonly loop: GameLoop;
  session: Session | null = null;
  private readonly focus = new THREE.Vector3(); private readonly gaze = new THREE.Vector3(); private publishIn = 0; private menuTime = 0; private disposed = false;
  private readonly unsub: () => void; private readonly abort = new AbortController();

  constructor(canvas: HTMLCanvasElement) {
    const s = useSettings.getState();
    this.sm = new SceneManager(canvas, s.quality, s.shadows);
    this.world = new WorldManager(getTerrain(), getLayout(), s.quality, s.shadows); this.sm.scene.add(this.world.group);
    this.input = new InputManager(canvas, (a) => this.action(a), () => { if (useGame.getState().phase === 'playing' && !useGame.getState().overlay) this.pause(); });
    this.loop = new GameLoop((dt) => this.step(dt), (dt, a) => this.render(dt, a), () => !!this.session && !FROZEN.includes(useGame.getState().overlay));
    this.applySettings(s); this.unsub = useSettings.subscribe((n) => this.applySettings(n));
    document.addEventListener('visibilitychange', () => { if (document.hidden) { if (this.session && !useGame.getState().overlay) this.pause(); audio.suspend(); } else audio.resume(); }, { signal: this.abort.signal });
    addEventListener('pagehide', () => void this.save(), { signal: this.abort.signal });
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); useGame.setState({ error: 'The graphics device was reset. Your progress is saved; reload the page to continue.' }); }, { signal: this.abort.signal });
  }
  private applySettings(s: Settings) { this.sm.setResolution(s.resolution); this.sm.renderer.shadowMap.enabled = s.shadows; this.world.lighting.sun.castShadow = s.shadows; this.input.crouchToggleMode = s.crouchToggle; if (!s.crouchToggle) this.input.crouchToggled = false; this.input.aimToggleMode = s.aimToggle; this.input.bind(s.bindings); const c = this.session?.sim.combat; if (c && c.difficulty !== s.difficulty) c.setDifficulty(s.difficulty); audio.setLevels(s); }

  /** Loads the valley and shows the menu. */
  async boot() {
    const report = (progress: number, loadingLabel: string) => useGame.setState({ progress, loadingLabel });
    report(0.05, 'Surveying terrain'); await new Promise((r) => setTimeout(r, 30));
    await this.world.load(this.sm.renderer, this.sm.scene, report);
    if (this.disposed) return;
    report(0.9, 'Compiling materials'); this.sm.resize(); this.menuCamera(0); await this.sm.renderer.compileAsync(this.sm.scene, this.sm.camera);
    const save = await saveManager.loadGame(); if (this.disposed) return;
    this.loop.start(); report(1, 'Ready'); useGame.setState({ phase: 'menu', screen: 'main', save, characterId: save?.characterId ?? useGame.getState().characterId });
  }

  async start(characterId: CharacterId, save?: SaveGame) {
    await useWardrobe.getState().hydrate(); const wardrobe = useWardrobe.getState().outfits, detail = QUALITY[useSettings.getState().quality].characterDetail;
    this.input.lock(); useGame.setState({ phase: 'loading', progress: 0.3, loadingLabel: `Deploying ${getCharacter(characterId).name}` }); this.endSession();
    try {
      const st = useGame.getState;
      const sim = await Simulation.create(characterId, {
        onObjectiveComplete: (o, next) => { audio.objective(); this.syncMission(); st().toast('objective', 'Objective complete', o.title); if (next) setTimeout(() => this.session && st().toast('info', 'New objective', next.title), 900); if (this.session) this.session.wantCheckpoint = true; },
        onMissionComplete: () => { audio.missionComplete(); this.syncMission(); void this.save(); setTimeout(() => { if (this.session?.sim === sim) this.overlay('complete'); }, 1500); },
        onOptional: (o, state) => { if (state === 'open') setTimeout(() => this.session?.sim === sim && st().toast('info', 'Optional', o.title), 2600); else { audio.objective(); st().toast('objective', 'Optional objective complete', o.title); if (this.session) this.session.wantCheckpoint = true; } },
        onDiscover: (l) => st().toast('discovery', 'Location discovered', l.name),
      }, save, wardrobe[characterId], useSettings.getState().difficulty);
      const c = getCharacter(characterId), npcs = new NPCManager();
      useGame.setState({ progress: 0.6, loadingLabel: 'Assembling the task force' });
      const [body] = await Promise.all([CharacterController.load(c.model, c.gender, sim.outfit, { detail, emotes: true }), npcs.spawn(sim.narrative, sim.surfaceAt, wardrobe, detail)]);
      if (this.disposed) { sim.dispose(); return; }
      body.ground = sim.surfaceAt; this.sm.scene.add(body.root, npcs.group);
      const cameras = new CameraController(this.sm.camera, sim.physics); cameras.set(save?.player.cameraMode ?? 'tps', true);
      const combat = await CombatPresenter.create({ sim, cameras, camera: this.sm.camera, scene: this.sm.scene, body, npcs, soft: this.world.weather.soft, glow: this.world.weather.glow, detail }, c.model); if (this.disposed) { combat.dispose(); sim.dispose(); return; }
      this.session = { sim, combat, lost: 0, wantCheckpoint: false, cameras, body, npcs, talking: null, stage: null, lastYaw: sim.player.bodyYaw, landed: 0, stride: 0, saveIn: 30 };
      cameras.update(sim.player, 1, 0.016, useSettings.getState().fov, 0); this.world.vegetation.update(this.sm.camera.position, 0, true);
      useGame.setState({ progress: 0.85, loadingLabel: 'Compiling materials' }); await this.sm.renderer.compileAsync(this.sm.scene, this.sm.camera);
      this.syncMission(); this.publish(); this.input.clear(); this.input.takeLook();
      useGame.setState({ phase: 'playing', characterId, dialogue: null, toasts: [] }); this.overlay(save ? null : 'intro');
      if (!save) { await this.save(); await saveManager.saveCheckpoint(sim.serialize(cameras.mode)); }
    } catch (e) { console.error(e); this.endSession(); this.input.unlock(); useGame.setState({ phase: 'menu', screen: 'main', error: 'The mission could not be loaded. Check your connection and try again.' }); }
  }
  private endSession() { const s = this.session; if (!s) return; this.session = null; this.input.menuOpen = false; s.combat.dispose(); s.npcs.dispose(); s.body.dispose(); s.sim.dispose(); }

  // --- UI-facing commands -------------------------------------------------
  overlay(o: Overlay) {
    useGame.setState({ overlay: o }); this.input.clear(); this.menu(false); this.input.enabled = !!this.session && o === null;
    if (o === null && this.session) { (document.activeElement as HTMLElement | null)?.blur?.(); this.input.lock(); } else this.input.unlock();
  }
  pause() { audio.ui('back'); this.overlay('pause'); void this.save(); }
  resume() { audio.ui('click'); this.overlay(null); }
  async quitToMenu() { await this.save(); this.overlay(null); this.endSession(); this.input.enabled = false; this.input.unlock(); useGame.setState({ phase: 'menu', screen: 'main', save: await saveManager.loadGame(), dialogue: null, toasts: [] }); }
  async save() {
    const s = this.session; if (!s || !s.sim.canSave) return false; // a fight or a defeat is never written down
    const g = s.sim.serialize(s.cameras.mode), ok = await saveManager.saveGame(g); useGame.setState({ save: g, savedAt: Date.now() }); s.saveIn = 30; return ok;
  }
  /** Keeps a restart point as soon as it is quiet. */
  private async checkpoint() { const s = this.session!; s.wantCheckpoint = false; await saveManager.saveCheckpoint(s.sim.serialize(s.cameras.mode)); await this.save(); }
  /** Back to the last checkpoint, or to the start of the mission. */
  async restart(from: 'checkpoint' | 'mission') {
    const s = this.session; if (!s) return; const id = s.sim.characterId, c = from === 'checkpoint' ? await saveManager.loadCheckpoint() : null; await this.start(id, c?.characterId === id ? c : undefined);
  }
  equip(id: WeaponId) { const s = this.session; if (!s) return; s.sim.combat.arsenal.equip(id); audio.interact(); if (!s.sim.combat.arsenal.active) this.input.selectWeapon('primary'); this.overlay(null); this.input.selectWeapon('primary'); s.wantCheckpoint = true; }
  private menu(open: boolean) { this.input.menuOpen = open; if (useCombat.getState().menu !== open) useCombat.setState({ menu: open }); }
  command(id: OrderId) {
    const s = this.session; this.menu(false); if (!s?.sim.combat.squad.active || s.sim.player.down) return; const cam = this.sm.camera, d = cam.getWorldDirection(this.gaze), from = this.ahead(s, d);
    if (s.sim.encounter.order(id, from, { x: d.x, y: d.y, z: d.z }) && id === 'move') { const h = s.sim.combat.pointAt(from, d).point; s.combat.mark(h.x, h.z); } this.publish();
  }
  /** The camera's line of sight, starting level with the player so nothing behind them gets in the way. */
  private ahead(s: Session, d: THREE.Vector3) { const c = this.sm.camera.position, p = s.sim.player.pos, k = s.cameras.eyeView ? 0 : Math.max(0, (p.x - c.x) * d.x + (p.y + 1.4 - c.y) * d.y + (p.z - c.z) * d.z) + 0.3; return { x: c.x + d.x * k, y: c.y + d.y * k, z: c.z + d.z * k }; }
  /** Moves the conversation on, optionally through a choice. */
  advanceDialogue(choice?: DialogueChoice) {
    const d = useGame.getState().dialogue, s = this.session; if (!d || !s) return;
    const line = d.lines[d.index]; if (line.choices && !choice) return;
    if (choice?.flag) s.sim.narrative.flags.add(choice.flag);
    const lines = choice ? [...d.lines.slice(0, d.index + 1), ...choice.reply, ...d.lines.slice(d.index + 1)] : d.lines;
    if (d.index + 1 < lines.length) { useGame.setState({ dialogue: { ...d, lines, index: d.index + 1 } }); this.perform(lines[d.index + 1]); return; }
    const t = s.talking; audio.stopVoice(); s.stage?.end(); s.stage = null; s.talking = null; useGame.setState({ dialogue: null }); this.overlay(null); if (t) s.sim.endInteraction(t); this.syncMission();
  }

  private action(a: Action): boolean {
    const g = useGame.getState(); if (g.phase !== 'playing' || !this.session) return false;
    const o = g.overlay;
    if (a === 'pause') { if (o === null && useCombat.getState().menu) this.menu(false); else if (o === null) this.pause(); else if (o === 'pause' || o === 'map' || o === 'intro' || o === 'loadout') this.resume(); else if (o === 'settings') this.overlay('pause'); return o !== 'dialogue' && o !== 'complete' && o !== 'failed'; }
    if (a === 'map' && (o === null || o === 'map')) { audio.ui('click'); this.publish(); this.overlay(o ? null : 'map'); return true; }
    if (o === 'dialogue' && (a === 'interact' || a === 'jump')) { this.advanceDialogue(); return true; }
    if (o === 'intro' && (a === 'interact' || a === 'jump')) { this.resume(); return true; }
    if (o !== null) return false;
    if (a === 'camera') { this.session.cameras.toggle(); audio.camera(); this.publish(); return true; }
    if (a === 'interact') { this.interact(); return true; }
    if (a === 'command') { if (this.session.sim.combat.squad.active) { this.menu(!useCombat.getState().menu); audio.ui('hover'); } return true; }
    if (a.startsWith('pick')) { const o = ORDERS[Number(a.slice(4)) - 1]; if (o) this.command(o.id); return true; }
    if (a === 'weapon') { const s = this.session.sim.combat.arsenal; this.input.selectWeapon(s.active === 'primary' ? 'secondary' : 'primary'); return true; }
    if (a === 'handle') { this.command('interact'); return true; }
    if (a === 'follow' || a === 'hold' || a === 'regroup' || a === 'move' || a === 'cover') { this.command(a); return true; }
    return false;
  }
  private interact() {
    const s = this.session!, now = s.sim.interaction.current; if (s.sim.player.down) return;
    if (now?.kind === 'action') { const r = s.sim.encounter.act(now.id); if (r === 'loadout') { audio.interact(); this.publish(); this.overlay('loadout'); return; } if (r === 'done') { if (now.id === 'junction_generator') sounds.play('power_down', now); else audio.interact(); this.publish(); return; } }
    const i = s.sim.beginInteraction(); if (!i) return;
    audio.interact(); s.talking = i.target; this.overlay('dialogue');
    s.stage = new ConversationStage(i.target.kind === 'npc' ? s.npcs.get(i.target.id) : null, i.target.label, s.body, displayName(getCharacter(s.sim.characterId)), { onAudio: (path) => void audio.voice(`${import.meta.env.BASE_URL}assets/voice/${path}`) }); this.perform(i.lines[0]);
    useGame.setState({ dialogue: { targetId: i.target.id, title: i.target.label, kind: i.target.kind === 'npc' ? 'npc' : 'object', lines: i.lines, index: 0 } });
  }

  private perform(line: DialogueLine) { audio.stopVoice(); if (!VOICE[line.text]?.audio) audio.dialogue(); this.session?.stage?.line(line); }

  // --- frame ---------------------------------------------------------------
  private step(dt: number) {
    const s = this.session!, p = s.sim.player, active = useGame.getState().overlay === null;
    const intent = active ? this.input.intent() : NO_INTENT;
    if (active && !s.cameras.eyeView && s.sim.combat.arsenal.weapon && (intent.aim || intent.fire)) { const d = this.sm.camera.getWorldDirection(this.gaze); intent.aimPoint = s.sim.combat.aimAt(this.ahead(s, d), d); }
    s.sim.fixedUpdate(intent, dt); s.combat.step(); if (s.sim.encounter.checkpoint) s.wantCheckpoint = true; if (s.wantCheckpoint && s.sim.canSave && p.grounded) void this.checkpoint();
    if (p.down && (s.lost += dt) > 2.4) { this.overlay('failed'); return; }
    if (p.jumped) audio.jump();
    if (p.landedAt > 1.5) { s.landed = p.landedAt; const k = Math.min(1, p.landedAt / 10); audio.land(k); this.world.weather.footstep(p.pos.x, p.pos.y, p.pos.z, 1 + k * 2); }
    const v = p.move.horizontalSpeed;
    if (p.grounded && v > 0.5) { s.stride += v * dt; const len = p.crouched ? 0.62 : v > 4.2 ? 1.22 : 0.82; if (s.stride > len) { s.stride = 0; const k = p.crouched ? 0.25 : Math.min(1, v / 5.8), surf = this.surface(); audio.footstep(surf, k); if (surf === 'earth' || surf === 'gravel') this.world.weather.footstep(p.pos.x, p.pos.y, p.pos.z, k); } }
    if ((s.saveIn -= dt) < 0 && p.grounded) void this.save();
  }
  private surface(): Surface {
    const { x, z, y } = this.session!.sim.player.pos;
    for (const f of getLayout().footprints) { const dx = x - f.x, dz = z - f.z, c = Math.cos(f.yaw), n = Math.sin(f.yaw); if (Math.abs(dx * c - dz * n) < f.w / 2 && Math.abs(dx * n + dz * c) < f.d / 2) return f.kind === 'military' ? 'concrete' : 'wood'; }
    if (y > getTerrain().heightAt(x, z) + 0.35) return 'wood';
    return getTerrain().roadDistance(x, z) < 3.4 ? 'gravel' : 'earth';
  }
  private menuCamera(dt: number) {
    const t = (this.menuTime += dt), T = getTerrain(), cam = this.sm.camera, a = Math.sin(t * 0.035);
    cam.position.set(4 + a * 3, T.heightAt(3, 126) + 4.2 + Math.sin(t * 0.05) * 0.5, 125 + Math.cos(t * 0.03) * 2); cam.lookAt(-9 + a * 3, T.heightAt(0, 60) + 15, 30);
    if (cam.fov !== 48) { cam.fov = 48; cam.updateProjectionMatrix(); }
  }
  private render(dt: number, alpha: number) {
    const g = useGame.getState(), set = useSettings.getState(), s = this.session, cam = this.sm.camera, frozen = !!s && FROZEN.includes(g.overlay), wdt = frozen && g.overlay !== 'intro' && g.overlay !== 'complete' ? 0 : dt;
    if (s) {
      const p = s.sim.player;
      if (g.overlay === null) { const [dx, dy] = this.input.takeLook(), k = 0.0021 * set.sensitivity; if (dx || dy) { const fine = 1 / (1 + (s.cameras.zoom - 1) * s.cameras.aim); p.look(dx * k * fine, dy * k * fine * (set.invertY ? -1 : 1)); s.combat.look(dx * k * 900, dy * k * 900); } }
      const npc = s.talking?.kind === 'npc' ? s.talking : null; s.cameras.closeUp = !!npc;
      if (npc) { p.yaw = dampAngle(p.yaw, Math.atan2(p.pos.x - npc.x, p.pos.z - npc.z), 5, dt); p.pitch = damp(p.pitch, -0.15, 5, dt); p.bodyYaw = dampAngle(p.bodyYaw, p.yaw, 6, dt); }
      s.combat.before(wdt, !!npc); const base = s.cameras.update(p, frozen ? 1 : alpha, dt, set.fov, set.cameraSway); this.focus.copy(base);
      s.body.root.position.copy(base); s.body.root.rotation.y = s.cameras.mode === 'fps' && p.move.horizontalSpeed < 0.4 && !p.down ? (p.bodyYaw = p.yaw) : p.bodyYaw; s.body.setHidden(s.cameras.hideBody);
      const v = p.move.horizontalSpeed, yaw = s.body.root.rotation.y, turnRate = wdt > 0 ? clamp(wrapAngle(yaw - s.lastYaw) / wdt, -6, 6) : 0; s.lastYaw = yaw;
      if (npc) s.body.lookAt(this.gaze.set(npc.x, npc.y + 1.6, npc.z)); else if (v < 3.5) s.body.lookAt(this.gaze.set(base.x - Math.sin(p.yaw) * 9, base.y + p.eye + Math.tan(p.pitch) * 9, base.z - Math.cos(p.yaw) * 9)); else s.body.lookAt(null);
      s.stage?.update(wdt); s.body.setDistance(cam.position.distanceTo(base)); s.body.update({ state: p.state, speed: v, heading: wrapAngle(Math.atan2(-p.move.vx, -p.move.vz) - yaw), turnRate, vy: p.move.vy, landed: s.landed }, wdt); if (wdt > 0) s.landed = 0;
      s.npcs.update(wdt, s.sim.people, base, p.eye, cam.position, npc?.id ?? null, QUALITY[set.quality].characterLod, (id) => s.sim.combat.squad.get(id)); s.combat.render(dt, wdt, g.overlay === 'dialogue', set.cameraSway, QUALITY[set.quality].characterLod);
      this.world.lighting.updatePortrait(npc ? this.gaze.set(npc.x + (cam.position.z - npc.z) * 0.6, npc.y + 2.15, npc.z - (cam.position.x - npc.x) * 0.6).lerp(cam.position, 0.55) : null, dt);
      if ((this.publishIn -= dt) < 0) { this.publishIn = s.sim.combat.arsenal.weapon ? 0.05 : 0.1; this.publish(); }
    } else if (g.phase !== 'loading') { this.menuCamera(dt); this.focus.set(0, getTerrain().heightAt(0, 86), 86); } else return;
    cam.updateMatrixWorld(); this.world.weather.soft.scale.value = this.world.weather.glow.scale.value = this.sm.pointScale; this.world.update(wdt, cam.position, this.focus);
    const c = cam.position, d = (x: number, z: number) => Math.hypot(c.x - x, c.z - z);
    audio.update(dt, this.world.weather.wind.x / 1.5, { generator: d(-28.9, 57.4), relay: d(113.4, -108.5), fire: d(6.6, 92.4) }, true);
    if (!(g.phase === 'menu' && g.screen === 'characters')) { this.sm.adapt(dt, set.adaptive); this.sm.render(dt); } // the character preview covers the scene
  }
  private syncMission() { const m = this.session?.sim.mission; if (m) useGame.setState({ objectiveIndex: m.index, objectiveCount: m.count, finished: m.finished, discovered: [...m.discovered], playSeconds: this.session!.sim.playSeconds }); }
  private publish() {
    const s = this.session; if (!s) return; const p = s.sim.player, i = s.sim.interaction.current, old = usePlayer.getState().prompt;
    usePlayer.setState({ health: p.health, stamina: p.move.stamina, x: p.pos.x, y: p.pos.y, z: p.pos.z, yaw: p.yaw, state: p.state, cameraMode: s.cameras.mode, location: s.sim.location?.name ?? 'Silent Valley', prompt: i && (!s.sim.combat.contact || i.id.startsWith('revive_')) ? (old?.label === i.label && old.verb === i.verb ? old : { verb: i.verb, label: i.label }) : null, mouseFree: !this.input.locked, fps: Math.round(this.loop.fps) });
    s.combat.publish(this.publishIn); const m = s.sim.mission; if (m.discovered.size !== useGame.getState().discovered.length || m.count?.[0] !== useGame.getState().objectiveCount?.[0]) this.syncMission();
  }
  get marker() { return MISSION_01.objectives[useGame.getState().objectiveIndex].marker; }
  get internals() { return { scene: this.sm, world: this.world, input: this.input }; }
  dispose() { this.disposed = true; this.loop.stop(); this.unsub(); this.abort.abort(); this.endSession(); this.input.dispose(); this.sm.dispose(); }
}

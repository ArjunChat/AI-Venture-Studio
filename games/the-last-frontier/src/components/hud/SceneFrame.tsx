import { useGame } from '../../store/gameStore';
import { usePlayer } from '../../store/playerStore';
import { useSettings } from '../../store/settingsStore';
import { keyName } from '../../data/controls';
import { Key } from '../ui/controls';

/** What a scene adds to the picture: it opens from black, and two quiet bars stay for as long as it leads the view. */
export function SceneFrame() {
  const scene = useGame((g) => g.scene), dark = useGame((g) => g.dark), overlay = useGame((g) => g.overlay), prompt = usePlayer((p) => p.prompt), key = useSettings((s) => s.bindings.interact); const black = dark > 0 && <div key={`d${dark}`} className="from-black pointer-events-none absolute inset-0 bg-black" />; if (!scene) return black || null; const bar = `absolute inset-x-0 h-[7vh] bg-black transition-transform duration-700 ease-out`, on = scene.guided && !overlay;
  return <div data-testid="scene" data-scene={scene.id} data-guided={scene.guided} className="pointer-events-none absolute inset-0 overflow-hidden">
    <div className={`${bar} top-0 ${on ? '' : '-translate-y-full'}`} /><div className={`${bar} bottom-0 ${on ? '' : 'translate-y-full'}`} />
    {black}{scene.fade && <div key={scene.id} className="from-black absolute inset-0 bg-black" />}
    {!overlay && !prompt && <div className={`text-lift absolute bottom-[1.6vh] left-1/2 flex -translate-x-1/2 items-center gap-2 text-bone/80 ${on ? '' : 'hidden'}`}><Key>{keyName(key)}</Key><span>Skip</span></div>}
  </div>;
}

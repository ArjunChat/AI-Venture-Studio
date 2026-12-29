import { DIFFICULTY } from '../../data/combat/difficulty';
import { useSettings } from '../../store/settingsStore';
import { Choice } from './controls';

export function DifficultyChoice() { const { difficulty, update } = useSettings(); return <><Choice label="Difficulty" value={difficulty} options={Object.values(DIFFICULTY).map((d) => ({ value: d.id, label: d.label }))} onChange={(v) => update({ difficulty: v })} /><p className="text-sm text-ash">{DIFFICULTY[difficulty].note}</p></>; }

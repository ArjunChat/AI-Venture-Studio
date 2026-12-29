import { useEffect } from 'react';
import { engine } from '../../app/engineRef';
import { useGame } from '../../store/gameStore';
import { useSettings } from '../../store/settingsStore';
import { Key } from '../ui/controls';

export function DialogueWindow() {
  const d = useGame((s) => s.dialogue), large = useSettings((s) => s.subtitlesLarge), line = d?.lines[d.index], choices = line?.choices;
  useEffect(() => { if (!choices) return; const f = (e: KeyboardEvent) => { const c = choices[Number(e.key) - 1]; if (c) engine().advanceDialogue(c); }; addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, [choices]);
  if (!d || !line) return null;
  return (
    <div role="dialog" aria-label={`${d.kind === 'npc' ? 'Conversation with' : 'Inspecting'} ${d.title}`} data-testid="dialogue" onClick={() => !choices && engine().advanceDialogue()} className="absolute inset-0 flex cursor-pointer items-end justify-center bg-gradient-to-t from-ink/95 via-ink/25 to-transparent px-6 pb-[7vh]">
      <div key={`${d.index}-${line.text}`} className="enter w-full max-w-3xl">
        <p className="font-display text-2xl font-semibold text-brass">{line.speaker === 'Observation' ? d.title : line.speaker}</p>
        <p className={`mt-1.5 leading-snug ${large ? 'text-[1.75rem]' : 'text-[1.35rem]'} ${line.speaker === 'Observation' ? 'text-bone/85' : ''}`}>{line.text}</p>
        {choices ? <div className="mt-4 space-y-1">{choices.map((c, i) => <button key={c.label} onClick={(e) => { e.stopPropagation(); engine().advanceDialogue(c); }} className="flex w-full items-center gap-4 border-l-2 border-bone/20 py-1.5 pl-3 text-left text-lg hover:border-brass hover:bg-bone/6"><Key>{i + 1}</Key>{c.label}</button>)}</div>
          : <p className="mt-4 flex items-center justify-end gap-2.5 text-sm text-ash"><Key>E</Key>{d.index + 1 < d.lines.length ? 'Continue' : 'Finish'}</p>}
      </div>
    </div>
  );
}

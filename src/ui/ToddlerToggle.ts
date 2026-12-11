// The big center-bottom button that flips the app into toddler mode.
// Also owns the small exit button + the mute toggle that are visible only
// while toddler mode is active.

import type { Scene120Cell } from '../scene/Scene120Cell';
import type { MainKeyboard } from '../controls/MainKeyboard';
import type { ToddlerInput } from '../controls/ToddlerInput';
import type { ToddlerAudio } from '../audio/ToddlerAudio';

export function mountToddlerToggle(
  scene: Scene120Cell,
  host: HTMLElement,
  mainKb: MainKeyboard,
  toddlerInput: ToddlerInput,
  audio: ToddlerAudio,
): void {
  const enterBtn = document.createElement('button');
  enterBtn.id = 'toddler-btn';
  enterBtn.type = 'button';
  enterBtn.innerHTML = '✨ Toddler Mode';
  host.appendChild(enterBtn);

  const exitBtn = document.createElement('button');
  exitBtn.id = 'toddler-exit';
  exitBtn.type = 'button';
  exitBtn.setAttribute('aria-label', 'Exit toddler mode');
  exitBtn.innerHTML = '×';
  host.appendChild(exitBtn);

  const muteBtn = document.createElement('button');
  muteBtn.id = 'toddler-mute';
  muteBtn.type = 'button';
  muteBtn.textContent = '🔊 Sound on';
  host.appendChild(muteBtn);

  const enter = async () => {
    await audio.ensure();
    document.body.classList.add('toddler');
    mainKb.setActive(false);
    toddlerInput.setActive(true);
    // Focus the canvas so keydown events have a target regardless of prior focus.
    scene.renderer.domElement.focus?.();
  };

  const exit = () => {
    document.body.classList.remove('toddler');
    toddlerInput.setActive(false);
    mainKb.setActive(true);
  };

  enterBtn.addEventListener('click', enter);
  exitBtn.addEventListener('click', exit);
  muteBtn.addEventListener('click', () => {
    const muted = !audio.isMuted();
    audio.setMuted(muted);
    muteBtn.textContent = muted ? '🔇 Sound off' : '🔊 Sound on';
  });

  // Adult escape hatch.
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && e.shiftKey && document.body.classList.contains('toddler')) {
      e.preventDefault();
      exit();
    }
  });
}

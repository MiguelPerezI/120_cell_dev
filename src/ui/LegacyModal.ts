// A glassy modal that introduces the legacy C++ program. Shows the build
// command and links to the archived directory.

export function mountLegacyModal(host: HTMLElement): { open: () => void; close: () => void } {
  const btn = document.createElement('button');
  btn.id = 'legacy-btn';
  btn.type = 'button';
  btn.textContent = 'Legacy · C++';
  host.appendChild(btn);

  const modal = document.createElement('div');
  modal.id = 'legacy-modal';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'legacy-modal-title');
  modal.innerHTML = `
    <div class="panel glass">
      <button class="close" type="button" aria-label="Close">×</button>
      <h2 id="legacy-modal-title">The Original C++ Program</h2>
      <p>
        This visualization began life as a single-file OpenGL / FreeGLUT
        program written in C++, which you'll find preserved at
        <code>120_cell_legacy/</code> in the repo.
      </p>
      <p>
        It keeps the 120-cell in native 4D coordinates, rotates in 4D, then
        projects down to 3D by perspective divide along the w-axis — exactly
        the math this modern three.js version reproduces, shader-lit.
      </p>
      <p>To build and run it:</p>
      <pre>sudo apt install build-essential freeglut3-dev libglu1-mesa-dev libgl1-mesa-dev
cd 120_cell_legacy
g++ MainOpenGL.cpp -o open -lGLU -lGL -lglut
./open</pre>
      <p style="margin-bottom:4px"><strong>Controls (same as this page's keys):</strong></p>
      <p>r/R orbit · f/F dolly · v/V 4D spin · m/M explode · b/B contract</p>
      <p style="margin-top:12px">See <code>120_cell_legacy/TECHNICAL.md</code> for the developer's guide.</p>
    </div>
  `;
  host.appendChild(modal);

  const closeBtn = modal.querySelector<HTMLButtonElement>('.close')!;
  const open = () => {
    modal.classList.add('open');
    closeBtn.focus();
  };
  const close = () => {
    modal.classList.remove('open');
  };

  btn.addEventListener('click', open);
  closeBtn.addEventListener('click', close);
  modal.addEventListener('click', (e) => {
    if (e.target === modal) close();
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !e.shiftKey) close();
  });

  return { open, close };
}

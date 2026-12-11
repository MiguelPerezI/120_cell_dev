// Weather modal — opens when armed cell 117 is clicked at Contract=0.34.
// Embeds the Moto WX weather route forecaster in a full-viewport iframe
// inside a glass-panel modal matching the project's cyberpunk aesthetic.

export function mountWeatherModal(host: HTMLElement): { open: () => void; close: () => void } {
  const modal = document.createElement('div');
  modal.id = 'weather-modal';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'weather-modal-title');

  modal.innerHTML = `
    <div class="panel glass">
      <span class="cyber-corner cyber-corner-tl">┌</span>
      <span class="cyber-corner cyber-corner-tr">┐</span>
      <span class="cyber-corner cyber-corner-bl">└</span>
      <span class="cyber-corner cyber-corner-br">┘</span>

      <div class="weather-modal-header">
        <h2 id="weather-modal-title" class="weather-modal-title">WEATHER-CELL-117 ▮ MOTO WX</h2>
        <button class="close" type="button" aria-label="Close">×</button>
      </div>

      <iframe
        class="weather-iframe"
        src="weather/index.html"
        title="Moto WX Route Weather"
        allow="geolocation"
        loading="lazy"
      ></iframe>
    </div>
  `;
  host.appendChild(modal);

  const closeBtn = modal.querySelector<HTMLButtonElement>('.close')!;
  const iframe = modal.querySelector<HTMLIFrameElement>('.weather-iframe')!;

  const open = () => {
    modal.classList.add('open');
    closeBtn.focus();
    // Reload the iframe to ensure fresh state each time.
    iframe.src = iframe.src;
  };

  const close = () => {
    modal.classList.remove('open');
  };

  closeBtn.addEventListener('click', close);
  modal.addEventListener('click', (e) => {
    if (e.target === modal) close();
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal.classList.contains('open')) {
      close();
    }
  });

  return { open, close };
}

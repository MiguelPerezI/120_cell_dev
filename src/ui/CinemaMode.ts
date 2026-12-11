// Cinema / screensaver mode. Hides every UI overlay (splash, controls,
// modals, toddler buttons) and requests browser fullscreen. ESC exits.
//
// ESC priority: this module's listener runs in capture phase, so when
// cinema is on it consumes the keydown before LegacyModal /
// NotebookModal / ToddlerToggle see it. When cinema is off it does
// nothing.

const CLASS = 'cinema';

export class CinemaMode {
  constructor() {
    document.addEventListener('fullscreenchange', () => {
      // If the browser left fullscreen on its own (F11, navigation),
      // drop the cinema class so the UI comes back.
      if (!document.fullscreenElement && this.isOn()) {
        document.body.classList.remove(CLASS);
      }
    });

    window.addEventListener(
      'keydown',
      (e) => {
        if (e.key !== 'Escape' || e.shiftKey) return;
        if (!this.isOn()) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        e.stopPropagation();
        void this.exit();
      },
      { capture: true },
    );
  }

  isOn(): boolean {
    return document.body.classList.contains(CLASS);
  }

  async enter(): Promise<void> {
    if (this.isOn()) return;
    document.body.classList.add(CLASS);
    if (!document.fullscreenElement) {
      try {
        await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      } catch {
        // Some browsers refuse without a user gesture or in iframes.
        // We still hide the UI via the body class.
      }
    }
  }

  async exit(): Promise<void> {
    document.body.classList.remove(CLASS);
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {
        // Ignored
      }
    }
  }
}

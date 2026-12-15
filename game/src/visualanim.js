// 1982 VR: pause only the visual pose work of an idle character that this XR frame cannot draw.
// Logical movement, mixer events and every consequential animation stay on Figure.update().
export class VisualAnimationGuard {
  constructor({ enabled = true } = {}) {
    this.enabled = enabled;
    this.stats = { paused: 0, refreshes: 0, skippedMs: 0, conservedMs: 0 };
  }

  canPause(figure, { epoch, xr, talkingId } = {}) {
    if (!this.enabled || !xr || epoch !== '1982-12') return false;
    if (!figure?.mixer || !figure.group?.visible) return false;
    if (figure.once || figure.walk || figure.hold || figure.anim) return false;
    if (talkingId && talkingId === figure.def?.character?.id) return false;
    if (figure.baseName && figure.baseName !== 'idle') return false;
    return figure.group.userData.xrLayer === 7 || figure.group.userData.xrOcc === true;
  }

  update(figure, dt, context = {}) {
    const safe = this.canPause(figure, context);
    if (safe) {
      if (!figure.userData?.visualAnimationPaused) {
        figure.userData ||= {};
        figure.userData.visualAnimationPaused = true;
        figure.userData.visualAnimationReason = figure.group.userData.xrOcc ? 'occluded' : 'xr-cull';
      }
      return false;
    }

    if (figure.userData?.visualAnimationPaused) {
      figure.userData.visualAnimationPaused = false;
      delete figure.userData.visualAnimationReason;
      // The normal Figure.update path below advances the mixer exactly once on this frame.
    }
    return true;
  }

  reconcile(figures, context = {}) {
    let paused = 0;
    for (const figure of figures) {
      const safe = this.canPause(figure, context);
      if (safe) {
        figure.userData ||= {};
        if (!figure.userData.visualAnimationPaused) figure.userData.visualAnimationPaused = true;
        paused++;
      } else if (figure.userData?.visualAnimationPaused) {
        figure.userData.visualAnimationPaused = false;
        delete figure.userData.visualAnimationReason;
        this.stats.refreshes++;
        if (figure.mixer) figure.mixer.update(Math.min(context.dt || 1 / 60, 1 / 30));
        if (figure.headBone) figure.lookAtPlayer?.(Math.min(context.dt || 1 / 60, 1 / 30));
        if (figure.isMannequin) figure.relaxArms?.(Math.min(context.dt || 1 / 60, 1 / 30));
      }
    }
    this.stats.paused = paused;
  }

  diagnostic() {
    return { enabled: this.enabled, ...this.stats };
  }
}

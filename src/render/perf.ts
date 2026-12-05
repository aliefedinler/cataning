/**
 * Decides when the game is running too slowly to stay at its quality level.
 * Pure (fed frame times), so it is tested without a GPU.
 *
 * Frame times are collected in windows of a few seconds. A window is slow when
 * its median frame rate is under `minFps`. Two slow windows in a row (after a
 * warm-up, while shaders compile and textures upload) mean "too slow". Long
 * gaps (a hidden tab, a debugger pause) are ignored, not counted as slow.
 */
export class FrameWatch {
  private times: number[] = [];
  private elapsed = 0;
  private slowWindows = 0;
  private warm = 0;

  constructor(
    private readonly minFps = 30,
    private readonly windowSeconds = 3,
    private readonly warmup = 5,
  ) {}

  /** Feed one frame's duration in seconds. Returns true when it is time to lower quality. */
  frame(dt: number): boolean {
    if (dt <= 0 || dt > 0.25) return false; // paused or hidden: not a real frame
    if (this.warm < this.warmup) {
      this.warm += dt;
      return false;
    }
    this.times.push(dt);
    this.elapsed += dt;
    if (this.elapsed < this.windowSeconds) return false;
    const sorted = [...this.times].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)]!;
    this.times = [];
    this.elapsed = 0;
    this.slowWindows = 1 / median < this.minFps ? this.slowWindows + 1 : 0;
    if (this.slowWindows >= 2) {
      this.slowWindows = 0;
      this.warm = 0; // give the new level its own warm-up
      return true;
    }
    return false;
  }
}

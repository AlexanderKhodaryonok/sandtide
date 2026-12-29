import type * as THREE from "three";

interface TimerQueryExtension {
  readonly TIME_ELAPSED_EXT: number;
  readonly GPU_DISJOINT_EXT: number;
}

const MAX_PENDING_QUERIES = 3;

/**
 * Optional GPU frame timer backed by EXT_disjoint_timer_query_webgl2.
 * Wraps renderer.render() into a TIME_ELAPSED query and keeps the latest completed sample.
 * Falls back silently to null when the extension is missing or reports a disruption.
 */
export class GpuFrameTimer {
  private readonly gl: WebGL2RenderingContext | null;
  private readonly ext: TimerQueryExtension | null;
  private readonly pending: WebGLQuery[] = [];
  private activeQuery: WebGLQuery | null = null;
  private latestMs: number | null = null;
  private failed = false;

  constructor(renderer: THREE.WebGLRenderer) {
    const context = renderer.getContext();
    if (
      typeof WebGL2RenderingContext === "undefined" ||
      !(context instanceof WebGL2RenderingContext)
    ) {
      this.gl = null;
      this.ext = null;
      return;
    }
    const gl = context as WebGL2RenderingContext;
    let ext: TimerQueryExtension | null = null;
    try {
      ext = gl.getExtension(
        "EXT_disjoint_timer_query_webgl2"
      ) as TimerQueryExtension | null;
    } catch {
      ext = null;
    }
    if (ext === null || typeof gl.beginQuery !== "function") {
      this.gl = null;
      this.ext = null;
      return;
    }
    this.gl = gl;
    this.ext = ext;
  }

  private get available(): boolean {
    return this.gl !== null && this.ext !== null && !this.failed;
  }

  /** Starts a timestamp query for this frame when the extension is usable. */
  public begin(): void {
    if (!this.available || this.activeQuery !== null) return;
    if (this.pending.length >= MAX_PENDING_QUERIES) return;
    const gl = this.gl!;
    try {
      const query = gl.createQuery();
      if (query === null) {
        this.failed = true;
        return;
      }
      gl.beginQuery(this.ext!.TIME_ELAPSED_EXT, query);
      this.activeQuery = query;
    } catch {
      this.failed = true;
      this.clearPending();
    }
  }

  /** Finishes the frame query, drains completed results and returns the latest GPU time in ms. */
  public end(): number | null {
    if (!this.available) return null;
    const gl = this.gl!;
    const ext = this.ext!;
    try {
      if (this.activeQuery !== null) {
        gl.endQuery(ext.TIME_ELAPSED_EXT);
        this.pending.push(this.activeQuery);
        this.activeQuery = null;
      }
      if (gl.getParameter(ext.GPU_DISJOINT_EXT) === true) {
        this.clearPending();
        this.latestMs = null;
        return null;
      }
      while (this.pending.length > 0) {
        const query = this.pending[0];
        const ready = gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE) as boolean;
        if (!ready) break;
        const nanoseconds = gl.getQueryParameter(query, gl.QUERY_RESULT) as number;
        gl.deleteQuery(query);
        this.pending.shift();
        if (Number.isFinite(nanoseconds) && nanoseconds > 0) {
          this.latestMs = nanoseconds / 1e6;
        }
      }
      return this.latestMs;
    } catch {
      this.failed = true;
      this.clearPending();
      this.latestMs = null;
      return null;
    }
  }

  public dispose(): void {
    this.clearPending();
    this.latestMs = null;
    this.failed = true;
  }

  private clearPending(): void {
    const gl = this.gl;
    if (gl === null) return;
    if (this.activeQuery !== null) {
      try {
        gl.endQuery(this.ext!.TIME_ELAPSED_EXT);
      } catch {
        // The query may not be active after a lost context.
      }
      try {
        gl.deleteQuery(this.activeQuery);
      } catch {
        // Ignore deletion errors on a lost context.
      }
      this.activeQuery = null;
    }
    for (let i = 0; i < this.pending.length; i++) {
      try {
        gl.deleteQuery(this.pending[i]);
      } catch {
        // Ignore deletion errors on a lost context.
      }
    }
    this.pending.length = 0;
  }
}

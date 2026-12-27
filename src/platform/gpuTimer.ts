/** Non-blocking GPU frame timer. Reports null where the browser hides timer queries. */
export class GpuTimer {
  private ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
  private pending: WebGLQuery | null = null;
  private measuring = false;
  lastMs: number | null = null;

  constructor(private gl: WebGL2RenderingContext) {
    this.ext = gl.getExtension("EXT_disjoint_timer_query_webgl2");
  }

  begin(): void {
    if (!this.ext) return;
    if (this.pending) {
      if (!this.gl.getQueryParameter(this.pending, this.gl.QUERY_RESULT_AVAILABLE)) return;
      if (!this.gl.getParameter(this.ext.GPU_DISJOINT_EXT)) {
        const ms = this.gl.getQueryParameter(this.pending, this.gl.QUERY_RESULT) / 1e6;
        this.lastMs = this.lastMs === null ? ms : this.lastMs * 0.8 + ms * 0.2;
      }
      this.gl.deleteQuery(this.pending);
      this.pending = null;
    }
    this.pending = this.gl.createQuery();
    if (!this.pending) return;
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, this.pending);
    this.measuring = true;
  }

  end(): void {
    if (!this.measuring || !this.ext) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.measuring = false;
  }
}

// The Worker secrets. The config does not name them, so the generated types do not have them.
// A secret that is not set is absent.

declare namespace Cloudflare {
  interface Env {
    /** The upload token of the YALDAQ host and the YALDAWN host. */
    UPLOAD_TOKEN?: string;
    /** The upload token of the Yaldidi host. It writes only under yaldidi/. */
    UPLOAD_TOKEN_YALDIDI?: string;
    /** The upload token of the YaldAir host. It writes only under yaldair/. */
    UPLOAD_TOKEN_YALDAIR?: string;
  }
}

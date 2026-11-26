/**
 * Application configuration.
 *
 * Wire the Pega section to your environment before connecting to a real
 * Pega attachment endpoint. When `pega.baseUrl` is empty the attachment
 * service runs in simulation mode (useful for demos and offline testing).
 */

export const APP_CONFIG = {
  pega: {
    /** Base URL of your Pega platform, e.g. https://pega.example.com */
    baseUrl: '',
    /** REST attachment endpoint, e.g. /prweb/PRRestService/.../attachments */
    attachmentEndpoint: '/attachments',
    /** Case / work object id the attachment belongs to */
    caseId: '',
    /** Bearer token (or basic auth username) for Pega */
    authToken: '',
    /** Request timeout in milliseconds */
    timeoutMs: 30000,
  },
  editor: {
    maxUndoSteps: 25,
    defaultBlurSigma: 16,
    minBlurSize: 24,
    arrowColor: '#FF3B30',
    arrowWidth: 5,
    burnInFormat: 'png' as const,
  },
} as const;
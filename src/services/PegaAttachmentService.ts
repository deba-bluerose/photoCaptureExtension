/**
 * Pega attachment service.
 *
 * Posts the edited photograph as multipart/form-data to a Pega attachment
 * endpoint. When no `baseUrl` is configured the service runs in simulation
 * mode so the flow can be demonstrated end-to-end without a live Pega
 * server. Replace `simulateMode` with the real fetch call below to connect
 * to Pega (typically PRRestService or a custom case-attachment service).
 */

import { AttachmentRecord } from '../types';
import { APP_CONFIG } from '../config';

export interface PegaConfig {
  baseUrl: string;
  attachmentEndpoint: string;
  caseId: string;
  authToken: string;
  timeoutMs: number;
}

export interface PegaAttachmentResult {
  success: boolean;
  attachmentId?: string;
  pyAttachID?: string;
  status?: number;
  error?: string;
  /** Echo of the request payload — populated in simulation mode for debugging. */
  requestPayload?: Record<string, unknown>;
}

const DEFAULT_CONFIG: PegaConfig = {
  baseUrl: APP_CONFIG.pega.baseUrl,
  attachmentEndpoint: APP_CONFIG.pega.attachmentEndpoint,
  caseId: APP_CONFIG.pega.caseId,
  authToken: APP_CONFIG.pega.authToken,
  timeoutMs: APP_CONFIG.pega.timeoutMs,
};

export class PegaAttachmentService {
  private config: PegaConfig;

  constructor(partial: Partial<PegaConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...partial };
  }

  /** Reconfigure at runtime (e.g. from the settings screen). */
  configure(partial: Partial<PegaConfig>): void {
    this.config = { ...this.config, ...partial };
  }

  getConfig(): PegaConfig {
    return { ...this.config };
  }

  /**
   * Attach a photograph to a Pega case.
   * Returns { success, attachmentId, error }.
   */
  async attachFile(file: {
    uri: string;
    name: string;
    contentType: string;
    caseId?: string;
  }): Promise<PegaAttachmentResult> {
    const cfg = this.config;

    // --- Simulation mode: no Pega base URL configured ---------------------
    if (!cfg.baseUrl) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      const attachmentId = `sim_${Date.now()}`;
      return {
        success: true,
        attachmentId,
        pyAttachID: attachmentId,
        status: 200,
        requestPayload: {
          file: { name: file.name, contentType: file.contentType, uri: file.uri },
          caseId: file.caseId || cfg.caseId,
          note:
            'Pega baseUrl is not configured — attachment simulated. Configure src/config.ts or the settings screen to attach to a real Pega instance.',
        },
      };
    }

    // --- Real Pega attachment call ---------------------------------------
    const formData = new FormData();
    formData.append('file', {
      uri: file.uri,
      name: file.name,
      type: file.contentType,
    } as unknown as Blob);
    formData.append('caseId', file.caseId || cfg.caseId);
    formData.append('fileName', file.name);
    formData.append('contentType', file.contentType);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), cfg.timeoutMs);

    try {
      const response = await fetch(`${cfg.baseUrl}${cfg.attachmentEndpoint}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.authToken}`,
          // Let the browser / React Native set Content-Type: multipart/form-data
          // with the boundary when `body` is a FormData instance.
        } as Record<string, string>,
        body: formData,
        signal: controller.signal,
      } as RequestInit);

      const body = (await response.text().catch(() => '')) as string;
      let attachmentId: string | undefined;
      try {
        const json = JSON.parse(body || '{}');
        attachmentId =
          json?.attachmentID ??
          json?.pyAttachID ??
          json?.ID ??
          json?.id ??
          json?.attachmentId;
      } catch {
        // ignore parse errors — response may not be JSON
      }

      if (!response.ok) {
        return {
          success: false,
          error: body || `HTTP ${response.status}`,
          status: response.status,
          attachmentId,
        };
      }

      return {
        success: true,
        attachmentId,
        pyAttachID: attachmentId,
        status: response.status,
      };
    } catch (error: unknown) {
      if ((error as { name?: string }).name === 'AbortError') {
        return { success: false, error: 'Request timed out', status: 408 };
      }
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
        status: undefined,
      };
    } finally {
      clearTimeout(timeoutId);
    }
  }
}

export const pegaAttachment = new PegaAttachmentService();
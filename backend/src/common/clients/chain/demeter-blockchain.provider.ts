import { CHAIN } from '../../constants';
import {
  BlockchainProvider,
  TxRejectedError,
  TxStatus,
} from './blockchain-provider.interface';

const API_KEY_HEADER = 'dmtr-api-key';
const SUBMIT_API_PATH = '/api/submit/tx';
const CBOR_CONTENT_TYPE = 'application/cbor';
const HTTP_NOT_FOUND = 404;
const HTTP_BAD_REQUEST = 400;

export interface DemeterSettings {
  network: string;
  apiKey?: string;
  apiUrl?: string;
  submitApiUrl?: string;
  submitApiKey?: string;
}

export interface DemeterEndpoints {
  baseUrl: string;
  headers: Record<string, string>;
  submitUrl: string;
  submitHeaders: Record<string, string>;
}

class ProviderHttpError extends Error {
  constructor(
    readonly status: number,
    readonly body: string,
  ) {
    super(`Chain provider responded ${status}`);
  }
}

const trimSlashes = (url: string) => url.replace(/\/+$/, '');

export function demeterEndpoints(settings: DemeterSettings): DemeterEndpoints {
  const baseUrl = settings.apiUrl
    ? trimSlashes(settings.apiUrl)
    : `https://${settings.apiKey}.cardano-${settings.network}.blockfrost-m1.demeter.run/api/v0`;
  const headers: Record<string, string> =
    settings.apiUrl && settings.apiKey
      ? { [API_KEY_HEADER]: settings.apiKey }
      : {};

  if (!settings.submitApiUrl) {
    return {
      baseUrl,
      headers,
      submitUrl: `${baseUrl}/tx/submit`,
      submitHeaders: headers,
    };
  }
  const submitBase = trimSlashes(settings.submitApiUrl);
  return {
    baseUrl,
    headers,
    submitUrl: submitBase.endsWith(SUBMIT_API_PATH)
      ? submitBase
      : `${submitBase}${SUBMIT_API_PATH}`,
    submitHeaders: settings.submitApiKey
      ? { [API_KEY_HEADER]: settings.submitApiKey }
      : {},
  };
}

/** Demeter's Blockfrost-compatible API, with an optional dedicated Submit API port. */
export class DemeterBlockchainProvider implements BlockchainProvider {
  private tip: { height: number; fetchedAt: number } | null = null;

  constructor(
    private readonly endpoints: DemeterEndpoints,
    private readonly http: typeof fetch = fetch,
    private readonly now: () => number = Date.now,
  ) {}

  static fromSettings(settings: DemeterSettings): DemeterBlockchainProvider {
    return new DemeterBlockchainProvider(demeterEndpoints(settings));
  }

  async submitTx(txCbor: string): Promise<{ txHash: string }> {
    const response = await this.http(this.endpoints.submitUrl, {
      method: 'POST',
      headers: {
        ...this.endpoints.submitHeaders,
        'content-type': CBOR_CONTENT_TYPE,
      },
      body: Buffer.from(txCbor, 'hex'),
      signal: AbortSignal.timeout(CHAIN.PROVIDER_HTTP_TIMEOUT_MS),
    });
    const body = await response.text();
    // A 400 is the ledger refusing the transaction; anything else non-2xx (429, 425
    // mempool full, 5xx) is the provider being unavailable, which is worth retrying.
    if (response.status === HTTP_BAD_REQUEST) throw new TxRejectedError(body);
    if (!response.ok) throw new ProviderHttpError(response.status, body);
    return { txHash: (JSON.parse(body) as string).trim() };
  }

  async getTxStatus(txHash: string): Promise<TxStatus> {
    const tx = await this.getJson<{ block_height: number | null }>(
      `/txs/${txHash}`,
    );
    if (!tx || tx.block_height === null)
      return { found: false, confirmations: 0 };
    const tipHeight = await this.tipHeight();
    return {
      found: true,
      confirmations: Math.max(1, tipHeight - tx.block_height + 1),
    };
  }

  async getInlineDatums(txHash: string): Promise<string[] | null> {
    const utxos = await this.getJson<{
      outputs: { inline_datum: string | null }[];
    }>(`/txs/${txHash}/utxos`);
    if (!utxos) return null;
    return utxos.outputs
      .map((o) => o.inline_datum)
      .filter((d): d is string => typeof d === 'string');
  }

  async isAvailable(): Promise<boolean> {
    try {
      const health = await this.getJson<{ is_healthy: boolean }>('/health');
      return health?.is_healthy === true;
    } catch {
      return false;
    }
  }

  private async tipHeight(): Promise<number> {
    const now = this.now();
    if (this.tip && now - this.tip.fetchedAt < CHAIN.PROVIDER_TIP_CACHE_MS) {
      return this.tip.height;
    }
    const latest = await this.getJson<{ height: number }>('/blocks/latest');
    if (!latest) throw new ProviderHttpError(HTTP_NOT_FOUND, 'no latest block');
    this.tip = { height: latest.height, fetchedAt: now };
    return latest.height;
  }

  private async getJson<T>(path: string): Promise<T | null> {
    const response = await this.http(`${this.endpoints.baseUrl}${path}`, {
      headers: this.endpoints.headers,
      signal: AbortSignal.timeout(CHAIN.PROVIDER_HTTP_TIMEOUT_MS),
    });
    if (response.status === HTTP_NOT_FOUND) return null;
    if (!response.ok) {
      throw new ProviderHttpError(response.status, await response.text());
    }
    return (await response.json()) as T;
  }
}

import { TxRejectedError } from './blockchain-provider.interface';
import {
  DemeterBlockchainProvider,
  demeterEndpoints,
} from './demeter-blockchain.provider';

const TX_HASH = 'ab'.repeat(32);

function jsonResponse(status: number, body: unknown): Response {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function providerWith(
  routes: Record<string, () => Response>,
  now: () => number = () => 0,
) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const http = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    const path = url.replace('https://chain.test/api/v0', '');
    const route = routes[path] ?? routes[url];
    if (!route) throw new Error(`unexpected ${url}`);
    return route();
  }) as typeof fetch;
  const endpoints = demeterEndpoints({
    network: 'preprod',
    apiUrl: 'https://chain.test/api/v0',
  });
  return {
    provider: new DemeterBlockchainProvider(endpoints, http, now),
    calls,
  };
}

describe('demeterEndpoints', () => {
  it('builds the URL from the key and network when no URL is set', () => {
    const e = demeterEndpoints({ network: 'preprod', apiKey: 'k1' });
    expect(e.baseUrl).toBe(
      'https://k1.cardano-preprod.blockfrost-m1.demeter.run/api/v0',
    );
    expect(e.headers).toEqual({});
    expect(e.submitUrl).toBe(`${e.baseUrl}/tx/submit`);
  });

  it('sends the key as a header when a full URL is also set', () => {
    const e = demeterEndpoints({
      network: 'preprod',
      apiKey: 'k1',
      apiUrl: 'https://x.test/api/v0/',
    });
    expect(e.baseUrl).toBe('https://x.test/api/v0');
    expect(e.headers).toEqual({ 'dmtr-api-key': 'k1' });
  });

  it('routes submissions to the Submit API when configured', () => {
    const e = demeterEndpoints({
      network: 'preprod',
      apiKey: 'k1',
      submitApiUrl: 'https://submit.test',
      submitApiKey: 'k2',
    });
    expect(e.submitUrl).toBe('https://submit.test/api/submit/tx');
    expect(e.submitHeaders).toEqual({ 'dmtr-api-key': 'k2' });
    expect(
      demeterEndpoints({
        network: 'preprod',
        submitApiUrl: 'https://s.test/api/submit/tx',
      }).submitUrl,
    ).toBe('https://s.test/api/submit/tx');
  });
});

describe('DemeterBlockchainProvider', () => {
  it('submits raw CBOR bytes and returns the hash', async () => {
    const { provider, calls } = providerWith({
      '/tx/submit': () => jsonResponse(200, `"${TX_HASH}"`),
    });
    await expect(provider.submitTx('84a0')).resolves.toEqual({
      txHash: TX_HASH,
    });
    const init = calls[0].init!;
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['content-type']).toBe(
      'application/cbor',
    );
    expect(Buffer.from(init.body as Uint8Array).toString('hex')).toBe('84a0');
  });

  it('treats a 400 as a ledger rejection', async () => {
    const { provider } = providerWith({
      '/tx/submit': () => jsonResponse(400, { message: 'BadInputsUTxO' }),
    });
    await expect(provider.submitTx('84a0')).rejects.toBeInstanceOf(
      TxRejectedError,
    );
  });

  it('treats 429 and 5xx as retryable, not as a rejection', async () => {
    for (const status of [425, 429, 500, 503]) {
      const { provider } = providerWith({
        '/tx/submit': () => jsonResponse(status, 'busy'),
      });
      const error = await provider.submitTx('84a0').catch((e: unknown) => e);
      expect(error).toBeInstanceOf(Error);
      expect(error).not.toBeInstanceOf(TxRejectedError);
    }
  });

  it('reports an unknown tx as not found', async () => {
    const { provider } = providerWith({
      [`/txs/${TX_HASH}`]: () => jsonResponse(404, {}),
    });
    await expect(provider.getTxStatus(TX_HASH)).resolves.toEqual({
      found: false,
      confirmations: 0,
    });
  });

  it('reads the inline datums of a transaction, and null for an unknown one', async () => {
    const { provider } = providerWith({
      [`/txs/${TX_HASH}/utxos`]: () =>
        jsonResponse(200, {
          outputs: [{ inline_datum: null }, { inline_datum: 'd8799fff' }],
        }),
      [`/txs/${'cd'.repeat(32)}/utxos`]: () => jsonResponse(404, {}),
    });
    await expect(provider.getInlineDatums(TX_HASH)).resolves.toEqual([
      'd8799fff',
    ]);
    await expect(provider.getInlineDatums('cd'.repeat(32))).resolves.toBeNull();
  });

  it('counts confirmations from the tip and caches the tip briefly', async () => {
    let now = 0;
    let tipCalls = 0;
    const { provider } = providerWith(
      {
        [`/txs/${TX_HASH}`]: () => jsonResponse(200, { block_height: 100 }),
        '/blocks/latest': () => {
          tipCalls += 1;
          return jsonResponse(200, { height: 104 });
        },
      },
      () => now,
    );
    await expect(provider.getTxStatus(TX_HASH)).resolves.toEqual({
      found: true,
      confirmations: 5,
    });
    await provider.getTxStatus(TX_HASH);
    expect(tipCalls).toBe(1);
    now = 60_000;
    await provider.getTxStatus(TX_HASH);
    expect(tipCalls).toBe(2);
  });

  it('never reports fewer than one confirmation for an included tx', async () => {
    const { provider } = providerWith({
      [`/txs/${TX_HASH}`]: () => jsonResponse(200, { block_height: 105 }),
      '/blocks/latest': () => jsonResponse(200, { height: 104 }),
    });
    await expect(provider.getTxStatus(TX_HASH)).resolves.toEqual({
      found: true,
      confirmations: 1,
    });
  });

  it('is available only when the provider reports healthy', async () => {
    expect(
      await providerWith({
        '/health': () => jsonResponse(200, { is_healthy: true }),
      }).provider.isAvailable(),
    ).toBe(true);
    expect(
      await providerWith({
        '/health': () => jsonResponse(200, { is_healthy: false }),
      }).provider.isAvailable(),
    ).toBe(false);
    expect(
      await providerWith({
        '/health': () => jsonResponse(503, 'down'),
      }).provider.isAvailable(),
    ).toBe(false);
    expect(await providerWith({}).provider.isAvailable()).toBe(false);
  });
});

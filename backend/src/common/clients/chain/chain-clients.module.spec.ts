import { validateEnv } from '../../../config/env';
import { CardanoChainAnchor } from './cardano-chain.anchor';
import { createChainAnchor } from './chain-clients.module';
import { FakeChainAnchor } from './fake-chain.anchor';

const base = {
  DATABASE_URL: 'postgres://localhost/test',
  JWT_SECRET: 'a-secret-of-sixteen-chars',
};

const configOf = (raw: Record<string, string>) => {
  const env = validateEnv({ ...base, ...raw });
  return { get: <K extends keyof typeof env>(key: K) => env[key] };
};

describe('createChainAnchor', () => {
  it('builds the fake anchor by default', () => {
    expect(createChainAnchor(configOf({}) as never)).toBeInstanceOf(
      FakeChainAnchor,
    );
  });

  it('builds the Cardano anchor for a public network without loading the chain yet', () => {
    const anchor = createChainAnchor(
      configOf({
        CHAIN_ANCHOR: 'cardano',
        CARDANO_NETWORK: 'preprod',
        DEMETER_API_KEY: 'key',
        ISSUER_MNEMONIC: 'word '.repeat(24).trim(),
        PLATFORM_OWNER_SALT: 'salt',
      }) as never,
    );
    expect(anchor).toBeInstanceOf(CardanoChainAnchor);
  });

  it('refuses the Cardano anchor on a devnet', () => {
    expect(() =>
      createChainAnchor(
        configOf({
          CHAIN_ANCHOR: 'cardano',
          CARDANO_NETWORK: 'devnet',
          DEMETER_API_KEY: 'key',
          ISSUER_MNEMONIC: 'words',
          PLATFORM_OWNER_SALT: 'salt',
        }) as never,
      ),
    ).toThrow(/public network/);
  });
});

describe('env for CHAIN_ANCHOR=cardano', () => {
  it('requires the issuer mnemonic and the Demeter key', () => {
    expect(() => validateEnv({ ...base, CHAIN_ANCHOR: 'cardano' })).toThrow(
      /ISSUER_MNEMONIC[\s\S]*DEMETER_API_KEY[\s\S]*PLATFORM_OWNER_SALT/,
    );
    expect(() =>
      validateEnv({
        ...base,
        CHAIN_ANCHOR: 'cardano',
        ISSUER_MNEMONIC: 'words',
        DEMETER_API_KEY: 'key',
        PLATFORM_OWNER_SALT: 'salt',
      }),
    ).not.toThrow();
  });

  it('treats a blank mnemonic as missing', () => {
    expect(() =>
      validateEnv({
        ...base,
        CHAIN_ANCHOR: 'cardano',
        DEMETER_API_KEY: 'key',
        ISSUER_MNEMONIC: '',
      }),
    ).toThrow(/ISSUER_MNEMONIC/);
  });
});

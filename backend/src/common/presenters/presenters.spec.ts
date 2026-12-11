import { EXPLORER_TX_URLS, QR_PAYLOAD_PREFIX } from '../constants';
import { ChainStatus, EarningRuleType, Network } from '../types/enums';
import { Campaign, ChainTransaction } from '../../database/entities';
import {
  earningRuleSummary,
  joinUrlFor,
  presentChainTx,
  progressFor,
  qrPayloadFor,
} from './presenters';

const campaign = (type: EarningRuleType, value: number) =>
  ({ earningRuleType: type, earningRuleValue: value }) as Campaign;

describe('progressFor', () => {
  it('shows the remainder towards the next reward', () => {
    expect(progressFor(7, 10)).toEqual({
      current: 7,
      threshold: 10,
      percent: 70,
      rewardsAvailable: 0,
    });
  });

  it('shows a full bar while a reward is available', () => {
    expect(progressFor(23, 10)).toEqual({
      current: 10,
      threshold: 10,
      percent: 100,
      rewardsAvailable: 2,
    });
  });

  it('never reports negative progress', () => {
    expect(progressFor(-3, 10).current).toBe(0);
  });
});

describe('earningRuleSummary', () => {
  it.each([
    [EarningRuleType.PER_VISIT, 1, '1 point per visit'],
    [EarningRuleType.PER_VISIT, 3, '3 points per visit'],
    [EarningRuleType.PER_AMOUNT, 100, '1 point per KSh 100 spent'],
  ])('%s %i → %s', (type, value, summary) => {
    expect(earningRuleSummary(campaign(type, value))).toBe(summary);
  });
});

describe('links and payloads', () => {
  it('builds the join URL without doubling slashes', () => {
    expect(joinUrlFor('http://localhost:5173/', 'KINYOZI-3F9')).toBe(
      'http://localhost:5173/join/KINYOZI-3F9',
    );
  });

  it('puts only the customer code in the QR payload', () => {
    expect(qrPayloadFor('JP-7K3Q')).toBe(`${QR_PAYLOAD_PREFIX}JP-7K3Q`);
  });
});

describe('presentChainTx', () => {
  const base = {
    network: Network.PREPROD,
    submittedAt: null,
    confirmedAt: null,
    errorCode: null,
  } as ChainTransaction;

  it('links to the explorer once a hash exists', () => {
    const tx = {
      ...base,
      status: ChainStatus.PENDING,
      txHash: 'ab'.repeat(32),
    };
    expect(presentChainTx(tx as ChainTransaction).explorerUrl).toBe(
      `${EXPLORER_TX_URLS[Network.PREPROD]}${'ab'.repeat(32)}`,
    );
  });

  it('has no link before submission or on devnet', () => {
    const unsubmitted = {
      ...base,
      status: ChainStatus.NOT_SUBMITTED,
      txHash: null,
    };
    const devnet = {
      ...base,
      network: Network.DEVNET,
      txHash: 'cd'.repeat(32),
    };
    expect(
      presentChainTx(unsubmitted as ChainTransaction).explorerUrl,
    ).toBeNull();
    expect(presentChainTx(devnet as ChainTransaction).explorerUrl).toBeNull();
  });
});

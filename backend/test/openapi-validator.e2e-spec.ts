import { expectResponseToMatchContract } from './support/openapi-validator';

const business = {
  name: 'Kinyozi Fresh Cuts',
  category: 'BARBERSHOP',
  location: 'Ngara Rd, Nairobi',
  logoUrl: null,
  contactPhone: '+254712345678',
  contactEmail: 'a@b.co',
  id: 'biz_01J9Z',
  status: 'ACTIVE',
  createdAt: '2026-01-01T00:00:00.000Z',
};

describe('openapi validator', () => {
  it('accepts a valid Health body', () => {
    expectResponseToMatchContract(
      {
        status: 200,
        body: {
          status: 'ok',
          network: 'preprod',
          chainProvider: 'UP',
          version: '1.0.0',
        },
      },
      'GET',
      '/health',
    );
  });

  it('rejects an extra field on Health', () => {
    expect(() =>
      expectResponseToMatchContract(
        {
          status: 200,
          body: {
            status: 'ok',
            network: 'preprod',
            chainProvider: 'UP',
            version: '1.0.0',
            extra: 1,
          },
        },
        'GET',
        '/health',
      ),
    ).toThrow(/does not match contract/);
  });

  it('validates a Business composed through allOf', () => {
    expectResponseToMatchContract(
      { status: 200, body: business },
      'GET',
      '/business/profile',
    );
    expect(() =>
      expectResponseToMatchContract(
        { status: 200, body: { ...business, extra: true } },
        'GET',
        '/business/profile',
      ),
    ).toThrow(/does not match contract/);
  });

  it('accepts a documented error body', () => {
    expectResponseToMatchContract(
      { status: 404, body: { error: { code: 'NOT_FOUND', message: 'x' } } },
      'GET',
      '/campaigns/{campaignId}',
    );
  });

  it('throws on an undocumented status or operation', () => {
    expect(() =>
      expectResponseToMatchContract(
        { status: 418, body: {} },
        'GET',
        '/campaigns/{campaignId}',
      ),
    ).toThrow(/not documented/);
    expect(() =>
      expectResponseToMatchContract({ status: 200, body: {} }, 'GET', '/nope'),
    ).toThrow(/not documented/);
  });
});

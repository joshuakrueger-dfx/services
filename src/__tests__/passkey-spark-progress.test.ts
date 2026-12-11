import {
  SPARK_SEND_DECLINED,
  SPARK_SEND_KEY,
  clearSparkSend,
  readSparkSend,
  sparkSendRecord,
  writeSparkSend,
  type SparkSendRecord,
} from '../components/home/wallet/passkey-spark-progress';

const REQUEST = { destination: 'lnbcrt1invoice', maxTotalSats: 21100 };
const ID = '3f2b0c9e-6d55-4c57-9a55-0d1f6f1f2a01';
const RECORD: SparkSendRecord = { account: 'account-1', request: REQUEST, clientRequestId: ID, signed: false };

const sessionDescriptor = Object.getOwnPropertyDescriptor(window, 'sessionStorage') as PropertyDescriptor;

function brokenStorage(storage: Partial<Storage> | 'none'): void {
  Object.defineProperty(window, 'sessionStorage', {
    configurable: true,
    get: () => {
      if (storage === 'none') throw new Error('storage is blocked');
      return storage;
    },
  });
}

beforeEach(() => {
  Object.defineProperty(window, 'sessionStorage', sessionDescriptor);
  window.sessionStorage.clear();
  window.localStorage.clear();
});

afterAll(() => {
  Object.defineProperty(window, 'sessionStorage', sessionDescriptor);
});

describe('the kept Lightning payment of this tab', () => {
  it('is kept in the session storage of the tab, never in the local storage', () => {
    writeSparkSend(RECORD);

    expect(JSON.parse(window.sessionStorage.getItem(SPARK_SEND_KEY) as string)).toEqual(RECORD);
    expect(window.localStorage.length).toBe(0);
    expect(readSparkSend('account-1')).toEqual(RECORD);
  });

  it('holds the payment request and the two ids, and nothing else', () => {
    writeSparkSend({ ...RECORD, sendId: 'send-1', signed: true });

    expect(Object.keys(JSON.parse(window.sessionStorage.getItem(SPARK_SEND_KEY) as string)).sort()).toEqual([
      'account',
      'clientRequestId',
      'request',
      'sendId',
      'signed',
    ]);
  });

  it('belongs to the account that started it: another account, or none, sees nothing', () => {
    writeSparkSend(RECORD);

    expect(readSparkSend('account-2')).toBeUndefined();
    expect(readSparkSend(undefined)).toBeUndefined();
    // It stays for its own account.
    expect(readSparkSend('account-1')).toEqual(RECORD);
  });

  it('is gone once it was cleared', () => {
    writeSparkSend(RECORD);
    clearSparkSend();

    expect(window.sessionStorage.getItem(SPARK_SEND_KEY)).toBeNull();
    expect(readSparkSend('account-1')).toBeUndefined();
  });

  it.each([
    ['nothing', null],
    ['text that is no JSON', '{'],
    ['a value that is no object', '7'],
    ['null', 'null'],
    ['a record without an account', JSON.stringify({ ...RECORD, account: undefined })],
    ['a record without a request id', JSON.stringify({ ...RECORD, clientRequestId: 5 })],
    ['a record without the signed mark', JSON.stringify({ ...RECORD, signed: 'yes' })],
    ['a record with a send id that is no text', JSON.stringify({ ...RECORD, sendId: 5 })],
    ['a record without a request', JSON.stringify({ ...RECORD, request: undefined })],
    ['a record with a request that is null', JSON.stringify({ ...RECORD, request: null })],
    ['a record whose request names no destination', JSON.stringify({ ...RECORD, request: { maxTotalSats: 1 } })],
  ])('ignores %s under its key', (_name, stored) => {
    if (stored !== null) window.sessionStorage.setItem(SPARK_SEND_KEY, stored);

    expect(readSparkSend('account-1')).toBeUndefined();
  });

  it('does without a storage: nothing is read, written or cleared, and nothing throws', () => {
    brokenStorage('none');

    expect(() => writeSparkSend(RECORD)).not.toThrow();
    expect(readSparkSend('account-1')).toBeUndefined();
    expect(() => clearSparkSend()).not.toThrow();
  });

  it('does not throw when the storage refuses', () => {
    const refuse = () => {
      throw new Error('quota');
    };
    brokenStorage({ getItem: refuse, setItem: refuse, removeItem: refuse });

    expect(() => writeSparkSend(RECORD)).not.toThrow();
    expect(readSparkSend('account-1')).toBeUndefined();
    expect(() => clearSparkSend()).not.toThrow();
  });
});

describe('sparkSendRecord', () => {
  const own = (stage: string, extra: Record<string, unknown> = {}) => ({
    stage,
    request: REQUEST,
    clientRequestId: ID,
    ...extra,
  });

  it('leaves the record alone while no send runs', () => {
    expect(sparkSendRecord('account-1', { stage: 'idle' }, RECORD)).toBeUndefined();
    expect(sparkSendRecord('account-1', { stage: 'idle' }, undefined)).toBeUndefined();
  });

  it('waits for the request id of a new send before it stores it, and keeps an older record until then', () => {
    expect(sparkSendRecord('account-1', { stage: 'checking', request: REQUEST }, RECORD)).toBeUndefined();
  });

  it.each(['checking', 'preparing', 'confirming', 'verifying'])('stores a send that is %s as unsigned', (stage) => {
    expect(sparkSendRecord('account-1', own(stage, { sendId: 'send-1' }), undefined)).toEqual({
      ...RECORD,
      sendId: 'send-1',
    });
  });

  it('stores a send without its id until wallet-api named one', () => {
    expect(sparkSendRecord('account-1', own('checking'), undefined)).toEqual(RECORD);
    expect(sparkSendRecord('account-1', own('checking'), undefined)).not.toHaveProperty('sendId');
  });

  it.each(['signing', 'following'])('marks a send that is %s as signed', (stage) => {
    expect(sparkSendRecord('account-1', own(stage, { sendId: 'send-1' }), RECORD)).toEqual({
      ...RECORD,
      sendId: 'send-1',
      signed: true,
    });
  });

  it('keeps a send signed once it reached the signature, also when it failed afterwards', () => {
    const signed = { ...RECORD, sendId: 'send-1', signed: true };

    expect(sparkSendRecord('account-1', own('failed', { code: 'unknown' }), signed)).toEqual(signed);
  });

  it('keeps a failed send that never reached the signature as unsigned, to be taken up with the same request id', () => {
    expect(sparkSendRecord('account-1', own('failed', { code: 'unknown', retryable: true }), RECORD)).toEqual(RECORD);
  });

  it('does not take the signed mark of another payment intent', () => {
    const other = { ...RECORD, clientRequestId: 'another-id', sendId: 'send-0', signed: true };

    expect(sparkSendRecord('account-1', own('preparing'), other)).toEqual(RECORD);
  });

  it.each([
    ['paid', { stage: 'done', result: { outcome: 'published', final: true } }],
    ['not paid for good', { stage: 'done', result: { outcome: 'failed', final: true } }],
    ['refused by wallet-api for good', { stage: 'failed', code: 'InsufficientFunds', retryable: false }],
    ['declined by the user before the signature', { stage: 'failed', code: SPARK_SEND_DECLINED }],
  ])('removes the record once the send is %s', (_name, sending) => {
    expect(sparkSendRecord('account-1', { ...own('x'), ...sending }, RECORD)).toBeNull();
  });

  it.each(['unknown', 'pending'])('keeps a send whose outcome is %s as signed, so it is only followed', (outcome) => {
    const sending = own('done', { sendId: 'send-1', result: { outcome, final: false } });

    expect(sparkSendRecord('account-1', sending, RECORD)).toEqual({ ...RECORD, sendId: 'send-1', signed: true });
  });

  it('marks a followed send that reads open as unsigned, so it can be taken up', () => {
    const signed = { ...RECORD, sendId: 'send-1', signed: true };
    const sending = { stage: 'done', sendId: 'send-1', result: { outcome: 'open', final: false } };

    expect(sparkSendRecord('account-1', sending, signed)).toEqual({ ...signed, signed: false });
  });

  it('continues the kept record for a send that is only followed', () => {
    const kept = { ...RECORD, signed: true };

    expect(sparkSendRecord('account-1', { stage: 'following', sendId: 'send-9' }, kept)).toEqual({
      ...kept,
      sendId: 'send-9',
    });
    expect(sparkSendRecord('account-1', { stage: 'following' }, { ...kept, sendId: 'send-1' })).toEqual({
      ...kept,
      sendId: 'send-1',
    });
  });

  it('stores nothing for a followed send this tab kept nothing of', () => {
    expect(sparkSendRecord('account-1', { stage: 'following', sendId: 'send-9' }, undefined)).toBeUndefined();
  });
});

import de from '../translations/languages/de.json';
import fr from '../translations/languages/fr.json';
import italian from '../translations/languages/it.json';
import {
  PASSKEY_ERROR_LNURL_MISMATCH,
  PASSKEY_ERROR_LOOKUP_CONFLICT,
  PASSKEY_ERROR_LOOKUP_FAILED,
  PASSKEY_ERROR_LOOKUP_NOT_FOUND,
  PASSKEY_ERROR_LOOKUP_NOT_READY,
  PASSKEY_ERROR_LOOKUP_RATE_LIMITED,
  PASSKEY_ERROR_LOOKUP_TOO_MANY,
  WALLET_API_ERROR_TEXTS,
  WALLET_PACKAGE_ERROR_TEXTS,
} from '../components/home/wallet/passkey-error-text';
import {
  SPARK_LOOKUP_AMOUNT_HINT,
  SPARK_LOOKUP_FAILED,
  SPARK_LOOKUP_FAILURE_TEXTS,
  SPARK_LOOKUP_LOOKING,
  SPARK_LOOKUP_LOOKING_HINT,
  SPARK_LOOKUP_NEW_AMOUNT,
  SPARK_LOOKUP_OTHER,
  SPARK_LOOKUP_OTHER_AMOUNT,
  SPARK_LOOKUP_RECEIVER,
  SPARK_LOOKUP_SLOW,
  SPARK_LOOKUP_SLOW_HINT,
  SPARK_LOOKUP_UNSUPPORTED,
  SPARK_LOOKUP_WAIT_MORE,
} from '../components/home/wallet/passkey-spark-lookup';
import { SPARK_LOOKUP_RENEW } from '../components/home/wallet/passkey-spark-send';

// The texts of scan to pay (a payment link, an LNURL-pay or a Lightning address): the lookup, its refusals, the sentence
// of every failure code of wallet-api's lookup, the codes of its routes and the device's check of the invoice.
const scanToPayKeys = [
  SPARK_LOOKUP_LOOKING,
  SPARK_LOOKUP_LOOKING_HINT,
  SPARK_LOOKUP_SLOW,
  SPARK_LOOKUP_SLOW_HINT,
  SPARK_LOOKUP_WAIT_MORE,
  SPARK_LOOKUP_FAILED,
  SPARK_LOOKUP_UNSUPPORTED,
  SPARK_LOOKUP_AMOUNT_HINT,
  SPARK_LOOKUP_NEW_AMOUNT,
  SPARK_LOOKUP_OTHER_AMOUNT,
  SPARK_LOOKUP_RECEIVER,
  SPARK_LOOKUP_OTHER,
  SPARK_LOOKUP_RENEW,
  ...Object.values(SPARK_LOOKUP_FAILURE_TEXTS),
  PASSKEY_ERROR_LNURL_MISMATCH,
  PASSKEY_ERROR_LOOKUP_TOO_MANY,
  PASSKEY_ERROR_LOOKUP_RATE_LIMITED,
  PASSKEY_ERROR_LOOKUP_NOT_FOUND,
  PASSKEY_ERROR_LOOKUP_NOT_READY,
  PASSKEY_ERROR_LOOKUP_FAILED,
  PASSKEY_ERROR_LOOKUP_CONFLICT,
];

it('translates every text of scan to pay in German, French and Italian', () => {
  expect(new Set(scanToPayKeys).size).toBe(31);
  for (const messages of [de['screens/home'], fr['screens/home'], italian['screens/home']]) {
    const home = messages as Record<string, string>;
    for (const key of scanToPayKeys) {
      expect([key, typeof home[key]]).toEqual([key, 'string']);
      expect(home[key].trim()).not.toBe('');
      expect(home[key]).toBe(home[key].trim());
      expect(home[key]).not.toBe(key);
    }
  }
});

it('gives every new code of scan to pay its sentence', () => {
  expect(WALLET_PACKAGE_ERROR_TEXTS['spark-lnurl-mismatch']).toBe(PASSKEY_ERROR_LNURL_MISMATCH);
  expect({
    LnurlLookupTooMany: WALLET_API_ERROR_TEXTS.LnurlLookupTooMany,
    LnurlLookupRateLimited: WALLET_API_ERROR_TEXTS.LnurlLookupRateLimited,
    LnurlLookupNotFound: WALLET_API_ERROR_TEXTS.LnurlLookupNotFound,
    LnurlLookupNotReady: WALLET_API_ERROR_TEXTS.LnurlLookupNotReady,
    LnurlLookupFailed: WALLET_API_ERROR_TEXTS.LnurlLookupFailed,
    SparkLookupConflict: WALLET_API_ERROR_TEXTS.SparkLookupConflict,
  }).toEqual({
    LnurlLookupTooMany: PASSKEY_ERROR_LOOKUP_TOO_MANY,
    LnurlLookupRateLimited: PASSKEY_ERROR_LOOKUP_RATE_LIMITED,
    LnurlLookupNotFound: PASSKEY_ERROR_LOOKUP_NOT_FOUND,
    LnurlLookupNotReady: PASSKEY_ERROR_LOOKUP_NOT_READY,
    LnurlLookupFailed: PASSKEY_ERROR_LOOKUP_FAILED,
    SparkLookupConflict: PASSKEY_ERROR_LOOKUP_CONFLICT,
  });
});

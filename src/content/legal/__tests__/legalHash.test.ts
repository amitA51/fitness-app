import { describe, expect, it } from 'vitest';
import { LEGAL_DOCS } from '../legalDocs';
import { canonicalText, sha256Hex } from '../legalHash';

describe('legalHash', () => {
  it('serializes legal documents deterministically and computes a 64-char sha256 hex digest', async () => {
    const doc = LEGAL_DOCS.terms;
    const text = canonicalText(doc);
    expect(text).toContain(`${doc.docType}|${doc.version}|${doc.locale}`);
    expect(text).toContain(`# ${doc.sections[0]?.heading}`);

    const hashA = await sha256Hex(text);
    const hashB = await sha256Hex(canonicalText(doc));
    expect(hashA).toMatch(/^[0-9a-f]{64}$/);
    expect(hashA).toBe(hashB);
  });
});

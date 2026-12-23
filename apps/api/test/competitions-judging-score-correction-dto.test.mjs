import assert from 'node:assert/strict';
import test from 'node:test';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { CorrectSubmissionScoreDto } from '../dist/competitions/dto/correct-submission-score.dto.js';

const pipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});

function transformDto(payload) {
  return pipe.transform(payload, { type: 'body', metatype: CorrectSubmissionScoreDto });
}

test('CorrectSubmissionScoreDto accepts valid complete, partial, comment-only, and clear-comment payloads', async () => {
  const complete = await transformDto({
    expectedRevisionNumber: 1,
    reason: '  Calibrated score after review  ',
    overallComment: '  Updated overall note  ',
    items: [
      { criterionId: 'crit_valid_1', rawScore: 8.5, comment: '  Strong execution  ' },
      { criterionId: 'crit_valid_2', rawScore: '15.25', comment: null },
    ],
  });
  assert.equal(complete.expectedRevisionNumber, 1);
  assert.equal(complete.reason, 'Calibrated score after review');
  assert.equal(complete.overallComment, 'Updated overall note');
  assert.equal(complete.items?.length, 2);
  assert.equal(complete.items?.[0].rawScore, '8.50');
  assert.equal(complete.items?.[0].comment, 'Strong execution');
  assert.equal(complete.items?.[1].rawScore, '15.25');
  assert.equal(complete.items?.[1].comment, null);

  const partial = await transformDto({
    expectedRevisionNumber: 2,
    reason: 'Partial fix',
    items: [{ criterionId: 'crit_valid_1', rawScore: 0 }],
  });
  assert.equal(partial.overallComment, undefined);
  assert.equal(partial.items?.[0].rawScore, '0.00');
  assert.equal(partial.items?.[0].comment, undefined);

  const commentOnly = await transformDto({
    expectedRevisionNumber: 1,
    reason: 'Clarify comment',
    overallComment: 'Clarified note',
  });
  assert.equal(commentOnly.items, undefined);
  assert.equal(commentOnly.overallComment, 'Clarified note');

  const clearOverall = await transformDto({
    expectedRevisionNumber: 1,
    reason: 'Clear comment',
    overallComment: null,
  });
  assert.equal(clearOverall.overallComment, null);

  const clearWhitespaceOverall = await transformDto({
    expectedRevisionNumber: 1,
    reason: 'Clear whitespace comment',
    overallComment: '   ',
  });
  assert.equal(clearWhitespaceOverall.overallComment, null);

  const clearWhitespaceItemComment = await transformDto({
    expectedRevisionNumber: 1,
    reason: 'Clear item comment',
    items: [{ criterionId: 'crit_valid_1', rawScore: 7, comment: '   ' }],
  });
  assert.equal(clearWhitespaceItemComment.items?.[0].comment, null);
});

test('CorrectSubmissionScoreDto rejects invalid expectedRevisionNumber, reason, comments, items, rawScore, and unknown fields', async () => {
  // Missing and invalid expectedRevisionNumber
  await assert.rejects(
    () => transformDto({ reason: 'Fix', overallComment: 'Note' }),
    BadRequestException,
  );
  for (const badRev of [null, 0, -1, 1.5, '1', NaN, true]) {
    await assert.rejects(
      () => transformDto({ expectedRevisionNumber: badRev, reason: 'Fix', overallComment: 'Note' }),
      BadRequestException,
    );
  }

  // Missing, empty, whitespace-only, over-500 reason
  await assert.rejects(
    () => transformDto({ expectedRevisionNumber: 1, overallComment: 'Note' }),
    BadRequestException,
  );
  for (const badReason of [null, '', '   ', 'r'.repeat(501)]) {
    await assert.rejects(
      () => transformDto({ expectedRevisionNumber: 1, reason: badReason, overallComment: 'Note' }),
      BadRequestException,
    );
  }

  // Missing both items and overallComment
  await assert.rejects(
    () => transformDto({ expectedRevisionNumber: 1, reason: 'Reason without changes' }),
    BadRequestException,
  );

  // overallComment > 2000 chars
  await assert.rejects(
    () =>
      transformDto({
        expectedRevisionNumber: 1,
        reason: 'Fix',
        overallComment: 'c'.repeat(2001),
      }),
    BadRequestException,
  );

  // Invalid items array sizes (0 and 51)
  await assert.rejects(
    () => transformDto({ expectedRevisionNumber: 1, reason: 'Fix', items: [] }),
    BadRequestException,
  );
  await assert.rejects(
    () =>
      transformDto({
        expectedRevisionNumber: 1,
        reason: 'Fix',
        items: Array.from({ length: 51 }, (_, i) => ({
          criterionId: `crit_valid_${i + 10}`,
          rawScore: 5,
        })),
      }),
    BadRequestException,
  );

  // Duplicate criterionId
  await assert.rejects(
    () =>
      transformDto({
        expectedRevisionNumber: 1,
        reason: 'Fix',
        items: [
          { criterionId: 'crit_valid_1', rawScore: 5 },
          { criterionId: 'crit_valid_1', rawScore: 6 },
        ],
      }),
    BadRequestException,
  );

  // Missing or invalid criterionId
  await assert.rejects(
    () =>
      transformDto({
        expectedRevisionNumber: 1,
        reason: 'Fix',
        items: [{ rawScore: 5 }],
      }),
    BadRequestException,
  );
  await assert.rejects(
    () =>
      transformDto({
        expectedRevisionNumber: 1,
        reason: 'Fix',
        items: [{ criterionId: 'bad', rawScore: 5 }],
      }),
    BadRequestException,
  );

  // Negative, non-finite, and over-precision rawScore
  for (const badScore of [-0.01, -1, NaN, Infinity, -Infinity, 1.234, '1.234', 'abc', null]) {
    await assert.rejects(
      () =>
        transformDto({
          expectedRevisionNumber: 1,
          reason: 'Fix',
          items: [{ criterionId: 'crit_valid_1', rawScore: badScore }],
        }),
      BadRequestException,
    );
  }

  // Item comment > 1000 chars
  await assert.rejects(
    () =>
      transformDto({
        expectedRevisionNumber: 1,
        reason: 'Fix',
        items: [{ criterionId: 'crit_valid_1', rawScore: 5, comment: 'x'.repeat(1001) }],
      }),
    BadRequestException,
  );

  // Unexpected properties on root and nested item
  await assert.rejects(
    () =>
      transformDto({
        expectedRevisionNumber: 1,
        reason: 'Fix',
        overallComment: 'Note',
        weightedScore: '99.0000',
      }),
    BadRequestException,
  );
  await assert.rejects(
    () =>
      transformDto({
        expectedRevisionNumber: 1,
        reason: 'Fix',
        items: [{ criterionId: 'crit_valid_1', rawScore: 5, extraField: true }],
      }),
    BadRequestException,
  );
});

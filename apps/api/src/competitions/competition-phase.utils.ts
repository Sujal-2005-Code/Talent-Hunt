import type { Prisma } from '@prisma/client';

export const COMPETITION_PHASES = [
  'UPCOMING',
  'REGISTRATION_OPEN',
  'REGISTRATION_AND_SUBMISSION_OPEN',
  'PRE_COMPETITION',
  'SUBMISSION_OPEN',
  'AWAITING_JUDGING',
  'JUDGING',
  'CLOSING_WINDOW',
  'AWAITING_RESULTS',
] as const;

export type CompetitionPhase = (typeof COMPETITION_PHASES)[number];

export interface CompetitionTimelineFields {
  registrationStart: Date;
  registrationEnd: Date;
  competitionStart: Date;
  submissionEnd: Date;
  judgingStart: Date;
  judgingEnd: Date;
  competitionEnd: Date;
}

/**
 * Derives the operational phase of a published competition from its 7 UTC timestamps
 * using half-open [start, end) interval semantics.
 */
export function calculateCompetitionPhase(
  timeline: CompetitionTimelineFields,
  referenceDate: Date = new Date(),
): CompetitionPhase {
  const now = referenceDate.getTime();
  const regStart = timeline.registrationStart.getTime();
  const regEnd = timeline.registrationEnd.getTime();
  const compStart = timeline.competitionStart.getTime();
  const subEnd = timeline.submissionEnd.getTime();
  const judgStart = timeline.judgingStart.getTime();
  const judgEnd = timeline.judgingEnd.getTime();
  const compEnd = timeline.competitionEnd.getTime();

  if (now < regStart) {
    return 'UPCOMING';
  }

  if (now < regEnd) {
    return now >= compStart ? 'REGISTRATION_AND_SUBMISSION_OPEN' : 'REGISTRATION_OPEN';
  }

  if (now < compStart) {
    return 'PRE_COMPETITION';
  }

  if (now < subEnd) {
    return 'SUBMISSION_OPEN';
  }

  if (now < judgStart) {
    return 'AWAITING_JUDGING';
  }

  if (now < judgEnd) {
    return 'JUDGING';
  }

  if (now < compEnd) {
    return 'CLOSING_WINDOW';
  }

  return 'AWAITING_RESULTS';
}

/**
 * Translates an operational CompetitionPhase into a database-level Prisma filter
 * matching the exact half-open [start, end) UTC interval rules.
 */
export function buildCompetitionPhaseWhere(
  phase: CompetitionPhase,
  referenceDate: Date = new Date(),
): Prisma.CompetitionWhereInput {
  switch (phase) {
    case 'UPCOMING':
      return { registrationStart: { gt: referenceDate } };
    case 'REGISTRATION_OPEN':
      return {
        registrationStart: { lte: referenceDate },
        registrationEnd: { gt: referenceDate },
        competitionStart: { gt: referenceDate },
      };
    case 'REGISTRATION_AND_SUBMISSION_OPEN':
      return {
        registrationStart: { lte: referenceDate },
        registrationEnd: { gt: referenceDate },
        competitionStart: { lte: referenceDate },
        submissionEnd: { gt: referenceDate },
      };
    case 'PRE_COMPETITION':
      return {
        registrationEnd: { lte: referenceDate },
        competitionStart: { gt: referenceDate },
      };
    case 'SUBMISSION_OPEN':
      return {
        registrationEnd: { lte: referenceDate },
        competitionStart: { lte: referenceDate },
        submissionEnd: { gt: referenceDate },
      };
    case 'AWAITING_JUDGING':
      return {
        submissionEnd: { lte: referenceDate },
        judgingStart: { gt: referenceDate },
      };
    case 'JUDGING':
      return {
        judgingStart: { lte: referenceDate },
        judgingEnd: { gt: referenceDate },
      };
    case 'CLOSING_WINDOW':
      return {
        judgingEnd: { lte: referenceDate },
        competitionEnd: { gt: referenceDate },
      };
    case 'AWAITING_RESULTS':
      return { competitionEnd: { lte: referenceDate } };
  }
}

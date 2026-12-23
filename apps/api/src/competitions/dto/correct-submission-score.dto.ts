import { SubmissionScoreRevisionStatus, SubmissionScoreRevisionType } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
  Validate,
  ValidateIf,
  ValidateNested,
  type ValidationArguments,
  ValidatorConstraint,
  type ValidatorConstraintInterface,
} from 'class-validator';

const ID_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;
const RAW_SCORE_INPUT_REGEX = /^\d+(?:\.\d{1,2})?$/;
const NORMALIZED_DECIMAL_REGEX = /^(?:0|[1-9]\d*)\.\d{2}$/;

function trimString(value: unknown): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

function trimOrNull(value: unknown): unknown {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

function normalizeRawScoreWithoutFloatRounding(value: unknown): unknown {
  let rawText: string;
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0) {
      return value;
    }
    rawText = String(value);
  } else if (typeof value === 'string') {
    rawText = value.trim();
  } else {
    return value;
  }

  if (!RAW_SCORE_INPUT_REGEX.test(rawText)) {
    return value;
  }

  const [intPartRaw = '0', fracPartRaw = ''] = rawText.split('.');
  const intPart = intPartRaw.replace(/^0+(?=\d)/, '');
  const fracPart = fracPartRaw.padEnd(2, '0');
  return `${intPart}.${fracPart}`;
}

export class CorrectSubmissionCriterionItemDto {
  @Transform(({ value }: { value: unknown }) => trimString(value))
  @IsString({ message: 'criterionId must be a string.' })
  @Matches(ID_REGEX, { message: 'criterionId must be a valid identifier.' })
  criterionId!: string;

  @Transform(({ value }: { value: unknown }) => normalizeRawScoreWithoutFloatRounding(value))
  @IsString({
    message: 'rawScore must be a finite, non-negative decimal with at most two decimal places.',
  })
  @Matches(NORMALIZED_DECIMAL_REGEX, {
    message: 'rawScore must be a finite, non-negative decimal with at most two decimal places.',
  })
  rawScore!: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => trimOrNull(value))
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsString({ message: 'comment must be a string.' })
  @MaxLength(1000, { message: 'comment must not exceed 1000 characters.' })
  comment?: string | null;
}

@ValidatorConstraint({ name: 'hasItemsOrOverallComment', async: false })
class HasItemsOrOverallCommentConstraint implements ValidatorConstraintInterface {
  validate(_value: unknown, args: ValidationArguments): boolean {
    const obj = args.object as CorrectSubmissionScoreDto;
    return obj.items !== undefined || obj.overallComment !== undefined;
  }

  defaultMessage(): string {
    return 'At least one of items or overallComment must be provided.';
  }
}

export class CorrectSubmissionScoreDto {
  @IsInt({ message: 'expectedRevisionNumber must be an integer.' })
  @Min(1, { message: 'expectedRevisionNumber must be at least 1.' })
  @Validate(HasItemsOrOverallCommentConstraint)
  expectedRevisionNumber!: number;

  @Transform(({ value }: { value: unknown }) => trimString(value))
  @IsString({ message: 'reason must be a string.' })
  @MinLength(1, { message: 'reason is required.' })
  @MaxLength(500, { message: 'reason must not exceed 500 characters.' })
  reason!: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => trimOrNull(value))
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsString({ message: 'overallComment must be a string.' })
  @MaxLength(2000, { message: 'overallComment must not exceed 2000 characters.' })
  overallComment?: string | null;

  @IsOptional()
  @IsArray({ message: 'items must be an array.' })
  @ArrayMinSize(1, { message: 'items must contain at least 1 criterion correction.' })
  @ArrayMaxSize(50, { message: 'items must not exceed 50 criteria.' })
  @ArrayUnique((item: CorrectSubmissionCriterionItemDto) => item?.criterionId, {
    message: 'Duplicate criterionId values are not allowed.',
  })
  @ValidateNested({ each: true })
  @Type(() => CorrectSubmissionCriterionItemDto)
  items?: CorrectSubmissionCriterionItemDto[];
}

export interface ScoreRevisionSummaryContract {
  id: string;
  revisionNumber: number;
  revisionType: SubmissionScoreRevisionType;
  status: SubmissionScoreRevisionStatus;
  previousRevisionId: string | null;
  weightedScore: string;
  overallComment: string | null;
  correctionReason: string | null;
  createdById: string | null;
  createdAt: string;
}

export interface CorrectedCriterionScoreContract {
  id: string;
  criterionId: string;
  criterionName: string;
  criterionMaxScore: number;
  criterionWeightBps: number;
  rawScore: string;
  comment: string | null;
}

export interface CorrectSubmissionScoreResponseContract {
  competitionId: string;
  submissionId: string;
  submissionScoreId: string;
  previousRevision: ScoreRevisionSummaryContract;
  currentRevision: ScoreRevisionSummaryContract;
  criterionScores: CorrectedCriterionScoreContract[];
}

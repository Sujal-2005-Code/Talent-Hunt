import { JudgeConflictDeclarationStatus } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsIn, IsString, MaxLength, MinLength } from 'class-validator';

export const CONFLICT_RESOLUTION_DECISIONS = [
  JudgeConflictDeclarationStatus.CONFIRMED_CONFLICT,
  JudgeConflictDeclarationStatus.CLEARED,
] as const;

export type ConflictResolutionDecision = (typeof CONFLICT_RESOLUTION_DECISIONS)[number];

export class ResolveJudgeConflictDto {
  @IsIn(CONFLICT_RESOLUTION_DECISIONS, {
    message: 'decision must be CONFIRMED_CONFLICT or CLEARED.',
  })
  decision!: ConflictResolutionDecision;

  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'resolutionNote must be a string.' })
  @MinLength(1, { message: 'resolutionNote is required.' })
  @MaxLength(1000, { message: 'resolutionNote must not exceed 1000 characters.' })
  resolutionNote!: string;
}

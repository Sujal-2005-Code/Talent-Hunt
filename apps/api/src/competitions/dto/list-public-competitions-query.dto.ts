import { CompetitionParticipationMode } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { IsEnum, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { COMPETITION_PHASES, type CompetitionPhase } from '../competition-phase.utils';

export const DEFAULT_PUBLIC_COMPETITIONS_LIMIT = 12;
export const MAX_PUBLIC_COMPETITIONS_LIMIT = 50;

function trimOptional(value: unknown): unknown {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed.length === 0 ? undefined : trimmed;
}

export class ListPublicCompetitionsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Page must be an integer.' })
  @Min(1, { message: 'Page must be at least 1.' })
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Limit must be an integer.' })
  @Min(1, { message: 'Limit must be at least 1.' })
  @Max(MAX_PUBLIC_COMPETITIONS_LIMIT, {
    message: `Limit must not exceed ${MAX_PUBLIC_COMPETITIONS_LIMIT}.`,
  })
  limit?: number;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => trimOptional(value))
  @IsString({ message: 'Search term must be a string.' })
  @MaxLength(120, { message: 'Search term must not exceed 120 characters.' })
  search?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => trimOptional(value))
  @IsString({ message: 'Category filter must be a string.' })
  @MaxLength(80, { message: 'Category filter must not exceed 80 characters.' })
  category?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => trimOptional(value))
  @IsString({ message: 'Skill filter must be a string.' })
  @MaxLength(80, { message: 'Skill filter must not exceed 80 characters.' })
  skill?: string;

  @IsOptional()
  @IsEnum(CompetitionParticipationMode, {
    message: 'Participation mode must be INDIVIDUAL, TEAM, or BOTH.',
  })
  participationMode?: CompetitionParticipationMode;

  @IsOptional()
  @IsIn(COMPETITION_PHASES, {
    message: `Phase must be one of: ${COMPETITION_PHASES.join(', ')}.`,
  })
  phase?: CompetitionPhase;
}

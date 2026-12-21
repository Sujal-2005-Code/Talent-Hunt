import { CompetitionParticipationMode } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';

function trimString(value: unknown): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

function normalizeSlug(value: unknown): unknown {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') return value;
  return value.trim().toLowerCase();
}

function trimOrNull(value: unknown): unknown {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

function trimIdList(value: unknown): unknown {
  if (!Array.isArray(value)) return value;
  return value.map((entry) => (typeof entry === 'string' ? entry.trim() : entry));
}

export class UpdateCompetitionDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => trimString(value))
  @IsString({ message: 'Title must be a string.' })
  @MinLength(3, { message: 'Title must be at least 3 characters.' })
  @MaxLength(160, { message: 'Title must not exceed 160 characters.' })
  title?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => normalizeSlug(value))
  @IsString({ message: 'Slug must be a string.' })
  @MinLength(3, { message: 'Slug must be at least 3 characters.' })
  @MaxLength(120, { message: 'Slug must not exceed 120 characters.' })
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message: 'Slug must contain only lowercase letters, numbers, and single hyphens.',
  })
  slug?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => trimString(value))
  @IsString({ message: 'Description must be a string.' })
  @MinLength(1, { message: 'Description cannot be empty.' })
  @MaxLength(4000, { message: 'Description must not exceed 4000 characters.' })
  description?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => trimString(value))
  @IsString({ message: 'Rules must be a string.' })
  @MinLength(1, { message: 'Rules cannot be empty.' })
  @MaxLength(8000, { message: 'Rules must not exceed 8000 characters.' })
  rules?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => trimOrNull(value))
  @ValidateIf((_obj, value) => value !== undefined && value !== null)
  @IsString({ message: 'Category ID must be a string.' })
  @MinLength(4, { message: 'Category ID must be valid.' })
  @MaxLength(64, { message: 'Category ID must not exceed 64 characters.' })
  @Matches(/^[a-zA-Z0-9_-]+$/, {
    message: 'Category ID must be a valid identifier.',
  })
  categoryId?: string | null;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => trimOrNull(value))
  @ValidateIf((_obj, value) => value !== undefined && value !== null)
  @IsString({ message: 'Banner media ID must be a string.' })
  @MinLength(8, { message: 'Banner media ID must be valid.' })
  @MaxLength(64, { message: 'Banner media ID must not exceed 64 characters.' })
  @Matches(/^[a-zA-Z0-9_-]+$/, {
    message: 'Banner media ID must be a valid server-issued asset identifier.',
  })
  bannerMediaId?: string | null;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => trimIdList(value))
  @IsArray({ message: 'eligibleSkillIds must be an array of skill IDs.' })
  @ArrayMaxSize(30, { message: 'A competition may reference at most 30 eligible skills.' })
  @IsString({ each: true, message: 'Each skill ID must be a string.' })
  @MinLength(4, { each: true, message: 'Each skill ID must be valid.' })
  @MaxLength(64, { each: true, message: 'Each skill ID must not exceed 64 characters.' })
  @Matches(/^[a-zA-Z0-9_-]+$/, {
    each: true,
    message: 'Each skill ID must be a valid identifier.',
  })
  eligibleSkillIds?: string[];

  @IsOptional()
  @IsEnum(CompetitionParticipationMode, {
    message: 'Participation mode must be INDIVIDUAL, TEAM, or BOTH.',
  })
  participationMode?: CompetitionParticipationMode;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Minimum team size must be an integer.' })
  @Min(1, { message: 'Minimum team size must be at least 1.' })
  @Max(50, { message: 'Minimum team size must not exceed 50.' })
  minTeamSize?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Maximum team size must be an integer.' })
  @Min(1, { message: 'Maximum team size must be at least 1.' })
  @Max(50, { message: 'Maximum team size must not exceed 50.' })
  maxTeamSize?: number;

  @IsOptional()
  @ValidateIf((_obj, value) => value !== undefined && value !== null)
  @Type(() => Number)
  @IsInt({ message: 'Maximum participants must be an integer.' })
  @Min(1, { message: 'Maximum participants must be at least 1.' })
  @Max(1000000, { message: 'Maximum participants must not exceed 1000000.' })
  maxParticipants?: number | null;

  @IsOptional()
  @IsISO8601({ strict: true }, { message: 'registrationStart must be a valid ISO-8601 UTC date.' })
  registrationStart?: string;

  @IsOptional()
  @IsISO8601({ strict: true }, { message: 'registrationEnd must be a valid ISO-8601 UTC date.' })
  registrationEnd?: string;

  @IsOptional()
  @IsISO8601({ strict: true }, { message: 'competitionStart must be a valid ISO-8601 UTC date.' })
  competitionStart?: string;

  @IsOptional()
  @IsISO8601({ strict: true }, { message: 'submissionEnd must be a valid ISO-8601 UTC date.' })
  submissionEnd?: string;

  @IsOptional()
  @IsISO8601({ strict: true }, { message: 'competitionEnd must be a valid ISO-8601 UTC date.' })
  competitionEnd?: string;

  @IsOptional()
  @IsISO8601({ strict: true }, { message: 'judgingStart must be a valid ISO-8601 UTC date.' })
  judgingStart?: string;

  @IsOptional()
  @IsISO8601({ strict: true }, { message: 'judgingEnd must be a valid ISO-8601 UTC date.' })
  judgingEnd?: string;
}

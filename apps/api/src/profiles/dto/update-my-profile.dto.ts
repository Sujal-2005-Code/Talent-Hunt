import { Transform } from 'class-transformer';
import { ProfileVisibility, TalentExperienceLevel } from '@prisma/client';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';

function trimOrNull(value: unknown): unknown {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

function normalizeWhitespaceOrUndefined(value: unknown): unknown {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') return value;
  return value.trim().replace(/\s+/g, ' ');
}

function normalizeUsernameInput(value: unknown): unknown {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') return value;
  return value.trim().toLowerCase();
}

export class UpdateMyProfileDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => normalizeWhitespaceOrUndefined(value))
  @IsString()
  @MinLength(2, { message: 'Display name must be at least 2 characters.' })
  @MaxLength(120, { message: 'Display name must not exceed 120 characters.' })
  displayName?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => normalizeUsernameInput(value))
  @IsString()
  @MinLength(3, { message: 'Username must be at least 3 characters.' })
  @MaxLength(30, { message: 'Username must not exceed 30 characters.' })
  @Matches(/^[a-z0-9_]+$/, {
    message: 'Username may contain only lowercase letters, numbers, and underscores.',
  })
  username?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => trimOrNull(value))
  @ValidateIf((_obj, value) => value !== undefined && value !== null)
  @IsString()
  @MaxLength(500, { message: 'Biography must not exceed 500 characters.' })
  bio?: string | null;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => normalizeWhitespaceOrUndefined(value))
  @IsString()
  @MinLength(2, { message: 'Country must be at least 2 characters.' })
  @MaxLength(80, { message: 'Country must not exceed 80 characters.' })
  country?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => trimOrNull(value))
  @ValidateIf((_obj, value) => value !== undefined && value !== null)
  @IsString()
  @MaxLength(80, { message: 'State or region must not exceed 80 characters.' })
  stateRegion?: string | null;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => trimOrNull(value))
  @ValidateIf((_obj, value) => value !== undefined && value !== null)
  @IsString()
  @MaxLength(80, { message: 'City must not exceed 80 characters.' })
  city?: string | null;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => trimOrNull(value))
  @ValidateIf((_obj, value) => value !== undefined && value !== null)
  @IsString()
  @MaxLength(300, { message: 'Website URL must not exceed 300 characters.' })
  @IsUrl(
    { protocols: ['http', 'https'], require_protocol: true },
    { message: 'Website URL must begin with http:// or https://.' },
  )
  websiteUrl?: string | null;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1, { message: 'Please select a primary talent category.' })
  @MaxLength(64)
  primaryCategoryId?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10, { message: 'Select up to 10 additional talent categories.' })
  @IsString({ each: true })
  additionalCategoryIds?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30, { message: 'Select up to 30 skills.' })
  @IsString({ each: true })
  skillIds?: string[];

  @IsOptional()
  @IsEnum(TalentExperienceLevel, { message: 'Please select a valid experience level.' })
  experienceLevel?: TalentExperienceLevel;

  @IsOptional()
  @ValidateIf((_obj, value) => value !== undefined && value !== null)
  @IsInt({ message: 'Years of experience must be a whole number.' })
  @Min(0, { message: 'Years of experience cannot be negative.' })
  @Max(80, { message: 'Years of experience must not exceed 80.' })
  yearsExperience?: number | null;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(10, { message: 'Introduction must be at least 10 characters.' })
  @MaxLength(1000, { message: 'Introduction must not exceed 1000 characters.' })
  introduction?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(12, { message: 'Select up to 12 showcase interests.' })
  @IsString({ each: true })
  @MaxLength(60, { each: true })
  showcaseInterests?: string[];

  @IsOptional()
  @IsEnum(ProfileVisibility, { message: 'Visibility must be PRIVATE or PUBLIC.' })
  visibility?: ProfileVisibility;
}

import { Transform } from 'class-transformer';
import { AchievementType, ProfileVisibility } from '@prisma/client';
import {
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';

function normalizeWhitespace(value: unknown): unknown {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') return value;
  return value.trim().replace(/\s+/g, ' ');
}

function trimOrNull(value: unknown): unknown {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

export class UpdateAchievementDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => normalizeWhitespace(value))
  @IsString({ message: 'Achievement title must be a string.' })
  @MinLength(2, { message: 'Achievement title must be at least 2 characters.' })
  @MaxLength(140, { message: 'Achievement title must not exceed 140 characters.' })
  title?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => trimOrNull(value))
  @ValidateIf((_obj, value) => value !== undefined && value !== null)
  @IsString({ message: 'Description must be a string.' })
  @MaxLength(1200, { message: 'Description must not exceed 1200 characters.' })
  description?: string | null;

  @IsOptional()
  @IsEnum(AchievementType, {
    message: 'Achievement type must be a valid supported category.',
  })
  achievementType?: AchievementType;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => normalizeWhitespace(value))
  @IsString({ message: 'Issuing organization must be a string.' })
  @MinLength(2, { message: 'Issuing organization must be at least 2 characters.' })
  @MaxLength(140, { message: 'Issuing organization must not exceed 140 characters.' })
  issuingOrganization?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => trimOrNull(value))
  @ValidateIf((_obj, value) => value !== undefined)
  @IsDateString({}, { message: 'Issue date must be a valid ISO date string.' })
  issueDate?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => trimOrNull(value))
  @ValidateIf((_obj, value) => value !== undefined && value !== null)
  @IsUrl(
    { protocols: ['http', 'https'], require_protocol: true },
    { message: 'Achievement URL must be a valid HTTP or HTTPS link.' },
  )
  @MaxLength(500, { message: 'Achievement URL must not exceed 500 characters.' })
  achievementUrl?: string | null;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => trimOrNull(value))
  @ValidateIf((_obj, value) => value !== undefined && value !== null)
  @IsString({ message: 'Supporting media asset ID must be a string.' })
  @MinLength(8, { message: 'Supporting media asset ID must be valid.' })
  @MaxLength(64, { message: 'Supporting media asset ID must not exceed 64 characters.' })
  @Matches(/^[a-zA-Z0-9_-]+$/, {
    message: 'Supporting media asset ID must be a valid server-issued asset identifier.',
  })
  supportingMediaAssetId?: string | null;

  @IsOptional()
  @IsEnum(ProfileVisibility, {
    message: 'Visibility must be either PRIVATE or PUBLIC.',
  })
  visibility?: ProfileVisibility;
}

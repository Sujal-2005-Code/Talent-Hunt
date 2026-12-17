import { Transform } from 'class-transformer';
import { IsOptional, IsString, Matches, MaxLength, MinLength, ValidateIf } from 'class-validator';

function trimString(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  return value.trim();
}

function trimLower(value: unknown): unknown {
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

export class AwardBadgeDto {
  @Transform(({ value }: { value: unknown }) => trimString(value))
  @IsString({ message: 'Recipient userId is required.' })
  @MinLength(8, { message: 'Recipient userId must be valid.' })
  @MaxLength(64, { message: 'Recipient userId must not exceed 64 characters.' })
  @Matches(/^[a-zA-Z0-9_-]+$/, { message: 'Recipient userId must be valid.' })
  userId!: string;

  @Transform(({ value }: { value: unknown }) => trimLower(value))
  @IsString({ message: 'Badge slug is required.' })
  @MinLength(2, { message: 'Badge slug must be valid.' })
  @MaxLength(64, { message: 'Badge slug must not exceed 64 characters.' })
  @Matches(/^[a-z0-9-]+$/, {
    message: 'Badge slug may contain only lowercase letters, numbers, and hyphens.',
  })
  badgeSlug!: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => trimOrNull(value))
  @ValidateIf((_obj, value) => value !== undefined && value !== null)
  @IsString({ message: 'Related achievement ID must be a string.' })
  @MinLength(8, { message: 'Related achievement ID must be valid.' })
  @MaxLength(64, { message: 'Related achievement ID must not exceed 64 characters.' })
  @Matches(/^[a-zA-Z0-9_-]+$/, { message: 'Related achievement ID must be valid.' })
  relatedAchievementId?: string | null;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => trimOrNull(value))
  @ValidateIf((_obj, value) => value !== undefined && value !== null)
  @IsString({ message: 'Award reason must be a string.' })
  @MaxLength(300, { message: 'Award reason must not exceed 300 characters.' })
  awardReason?: string | null;
}

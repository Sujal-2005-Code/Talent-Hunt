import { Transform } from 'class-transformer';
import { ProfileVisibility } from '@prisma/client';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsOptional,
  IsString,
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

function trimString(value: unknown): unknown {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') return value;
  return value.trim();
}

function normalizeTagList(value: unknown): unknown {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) return value;
  const normalized: unknown[] = [];
  const seen = new Set<string>();

  for (const entry of value) {
    if (typeof entry !== 'string') {
      normalized.push(entry);
      continue;
    }
    const clean = entry.trim().replace(/\s+/g, ' ').toLowerCase();
    if (clean.length === 0) {
      normalized.push('');
      continue;
    }
    if (!seen.has(clean)) {
      seen.add(clean);
      normalized.push(clean);
    }
  }

  return normalized;
}

export class UpdatePortfolioItemDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => normalizeWhitespace(value))
  @IsString({ message: 'Title must be a string.' })
  @MinLength(2, { message: 'Title must be at least 2 characters.' })
  @MaxLength(120, { message: 'Title must not exceed 120 characters.' })
  title?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => trimOrNull(value))
  @ValidateIf((_obj, value) => value !== undefined && value !== null)
  @IsString({ message: 'Description must be a string.' })
  @MaxLength(1000, { message: 'Description must not exceed 1000 characters.' })
  description?: string | null;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => trimString(value))
  @IsString({ message: 'Media asset ID must be a string.' })
  @MinLength(8, { message: 'Media asset ID must be valid.' })
  @MaxLength(64, { message: 'Media asset ID must not exceed 64 characters.' })
  @Matches(/^[a-zA-Z0-9_-]+$/, {
    message: 'Media asset ID must be a valid server-issued asset identifier.',
  })
  mediaAssetId?: string;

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
  @Transform(({ value }: { value: unknown }) => normalizeTagList(value))
  @IsArray({ message: 'Tags must be an array of strings.' })
  @ArrayMaxSize(10, { message: 'You can add up to 10 tags per portfolio item.' })
  @IsString({ each: true, message: 'Each tag must be a string.' })
  @MinLength(1, { each: true, message: 'Tags cannot be empty.' })
  @MaxLength(32, { each: true, message: 'Each tag must not exceed 32 characters.' })
  @Matches(/^[a-z0-9][a-z0-9 _-]*$/, {
    each: true,
    message: 'Tags may contain only letters, numbers, spaces, hyphens, and underscores.',
  })
  tags?: string[];

  @IsOptional()
  @IsEnum(ProfileVisibility, {
    message: 'Visibility must be either PRIVATE or PUBLIC.',
  })
  visibility?: ProfileVisibility;
}

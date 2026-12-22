import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';

function trimString(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  return value.trim();
}

function trimOrNull(value: unknown): unknown {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

function normalizeExternalLinks(value: unknown): unknown {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) return value;

  const seen = new Set<string>();
  const normalized: unknown[] = [];

  for (const item of value) {
    if (typeof item !== 'string') {
      normalized.push(item);
      continue;
    }

    const trimmed = item.trim();
    if (!seen.has(trimmed)) {
      seen.add(trimmed);
      normalized.push(trimmed);
    }
  }

  return normalized;
}

export class UpdateSubmissionDraftDto {
  @ValidateIf((_obj, value) => value !== undefined)
  @Transform(({ value }: { value: unknown }) => trimString(value))
  @IsString({ message: 'Title must be a string.' })
  @MinLength(1, { message: 'Title cannot be empty.' })
  @MaxLength(160, { message: 'Title must not exceed 160 characters.' })
  title?: string;

  @ValidateIf((_obj, value) => value !== undefined)
  @Transform(({ value }: { value: unknown }) => trimString(value))
  @IsString({ message: 'Summary must be a string.' })
  @MinLength(1, { message: 'Summary cannot be empty.' })
  @MaxLength(500, { message: 'Summary must not exceed 500 characters.' })
  summary?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => trimOrNull(value))
  @ValidateIf((_obj, value) => value !== undefined && value !== null)
  @IsString({ message: 'Description must be a string.' })
  @MaxLength(8000, { message: 'Description must not exceed 8000 characters.' })
  description?: string | null;

  @ValidateIf((_obj, value) => value !== undefined)
  @Transform(({ value }: { value: unknown }) => normalizeExternalLinks(value))
  @IsArray({ message: 'externalLinks must be an array of HTTPS URLs.' })
  @ArrayMaxSize(5, { message: 'A submission may include at most 5 external links.' })
  @IsUrl(
    {
      protocols: ['https'],
      require_protocol: true,
      require_valid_protocol: true,
    },
    { each: true, message: 'Each external link must be a valid HTTPS URL.' },
  )
  @MaxLength(500, { each: true, message: 'Each external link must not exceed 500 characters.' })
  externalLinks?: string[];
}

import { Transform } from 'class-transformer';
import {
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  MaxLength,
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

export class UpdateCommonProfileDto {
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
  @MaxLength(500, { message: 'Avatar URL must not exceed 500 characters.' })
  @IsUrl(
    { protocols: ['http', 'https'], require_protocol: true },
    { message: 'Please provide a valid HTTP or HTTPS avatar URL.' },
  )
  avatarUrl?: string | null;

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
}

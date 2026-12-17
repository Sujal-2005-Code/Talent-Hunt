import { Transform } from 'class-transformer';
import { OrganizationType } from '@prisma/client';
import {
  IsEnum,
  IsOptional,
  IsString,
  IsUrl,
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

export class UpdateRecruiterProfileDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => normalizeWhitespaceOrUndefined(value))
  @IsString()
  @MinLength(2, { message: 'Organization name must be at least 2 characters.' })
  @MaxLength(120, { message: 'Organization name must not exceed 120 characters.' })
  organizationName?: string;

  @IsOptional()
  @IsEnum(OrganizationType, { message: 'Please select a valid organization type.' })
  organizationType?: OrganizationType;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => normalizeWhitespaceOrUndefined(value))
  @IsString()
  @MinLength(2, { message: 'Industry must be at least 2 characters.' })
  @MaxLength(100, { message: 'Industry must not exceed 100 characters.' })
  industry?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => trimOrNull(value))
  @ValidateIf((_obj, value) => value !== undefined && value !== null)
  @IsString()
  @MaxLength(300, { message: 'Organization website must not exceed 300 characters.' })
  @IsUrl(
    { protocols: ['http', 'https'], require_protocol: true },
    { message: 'Organization website must begin with http:// or https://.' },
  )
  organizationWebsite?: string | null;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => trimOrNull(value))
  @ValidateIf((_obj, value) => value !== undefined && value !== null)
  @IsString()
  @MaxLength(500, { message: 'Recruitment purpose must not exceed 500 characters.' })
  recruitmentPurpose?: string | null;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => trimOrNull(value))
  @ValidateIf((_obj, value) => value !== undefined && value !== null)
  @IsString()
  @MaxLength(1000, { message: 'Organization description must not exceed 1000 characters.' })
  organizationDescription?: string | null;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => normalizeWhitespaceOrUndefined(value))
  @IsString()
  @MinLength(2, { message: 'Location must be at least 2 characters.' })
  @MaxLength(140, { message: 'Location must not exceed 140 characters.' })
  location?: string;
}

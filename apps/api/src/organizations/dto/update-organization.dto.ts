import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { OrganizationType } from '@prisma/client';

const MEDIA_ID_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;

export class UpdateOrganizationDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value,
  )
  @IsString()
  @MinLength(2, { message: 'Organization name must be at least 2 characters.' })
  @MaxLength(120, { message: 'Organization name must not exceed 120 characters.' })
  name?: string;

  @IsOptional()
  @IsEnum(OrganizationType, { message: 'Invalid organization type.' })
  organizationType?: OrganizationType;

  @IsOptional()
  @ValidateIf((_obj, value) => value !== null)
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(1000, { message: 'Description must not exceed 1000 characters.' })
  description?: string | null;

  @IsOptional()
  @ValidateIf((_obj, value) => value !== null)
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsUrl(
    { protocols: ['http', 'https'], require_protocol: true },
    { message: 'Website URL must be a valid http or https URL.' },
  )
  @MaxLength(300, { message: 'Website URL must not exceed 300 characters.' })
  websiteUrl?: string | null;

  @IsOptional()
  @ValidateIf((_obj, value) => value !== null)
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Matches(MEDIA_ID_REGEX, { message: 'Invalid logo media identifier.' })
  logoMediaId?: string | null;
}

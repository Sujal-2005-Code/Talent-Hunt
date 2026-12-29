import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { OrganizationType } from '@prisma/client';

export const ORGANIZATION_SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MEDIA_ID_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;

export class CreateOrganizationDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value,
  )
  @IsString()
  @IsNotEmpty({ message: 'Organization name is required.' })
  @MinLength(2, { message: 'Organization name must be at least 2 characters.' })
  @MaxLength(120, { message: 'Organization name must not exceed 120 characters.' })
  name!: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsString()
  @IsNotEmpty({ message: 'Organization slug is required.' })
  @MinLength(2, { message: 'Organization slug must be at least 2 characters.' })
  @MaxLength(80, { message: 'Organization slug must not exceed 80 characters.' })
  @Matches(ORGANIZATION_SLUG_REGEX, {
    message: 'Organization slug must contain lowercase letters, numbers, and single hyphens only.',
  })
  slug!: string;

  @IsEnum(OrganizationType, { message: 'Invalid organization type.' })
  organizationType!: OrganizationType;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(1000, { message: 'Description must not exceed 1000 characters.' })
  description?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsUrl(
    { protocols: ['http', 'https'], require_protocol: true },
    { message: 'Website URL must be a valid http or https URL.' },
  )
  @MaxLength(300, { message: 'Website URL must not exceed 300 characters.' })
  websiteUrl?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Matches(MEDIA_ID_REGEX, { message: 'Invalid logo media identifier.' })
  logoMediaId?: string;
}

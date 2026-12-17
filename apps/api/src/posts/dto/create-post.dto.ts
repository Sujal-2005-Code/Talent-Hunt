import { Transform } from 'class-transformer';
import { ProfileVisibility } from '@prisma/client';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';

function normalizeCaption(value: unknown): unknown {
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

function trimIdList(value: unknown): unknown {
  if (!Array.isArray(value)) return value;
  return value.map((entry) => (typeof entry === 'string' ? entry.trim() : entry));
}

export class CreatePostDto {
  @Transform(({ value }: { value: unknown }) => normalizeCaption(value))
  @IsString({ message: 'Caption must be a string.' })
  @MinLength(1, { message: 'Caption is required.' })
  @MaxLength(2000, { message: 'Caption must not exceed 2000 characters.' })
  caption!: string;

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

  @Transform(({ value }: { value: unknown }) => trimIdList(value))
  @IsArray({ message: 'mediaAssetIds must be an array of media asset IDs.' })
  @ArrayMinSize(1, { message: 'Attach at least one photo or video to publish a post.' })
  @ArrayMaxSize(10, { message: 'A post may include at most 10 media attachments.' })
  @IsString({ each: true, message: 'Each media attachment ID must be a string.' })
  @MinLength(8, { each: true, message: 'Each media attachment ID must be valid.' })
  @MaxLength(64, { each: true, message: 'Each media attachment ID must not exceed 64 characters.' })
  @Matches(/^[a-zA-Z0-9_-]+$/, {
    each: true,
    message: 'Media attachment IDs must be valid server-issued asset identifiers.',
  })
  mediaAssetIds!: string[];

  @IsOptional()
  @IsEnum(ProfileVisibility, {
    message: 'Visibility must be either PRIVATE or PUBLIC.',
  })
  visibility?: ProfileVisibility;
}

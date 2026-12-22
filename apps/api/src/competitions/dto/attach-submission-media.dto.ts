import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
  ValidateNested,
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

export class AttachSubmissionMediaItemDto {
  @Transform(({ value }: { value: unknown }) => trimString(value))
  @IsString({ message: 'mediaAssetId must be a string.' })
  @MinLength(8, { message: 'mediaAssetId must be valid.' })
  @MaxLength(64, { message: 'mediaAssetId must not exceed 64 characters.' })
  @Matches(/^[a-zA-Z0-9_-]+$/, {
    message: 'mediaAssetId must be a valid server-issued asset identifier.',
  })
  mediaAssetId!: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => trimOrNull(value))
  @ValidateIf((_obj, value) => value !== undefined && value !== null)
  @IsString({ message: 'Caption must be a string.' })
  @MaxLength(300, { message: 'Caption must not exceed 300 characters.' })
  caption?: string | null;
}

export class AttachSubmissionMediaDto {
  @IsArray({ message: 'items must be an array of media attachments.' })
  @ArrayMinSize(1, { message: 'At least one media attachment is required.' })
  @ArrayMaxSize(10, { message: 'A submission may include at most 10 media attachments.' })
  @ValidateNested({ each: true })
  @Type(() => AttachSubmissionMediaItemDto)
  items!: AttachSubmissionMediaItemDto[];
}

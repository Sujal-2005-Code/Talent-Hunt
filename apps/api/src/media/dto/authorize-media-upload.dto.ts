import { Transform } from 'class-transformer';
import { MediaCategory } from '@prisma/client';
import { IsEnum, IsInt, IsString, MaxLength, Min, MinLength } from 'class-validator';

export class AuthorizeMediaUploadDto {
  @IsEnum(MediaCategory, { message: 'Please specify a valid media category.' })
  category!: MediaCategory;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsString()
  @MinLength(3)
  @MaxLength(64)
  mimeType!: string;

  @IsInt({ message: 'File size must be a whole number of bytes.' })
  @Min(1, { message: 'File size must be greater than 0 bytes.' })
  sizeBytes!: number;

  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(16, { message: 'File signature header preview is required.' })
  @MaxLength(1024, { message: 'File signature header preview is too large.' })
  fileHeaderBase64!: string;
}

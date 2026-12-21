import { CompetitionStatus } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

function trimOptional(value: unknown): unknown {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed.length === 0 ? undefined : trimmed;
}

export class ListAdminCompetitionsQueryDto {
  @IsOptional()
  @IsEnum(CompetitionStatus, {
    message: 'Status must be DRAFT, PUBLISHED, COMPLETED, CANCELLED, or ARCHIVED.',
  })
  status?: CompetitionStatus;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => trimOptional(value))
  @IsString({ message: 'Category filter must be a string.' })
  @MaxLength(80, { message: 'Category filter must not exceed 80 characters.' })
  category?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => trimOptional(value))
  @IsString({ message: 'Search term must be a string.' })
  @MaxLength(120, { message: 'Search term must not exceed 120 characters.' })
  search?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Page must be an integer.' })
  @Min(1, { message: 'Page must be at least 1.' })
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Limit must be an integer.' })
  @Min(1, { message: 'Limit must be at least 1.' })
  @Max(50, { message: 'Limit must not exceed 50.' })
  limit?: number;
}

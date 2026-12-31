import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { OpportunityType } from '@prisma/client';

export const DEFAULT_PUBLIC_OPPORTUNITIES_LIMIT = 20;
export const MAX_PUBLIC_OPPORTUNITIES_LIMIT = 50;

function trimOptional(value: unknown): unknown {
  if (value === undefined || value === null) {
    return undefined;
  }
  if (typeof value !== 'string') {
    return value;
  }
  const trimmed = value.trim();
  return trimmed.length === 0 ? undefined : trimmed;
}

function parseOptionalBoolean(value: unknown): unknown {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }
  if (value === true || value === 'true') {
    return true;
  }
  if (value === false || value === 'false') {
    return false;
  }
  return value;
}

export class ListPublicOpportunitiesQueryDto {
  @IsOptional()
  @IsEnum(OpportunityType, { message: 'Invalid opportunity type filter.' })
  type?: OpportunityType;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    const trimmed = trimOptional(value);
    return typeof trimmed === 'string' ? trimmed.toLowerCase() : trimmed;
  })
  @IsString({ message: 'Category filter must be a string.' })
  @MaxLength(80, { message: 'Category filter must not exceed 80 characters.' })
  category?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => parseOptionalBoolean(value))
  @IsBoolean({ message: 'remote must be a boolean.' })
  remote?: boolean;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => trimOptional(value))
  @IsString({ message: 'Search query must be a string.' })
  @MaxLength(120, { message: 'Search query must not exceed 120 characters.' })
  q?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Page must be an integer.' })
  @Min(1, { message: 'Page must be at least 1.' })
  @Max(1000, { message: 'Page must not exceed 1000.' })
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Limit must be an integer.' })
  @Min(1, { message: 'Limit must be at least 1.' })
  @Max(MAX_PUBLIC_OPPORTUNITIES_LIMIT, {
    message: `Limit must not exceed ${MAX_PUBLIC_OPPORTUNITIES_LIMIT}.`,
  })
  limit?: number;
}

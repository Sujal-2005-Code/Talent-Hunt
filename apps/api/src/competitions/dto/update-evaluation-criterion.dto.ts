import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';

function trimString(value: unknown): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

function trimOrNull(value: unknown): unknown {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

export class UpdateEvaluationCriterionDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => trimString(value))
  @IsString({ message: 'Criterion name must be a string.' })
  @MinLength(1, { message: 'Criterion name must not be empty.' })
  @MaxLength(120, { message: 'Criterion name must not exceed 120 characters.' })
  name?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => trimOrNull(value))
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsString({ message: 'Description must be a string.' })
  @MaxLength(2000, { message: 'Description must not exceed 2000 characters.' })
  description?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'maxScore must be an integer.' })
  @Min(1, { message: 'maxScore must be at least 1.' })
  @Max(1000, { message: 'maxScore must not exceed 1000.' })
  maxScore?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'weightBps must be an integer.' })
  @Min(1, { message: 'weightBps must be at least 1.' })
  @Max(10000, { message: 'weightBps must not exceed 10000.' })
  weightBps?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'sortOrder must be an integer.' })
  @Min(0, { message: 'sortOrder must be a non-negative integer.' })
  sortOrder?: number;

  @IsOptional()
  @IsBoolean({ message: 'isRequired must be a boolean.' })
  isRequired?: boolean;
}

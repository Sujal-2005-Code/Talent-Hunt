import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

const ID_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;

function trimOrNull(value: unknown): unknown {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

export class ScoreDraftItemDto {
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'criterionId must be a string.' })
  @Matches(ID_REGEX, { message: 'criterionId must be a valid identifier.' })
  criterionId!: string;

  @Type(() => Number)
  @IsNumber(
    { allowNaN: false, allowInfinity: false, maxDecimalPlaces: 2 },
    { message: 'rawScore must be a finite number with at most 2 decimal places.' },
  )
  @Min(0, { message: 'rawScore must be non-negative.' })
  rawScore!: number;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => trimOrNull(value))
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsString({ message: 'comment must be a string.' })
  @MaxLength(1000, { message: 'comment must not exceed 1000 characters.' })
  comment?: string | null;
}

export class UpsertScoreDraftDto {
  @IsOptional()
  @IsArray({ message: 'items must be an array.' })
  @ArrayMaxSize(50, { message: 'items must not exceed 50 criteria.' })
  @ValidateNested({ each: true })
  @Type(() => ScoreDraftItemDto)
  items?: ScoreDraftItemDto[];

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => trimOrNull(value))
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsString({ message: 'overallComment must be a string.' })
  @MaxLength(2000, { message: 'overallComment must not exceed 2000 characters.' })
  overallComment?: string | null;
}

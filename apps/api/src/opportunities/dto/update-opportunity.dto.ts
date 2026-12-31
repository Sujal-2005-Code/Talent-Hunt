import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { OpportunityType } from '@prisma/client';

const ID_FORMAT_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;

export class UpdateOpportunityDto {
  @IsOptional()
  @IsEnum(OpportunityType, { message: 'Invalid opportunity type.' })
  type?: OpportunityType;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value,
  )
  @IsString()
  @MinLength(2, { message: 'Opportunity title must be at least 2 characters.' })
  @MaxLength(140, { message: 'Opportunity title must not exceed 140 characters.' })
  title?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(10, { message: 'Opportunity description must be at least 10 characters.' })
  @MaxLength(5000, { message: 'Opportunity description must not exceed 5000 characters.' })
  description?: string;

  @IsOptional()
  @ValidateIf((_obj, value) => value !== null)
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(3000, { message: 'Requirements must not exceed 3000 characters.' })
  requirements?: string | null;

  @IsOptional()
  @ValidateIf((_obj, value) => value !== null)
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Matches(ID_FORMAT_REGEX, { message: 'Invalid category identifier.' })
  categoryId?: string | null;

  @IsOptional()
  @ValidateIf((_obj, value) => value !== null)
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(160, { message: 'Location must not exceed 160 characters.' })
  location?: string | null;

  @IsOptional()
  @IsBoolean({ message: 'isRemote must be a boolean.' })
  isRemote?: boolean;

  @IsOptional()
  @ValidateIf((_obj, value) => value !== null)
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(160, { message: 'Compensation details must not exceed 160 characters.' })
  compensationText?: string | null;

  @IsOptional()
  @ValidateIf((_obj, value) => value !== null)
  @IsISO8601({}, { message: 'Deadline must be a valid ISO-8601 date.' })
  deadlineAt?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  expectedVersion?: number;
}

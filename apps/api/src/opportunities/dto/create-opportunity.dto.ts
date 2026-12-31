import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { OpportunityType } from '@prisma/client';

const ID_FORMAT_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;

export class CreateOpportunityDto {
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty({ message: 'Organization ID is required.' })
  @Matches(ID_FORMAT_REGEX, { message: 'Invalid organization identifier.' })
  organizationId!: string;

  @IsEnum(OpportunityType, { message: 'Invalid opportunity type.' })
  type!: OpportunityType;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value,
  )
  @IsString()
  @IsNotEmpty({ message: 'Opportunity title is required.' })
  @MinLength(2, { message: 'Opportunity title must be at least 2 characters.' })
  @MaxLength(140, { message: 'Opportunity title must not exceed 140 characters.' })
  title!: string;

  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty({ message: 'Opportunity description is required.' })
  @MinLength(10, { message: 'Opportunity description must be at least 10 characters.' })
  @MaxLength(5000, { message: 'Opportunity description must not exceed 5000 characters.' })
  description!: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(3000, { message: 'Requirements must not exceed 3000 characters.' })
  requirements?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Matches(ID_FORMAT_REGEX, { message: 'Invalid category identifier.' })
  categoryId?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(160, { message: 'Location must not exceed 160 characters.' })
  location?: string;

  @IsOptional()
  @IsBoolean({ message: 'isRemote must be a boolean.' })
  isRemote?: boolean;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(160, { message: 'Compensation details must not exceed 160 characters.' })
  compensationText?: string;

  @IsOptional()
  @IsISO8601({}, { message: 'Deadline must be a valid ISO-8601 date.' })
  deadlineAt?: string;
}

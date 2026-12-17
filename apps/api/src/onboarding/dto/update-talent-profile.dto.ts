import { Transform } from 'class-transformer';
import { TalentExperienceLevel } from '@prisma/client';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

export class UpdateTalentProfileDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(64)
  primaryCategoryId?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10, { message: 'Select up to 10 additional talent categories.' })
  @IsString({ each: true })
  additionalCategoryIds?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30, { message: 'Select up to 30 skills.' })
  @IsString({ each: true })
  skillIds?: string[];

  @IsOptional()
  @IsEnum(TalentExperienceLevel, { message: 'Please select a valid experience level.' })
  experienceLevel?: TalentExperienceLevel;

  @IsOptional()
  @ValidateIf((_obj, value) => value !== undefined && value !== null)
  @IsInt({ message: 'Years of experience must be a whole number.' })
  @Min(0, { message: 'Years of experience cannot be negative.' })
  @Max(80, { message: 'Years of experience must not exceed 80.' })
  yearsExperience?: number | null;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (value === undefined) return undefined;
    if (value === null) return null;
    if (typeof value !== 'string') return value;
    const trimmed = value.trim();
    return trimmed.length === 0 ? null : trimmed;
  })
  @ValidateIf((_obj, value) => value !== undefined && value !== null)
  @IsString()
  @MaxLength(1000, { message: 'Introduction must not exceed 1000 characters.' })
  introduction?: string | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(12, { message: 'Select up to 12 showcase interests.' })
  @IsString({ each: true })
  @MaxLength(60, { each: true })
  showcaseInterests?: string[];
}

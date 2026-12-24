import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';

const ID_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;

function trimString(value: unknown): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export class PublishResultAwardDto {
  @Transform(({ value }: { value: unknown }) => trimString(value))
  @IsString({ message: 'submissionId must be a string.' })
  @Matches(ID_REGEX, { message: 'submissionId must be a valid identifier.' })
  submissionId!: string;

  @Transform(({ value }: { value: unknown }) => trimString(value))
  @IsString({ message: 'awardTitle must be a string.' })
  @MinLength(1, { message: 'awardTitle must not be empty.' })
  @MaxLength(120, { message: 'awardTitle must not exceed 120 characters.' })
  awardTitle!: string;
}

export class PublishCompetitionResultsDto {
  @IsOptional()
  @IsArray({ message: 'awards must be an array.' })
  @ArrayMaxSize(100, { message: 'awards must not exceed 100 entries.' })
  @ArrayUnique((item: PublishResultAwardDto) => item?.submissionId, {
    message: 'Duplicate submissionId values in awards are not allowed.',
  })
  @ValidateNested({ each: true })
  @Type(() => PublishResultAwardDto)
  awards?: PublishResultAwardDto[];
}

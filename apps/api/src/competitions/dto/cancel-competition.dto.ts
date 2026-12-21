import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';

function trimString(value: unknown): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export class CancelCompetitionDto {
  @Transform(({ value }: { value: unknown }) => trimString(value))
  @IsString({ message: 'Cancellation reason must be a string.' })
  @MinLength(5, { message: 'Cancellation reason must be at least 5 characters.' })
  @MaxLength(500, { message: 'Cancellation reason must not exceed 500 characters.' })
  reason!: string;
}

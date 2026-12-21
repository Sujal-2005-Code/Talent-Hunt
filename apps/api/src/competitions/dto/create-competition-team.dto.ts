import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';

function trimTeamName(value: unknown): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export class CreateCompetitionTeamDto {
  @Transform(({ value }: { value: unknown }) => trimTeamName(value))
  @IsString({ message: 'Team name must be a string.' })
  @MinLength(2, { message: 'Team name must be at least 2 characters.' })
  @MaxLength(80, { message: 'Team name must not exceed 80 characters.' })
  name!: string;
}

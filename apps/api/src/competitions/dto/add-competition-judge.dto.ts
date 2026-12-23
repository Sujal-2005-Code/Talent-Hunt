import { Transform } from 'class-transformer';
import { IsString, Matches } from 'class-validator';

const ID_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;

export class AddCompetitionJudgeDto {
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'userId must be a string.' })
  @Matches(ID_REGEX, { message: 'userId must be a valid identifier.' })
  userId!: string;
}

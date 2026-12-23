import { Transform } from 'class-transformer';
import { IsString, Matches } from 'class-validator';

const ID_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;

export class AssignSubmissionJudgeDto {
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'judgeUserId must be a string.' })
  @Matches(ID_REGEX, { message: 'judgeUserId must be a valid identifier.' })
  judgeUserId!: string;
}

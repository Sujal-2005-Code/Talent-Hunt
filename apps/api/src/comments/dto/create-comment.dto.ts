import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';

export const MAX_COMMENT_LENGTH = 1000;

export class CreateCommentDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1, { message: 'Comment cannot be empty.' })
  @MaxLength(MAX_COMMENT_LENGTH, {
    message: `Comment must be at most ${MAX_COMMENT_LENGTH} characters.`,
  })
  content!: string;
}

import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { MAX_COMMENT_LENGTH } from './create-comment.dto';

export class UpdateCommentDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1, { message: 'Comment cannot be empty.' })
  @MaxLength(MAX_COMMENT_LENGTH, {
    message: `Comment must be at most ${MAX_COMMENT_LENGTH} characters.`,
  })
  content!: string;
}

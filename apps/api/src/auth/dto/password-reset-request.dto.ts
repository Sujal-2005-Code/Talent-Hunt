import { Transform } from 'class-transformer';
import { IsEmail, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { normalizeEmailInput } from '../password-policy';

export class PasswordResetRequestDto {
  @Transform(({ value }: { value: unknown }) => normalizeEmailInput(value))
  @IsString()
  @IsNotEmpty({ message: 'Email address is required.' })
  @IsEmail({}, { message: 'Please enter a valid email address.' })
  @MaxLength(255, { message: 'Email address must not exceed 255 characters.' })
  email!: string;
}

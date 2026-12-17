import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';
import { trimStringInput } from '../password-policy';

export class VerifyEmailConfirmDto {
  @Transform(({ value }: { value: unknown }) => trimStringInput(value))
  @IsString()
  @IsNotEmpty({ message: 'Verification token is required.' })
  @MinLength(16, { message: 'Verification token is invalid.' })
  @MaxLength(256, { message: 'Verification token is invalid.' })
  token!: string;
}

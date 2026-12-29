import { Transform } from 'class-transformer';
import { IsEmail, IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { OrganizationMemberRole } from '@prisma/client';

const USER_ID_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;
export const ASSIGNABLE_ORGANIZATION_MEMBER_ROLES = [
  OrganizationMemberRole.ADMIN,
  OrganizationMemberRole.MEMBER,
] as const;

export class AddOrganizationMemberDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Matches(USER_ID_REGEX, { message: 'Invalid user identifier.' })
  userId?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail({}, { message: 'Please enter a valid email address.' })
  @MaxLength(255, { message: 'Email address must not exceed 255 characters.' })
  email?: string;

  @IsIn(ASSIGNABLE_ORGANIZATION_MEMBER_ROLES, {
    message: 'role must be ADMIN or MEMBER.',
  })
  role!: (typeof ASSIGNABLE_ORGANIZATION_MEMBER_ROLES)[number];
}

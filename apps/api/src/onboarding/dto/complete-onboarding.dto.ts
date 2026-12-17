import { IsIn, IsOptional } from 'class-validator';

export class CompleteOnboardingDto {
  @IsOptional()
  @IsIn(['common', 'talent', 'recruiter', 'all'], {
    message: 'Section must be one of common, talent, recruiter, or all.',
  })
  section?: 'common' | 'talent' | 'recruiter' | 'all';
}

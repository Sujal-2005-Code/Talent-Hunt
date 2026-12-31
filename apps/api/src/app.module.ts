import * as path from 'node:path';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AuthModule } from './auth/auth.module';
import { validateEnv } from './config/env';
import { CommentsModule } from './comments/comments.module';
import { CompetitionsModule } from './competitions/competitions.module';
import { EngagementModule } from './engagement/engagement.module';
import { FeedModule } from './feed/feed.module';
import { FollowsModule } from './follows/follows.module';
import { HealthModule } from './health/health.module';
import { MediaModule } from './media/media.module';
import { OnboardingModule } from './onboarding/onboarding.module';
import { OpportunitiesModule } from './opportunities/opportunities.module';
import { OrganizationsModule } from './organizations/organizations.module';
import { PortfolioModule } from './portfolio/portfolio.module';
import { PostsModule } from './posts/posts.module';
import { PrismaModule } from './prisma/prisma.module';
import { ProfilesModule } from './profiles/profiles.module';
import { RbacCoreModule, RbacModule } from './rbac/rbac.module';
import { RecognitionModule } from './recognition/recognition.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [path.resolve(process.cwd(), '.env'), path.resolve(__dirname, '..', '.env')],
      validate: validateEnv,
    }),
    PrismaModule,
    RbacCoreModule,
    MediaModule,
    HealthModule,
    AuthModule,
    RbacModule,
    OnboardingModule,
    ProfilesModule,
    PortfolioModule,
    RecognitionModule,
    PostsModule,
    FeedModule,
    EngagementModule,
    CommentsModule,
    FollowsModule,
    CompetitionsModule,
    OrganizationsModule,
    OpportunitiesModule,
  ],
})
export class AppModule {}

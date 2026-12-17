const { PrismaClient, UserRole } = require('@prisma/client');
const {
  PERMISSION_DEFINITIONS,
  ROLE_DEFINITIONS,
  ROLE_PERMISSION_MAP,
} = require('../dist/rbac/rbac.catalog');
const {
  SKILL_SEED_DEFINITIONS,
  TALENT_CATEGORY_DEFINITIONS,
} = require('../dist/onboarding/onboarding.catalog');
const { PLATFORM_BADGE_DEFINITIONS } = require('../dist/recognition/recognition.catalog');

async function seedRbacCatalog(prisma) {
  const roleMap = new Map();
  for (const roleDef of ROLE_DEFINITIONS) {
    const role = await prisma.role.upsert({
      where: { name: roleDef.name },
      update: {
        description: roleDef.description,
        isSystem: roleDef.isSystem,
      },
      create: {
        name: roleDef.name,
        description: roleDef.description,
        isSystem: roleDef.isSystem,
      },
    });
    roleMap.set(role.name, role);
  }

  const permissionMap = new Map();
  for (const permDef of PERMISSION_DEFINITIONS) {
    const permission = await prisma.permission.upsert({
      where: { key: permDef.key },
      update: {
        description: permDef.description,
      },
      create: {
        key: permDef.key,
        description: permDef.description,
      },
    });
    permissionMap.set(permission.key, permission);
  }

  for (const [roleName, permissionKeys] of Object.entries(ROLE_PERMISSION_MAP)) {
    const role = roleMap.get(roleName);
    if (!role) continue;

    for (const permKey of permissionKeys) {
      const permission = permissionMap.get(permKey);
      if (!permission) continue;

      await prisma.rolePermission.upsert({
        where: {
          roleId_permissionId: {
            roleId: role.id,
            permissionId: permission.id,
          },
        },
        update: {},
        create: {
          roleId: role.id,
          permissionId: permission.id,
        },
      });
    }
  }

  // Safely backfill standard TALENT default role only for existing users with zero role assignments.
  // Preserves verification status, password hashes, and sessions, and never auto-grants privileged roles.
  const talentRole = roleMap.get(UserRole.TALENT);
  if (talentRole) {
    const usersWithoutRoles = await prisma.user.findMany({
      where: {
        userRoles: {
          none: {},
        },
      },
      select: {
        id: true,
      },
    });

    if (usersWithoutRoles.length > 0) {
      await prisma.userRoleAssignment.createMany({
        data: usersWithoutRoles.map((u) => ({
          userId: u.id,
          roleId: talentRole.id,
        })),
        skipDuplicates: true,
      });
    }
  }
}

async function seedOnboardingTaxonomy(prisma) {
  const categoryMap = new Map();
  for (const categoryDef of TALENT_CATEGORY_DEFINITIONS) {
    const category = await prisma.talentCategory.upsert({
      where: { slug: categoryDef.slug },
      update: {
        name: categoryDef.name,
        description: categoryDef.description,
        sortOrder: categoryDef.sortOrder,
        isActive: true,
      },
      create: {
        slug: categoryDef.slug,
        name: categoryDef.name,
        description: categoryDef.description,
        sortOrder: categoryDef.sortOrder,
        isActive: true,
      },
    });
    categoryMap.set(category.slug, category);
  }

  for (const skillDef of SKILL_SEED_DEFINITIONS) {
    const category = categoryMap.get(skillDef.categorySlug);
    await prisma.skill.upsert({
      where: { slug: skillDef.slug },
      update: {
        name: skillDef.name,
        categoryId: category ? category.id : null,
        isActive: true,
      },
      create: {
        slug: skillDef.slug,
        name: skillDef.name,
        categoryId: category ? category.id : null,
        isActive: true,
      },
    });
  }
}

async function seedPlatformBadges(prisma) {
  for (const badgeDef of PLATFORM_BADGE_DEFINITIONS) {
    await prisma.badge.upsert({
      where: { slug: badgeDef.slug },
      update: {
        name: badgeDef.name,
        description: badgeDef.description,
        iconKey: badgeDef.iconKey,
        category: badgeDef.category,
        criteriaKey: badgeDef.criteriaKey,
        criteriaSummary: badgeDef.criteriaSummary,
        allowMultiple: badgeDef.allowMultiple,
        sortOrder: badgeDef.sortOrder,
        isActive: true,
      },
      create: {
        slug: badgeDef.slug,
        name: badgeDef.name,
        description: badgeDef.description,
        iconKey: badgeDef.iconKey,
        category: badgeDef.category,
        criteriaKey: badgeDef.criteriaKey,
        criteriaSummary: badgeDef.criteriaSummary,
        allowMultiple: badgeDef.allowMultiple,
        sortOrder: badgeDef.sortOrder,
        isActive: true,
      },
    });
  }
}

async function main() {
  const prisma = new PrismaClient();
  try {
    await seedRbacCatalog(prisma);
    await seedOnboardingTaxonomy(prisma);
    await seedPlatformBadges(prisma);
    console.log(
      'Seeded Talent Hunt RBAC catalog, default TALENT assignments, categories, skills, and official badges.',
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error('Database seed failed:', error);
  process.exit(1);
});

import 'dotenv/config';
import { db } from './index.ts';
import { bloodGroups, roles } from './schema.ts';
import { BLOOD_GROUPS } from '../shared/bloodCompatibility.ts';

async function seed() {
  console.log('Seeding LifeLink reference tables...');

  await db
    .insert(roles)
    .values([
      {
        name: 'donor',
        description:
          'Registered blood donor able to manage profile, respond to matching requests, view donation history, and join camps.',
      },
      {
        name: 'seeker',
        description:
          'Blood seeker able to search verified consenting donors, submit blood requests, and track responses.',
      },
      {
        name: 'admin',
        description:
          'Platform administrator managing users, donor verification, blood inventory, camps, announcements, and reports.',
      },
    ])
    .onConflictDoNothing({ target: roles.name });

  await db
    .insert(bloodGroups)
    .values(
      BLOOD_GROUPS.map((bg) => ({
        code: bg.code,
        aboType: bg.aboType,
        rhFactor: bg.rhFactor,
        description: bg.description,
      })),
    )
    .onConflictDoNothing({ target: bloodGroups.code });

  console.log('Reference roles and blood groups seeded successfully.');
  process.exit(0);
}

seed().catch((error) => {
  console.error('Failed to seed reference data:', error);
  process.exit(1);
});
